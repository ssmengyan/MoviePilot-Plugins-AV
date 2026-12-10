"""JavDB App API 的图形验证码登录（设置台「JavDB 登录」面板的落点）。

**为什么要在这里自己实现登录**（2026-12 实测，见 `docs/agent/pitfalls.md`「取数与站点」）：
JavDB 把 App API 的登录改成了**强制图形验证码**——请求里没有 `captcha_key`/`captcha` 时，
四个 host（`apidd.spthgb.com` / `apidd.czssdgz.com` / `jdforrepam.com` / `javdb.com`）一致回
`UpgradeRequired: Please update the app to the latest version`，**且判定发生在校验账号密码之前**；
补上两个字段（哪怕值是空的）就改回 `InvalidCaptcha`。javdb-cli 0.8.5 里没有任何验证码代码，
所以 `javdb auth login` 在任何 host 上都走不通，只能由插件按 App API 的口径走两步：
先 `POST /api/v1/auth/captcha` 取图，再 `POST /api/v1/sessions` 带着码与设备参数换 token。

**签名常量**来自 javdb-cli `internal/javdb/protocol/signature/sign.go`（`PREFIX` / `SUFFIX`）：
`jdsignature = "<ts>.<SUFFIX>.<md5(ts + PREFIX)>"`。这里刻意**不做成配置项**——暴露出去只会让
排障时多一个变量；服务端轮换常量时 `signature()` 的 golden 单测会先红，再跟着发版。

**红线**（与 `client.py` 的命令行登录同一套）：
- 密码与 token 绝不进日志、插件配置或接口响应：所有错误文本先过 `redact()`；
- 不缓存验证码图片（内存里解一遍就丢）、不做 OCR、不自动猜码、不自动重试；
- 写盘只碰 `<HOME>/.javdb-cli/auth.json`（目录 0700 / 文件 0600 / `tmp + os.replace` 原子替换），
  其它账号原样保留，`default_user_id` 指向本次账号 —— 结构与 javdb-cli
  `internal/storage/auth/file.go` 一致，CLI 自己读得到。

网络层用标准库 `urllib`（不新增依赖）：默认 SSL 上下文即校验证书，代理显式走 `ProxyHandler`。
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import platform
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.sdk.logging import logger

from .client import redact_secret

# javdb-cli `internal/javdb/protocol/signature/sign.go` 的同名常量（服务端改常量时这里要跟）
PREFIX = (
    "71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb"
    "73ba3b3c83bcd69c17ccf174081e3d8aa"
)
SUFFIX = "lpw6vgqzsp"
USER_AGENT = "Dart/3.4 (dart:io)"

# host 选择顺序：先跟随 javdb-cli 自己选线的缓存（`route.json`），再按实测可用的顺序兜底。
# 注意：换 host 对「登录」没有帮助（四个 host 行为一致），这里只是取图/登录的可用性兜底。
HOSTS = (
    "https://apidd.spthgb.com",
    "https://apidd.czssdgz.com",
    "https://jdforrepam.com",
)
APP_VERSION = "1.9.43"
APP_VERSION_NUMBER = "10943"
CAPTCHA_TTL = 300
TIMEOUT = 20

# 同一实例并发只允许一次取图、一次登录（验证码是「一次一图」的，抢跑只会互相作废）
_CAPTCHA_LOCK = threading.Lock()
_LOGIN_LOCK = threading.Lock()
#: 读取失败时的设备号兜底（进程内固定，不落盘：device_uuid 由 CLI 自己维护）
_DEVICE_UUID = ""

UPGRADE_MARKERS = ("UpgradeRequired", "Please update the app")
CAPTCHA_MARKERS = ("InvalidCaptcha", "验证码错误", "驗證碼錯誤")
CREDENTIAL_MARKERS = (
    "InvalidCredentials",
    "InvalidEmail",
    "InvalidPassword",
    "InvalidUsername",
    "账号或密码错误",
    "帳號或密碼錯誤",
    "密码错误",
    "密碼錯誤",
    "邮箱或密码",
)

#: reason → 中文可操作文案。`detail` 只放脱敏后的原始 action，界面以小字附在文案下面。
MESSAGES: Dict[str, str] = {
    "invalid_captcha": "验证码错误或已过期，点「换一张」重新取图后再登录。",
    "upgrade_required": (
        "JavDB 已把登录改成必须带图形验证码：这不是账号密码或代理的问题，"
        "命令行的账号密码登录已经不可用，请在上面的图形验证码里登录。"
    ),
    "bad_credentials": "账号或密码不对，请核对后重试（验证码 5 分钟内有效）。",
    "network": "连不上 JavDB：检查代理与网络后重试（验证码需要重新获取）。",
    "write_failed": "已经拿到 token，但写入登录态失败：请检查容器内 ~/.javdb-cli 的挂载与权限。",
    "cli_missing": "javdb 二进制不存在或不可执行，无法复核登录态。",
    "permission_denied": "javdb 二进制没有执行权限，无法复核登录态。",
    "timeout": "请求超时：检查代理后重试。",
    "busy": "上一次取图或登录还没结束，请稍候再试。",
    "invalid_input": "请填写账号和密码。",
    "invalid_token": "这串内容不像 JavDB 的登录 token（不是合法 JWT），未写入登录态。",
    "protocol": "JavDB 返回了未预期的响应，可能又改了协议：请稍后重试或按报告里的手工脚本处理。",
    "login_failed": "登录失败：核对账号密码与代理后重试；详细原因见下方。",
}
ERROR_REASONS = frozenset(MESSAGES)


class _HttpError(Exception):
    """一次 HTTP 往返失败（已脱敏）：`reason` 是分档键，`detail` 是给人看的原因。"""

    def __init__(self, reason: str, detail: str):
        super().__init__(detail)
        self.reason = reason if reason in ERROR_REASONS else "protocol"
        self.detail = detail


# ---------------------------------------------------------------- 签名与 host


def signature(ts: Optional[int] = None) -> str:
    """`jdsignature` 请求头：`<ts>.<SUFFIX>.<md5(ts + PREFIX)>`（与 javdb-cli 逐字节同口径）。"""
    stamp = int(ts if ts is not None else time.time())
    digest = hashlib.md5(f"{stamp}{PREFIX}".encode("utf-8")).hexdigest()
    return f"{stamp}.{SUFFIX}.{digest}"


def home_dir(home: Optional[str] = None) -> Path:
    """CLI 的 `os.UserHomeDir()` 等价物：容器里是 `/moviepilot`（`~/.javdb-cli` 挂在它下面）。"""
    if home:
        return Path(home)
    return Path(os.environ.get("HOME") or os.path.expanduser("~"))


def auth_path(home: Optional[str] = None) -> Path:
    """javdb-cli 的登录态文件（路径由 CLI 固定，无 `--config-dir` 可改）。"""
    return home_dir(home) / ".javdb-cli" / "auth.json"


def device_uuid(home: Optional[str] = None) -> str:
    """设备号：优先读 javdb-cli 自己写的那份，读不到就在进程内固定一个随机值（不落盘）。"""
    global _DEVICE_UUID
    try:
        value = (home_dir(home) / ".javdb-cli" / "device_uuid").read_text(encoding="utf-8").strip()
    except OSError:
        value = ""
    if value:
        return value
    if not _DEVICE_UUID:
        _DEVICE_UUID = str(uuid.uuid4())
    return _DEVICE_UUID


def route_host(home: Optional[str] = None) -> str:
    """javdb-cli 选线缓存的 host（`~/.javdb-cli/route.json` 的 `host`）；读不到/不合法回空串。"""
    try:
        raw = (home_dir(home) / ".javdb-cli" / "route.json").read_text(encoding="utf-8")
        data = json.loads(raw)
    except (OSError, ValueError):
        return ""
    value = str((data or {}).get("host") or "").strip().rstrip("/") if isinstance(data, dict) else ""
    return value if _host_ok(value) else ""


def _host_ok(value: Any) -> bool:
    """只接受 http(s) + 有 hostname 的绝对地址（`host` 可能来自磁盘上的 route.json）。"""
    text = str(value or "").strip()
    if not text or "@" in text or any(ch.isspace() for ch in text):
        return False
    try:
        parts = urllib.parse.urlsplit(text)
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and bool(parts.hostname)


def hosts(home: Optional[str] = None, host: str = "") -> List[str]:
    """本次取图/登录要试的 host 列表。

    `host` 非空时只返回它（登录必须回到**发这张验证码的那个 host**，key 是那边发的）；
    否则按 `route.json → HOSTS` 去重排序。
    """
    if str(host or "").strip():
        picked = str(host).strip().rstrip("/")
        return [picked] if _host_ok(picked) else []
    out: List[str] = []
    cached = route_host(home)
    for base in ([cached] if cached else []) + list(HOSTS):
        value = base.rstrip("/")
        if value and value not in out:
            out.append(value)
    return out


# ---------------------------------------------------------------- HTTP


def public_params(device: str) -> Dict[str, str]:
    """App API 的公共参数（与 javdb-cli 的 Android 口径一致，服务端要这些字段才认）。"""
    return {
        "app_channel": "official",
        "app_version": APP_VERSION,
        "app_version_number": APP_VERSION_NUMBER,
        "platform": "android",
        "system_version": "13",
        "device_model": "Pixel 6",
        "device_name": "Pixel",
        "device_uuid": device,
    }


def redact(text: Any, *secrets: str) -> str:
    """抹掉文本里的密码 / token 原文与 URL 里的口令（代理凭据）。"""
    out = str(text or "")
    for secret in secrets:
        out = redact_secret(out, secret)
    return out


def _opener(proxy: str) -> urllib.request.OpenerDirector:
    """带代理的 opener；不给代理时用默认 opener（默认 SSL 上下文 = 校验证书）。"""
    value = str(proxy or "").strip()
    if not value:
        return urllib.request.build_opener()
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": value, "https": value}),
    )


def _post(host: str, path: str, fields: Dict[str, str], proxy: str = "",
          timeout: int = TIMEOUT, *secrets: str) -> Dict[str, Any]:
    """发一次 App API POST（urlencoded）并解析 JSON。失败抛 `_HttpError`（文本已脱敏）。"""
    body = urllib.parse.urlencode(fields).encode("utf-8")
    request = urllib.request.Request(str(host).rstrip("/") + path, data=body, method="POST")
    request.add_header("jdsignature", signature())
    request.add_header("user-agent", USER_AGENT)
    request.add_header("accept-language", "en")
    request.add_header("content-type", "application/x-www-form-urlencoded")
    try:
        with _opener(proxy).open(request, timeout=int(timeout or TIMEOUT)) as response:
            raw = response.read()
    except urllib.error.HTTPError as error:
        # 服务端有时把 action 放在 4xx 的正文里：先读出来再分档，读不到就当网络问题
        try:
            raw = error.read()
        except Exception:
            raw = b""
        if not raw:
            raise _HttpError("network", redact(f"HTTP {error.code}：{error.reason}", *secrets)) from None
    except Exception as error:  # URLError / timeout / 证书 / DNS 都归网络档
        raise _HttpError(
            "network", redact(f"{type(error).__name__}：{error}", *secrets),
        ) from None
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        raise _HttpError(
            "protocol", redact(f"响应不是 JSON：{raw[:200]!r}", *secrets),
        ) from None
    if not isinstance(data, dict):
        raise _HttpError("protocol", "响应不是 JSON 对象")
    return data


def _action_of(data: Dict[str, Any]) -> str:
    """响应里的原始错误 action（`action` / `error` / `message` 取第一个非空的）。"""
    for key in ("action", "error", "message"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _ok_of(data: Dict[str, Any]) -> bool:
    """`success` 字段可能是 1/0、true/false、"1"（都见过）。"""
    value = data.get("success")
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    return str(value).strip().lower() in ("1", "true", "ok", "yes")


def classify(text: Any) -> str:
    """把服务端的原始 action 归到 reason 档（顺序要紧：验证码先于通用凭据）。"""
    blob = str(text or "")
    lower = blob.lower()
    if any(marker.lower() in lower for marker in UPGRADE_MARKERS):
        return "upgrade_required"
    if any(marker.lower() in lower for marker in CAPTCHA_MARKERS):
        return "invalid_captcha"
    if any(marker.lower() in lower for marker in CREDENTIAL_MARKERS):
        return "bad_credentials"
    return "protocol"


def message_for(reason: str, detail: str = "") -> str:
    """reason → 给用户看的中文文案（`write_failed` / `error` 带上脱敏后的细节）。"""
    key = str(reason or "login_failed")
    text = MESSAGES.get(key) or MESSAGES["login_failed"]
    detail = str(detail or "").strip()
    if detail and key in ("write_failed", "error", "login_failed") and detail not in text:
        return f"{text}（{detail}）"
    return text


# ---------------------------------------------------------------- 验证码


def _decode_gif(value: Any) -> Optional[bytes]:
    """base64 → GIF 字节；不是合法 base64 或不是 GIF87a/GIF89a 就回 None。"""
    text = str(value or "").strip()
    if text.startswith("data:"):
        text = text.split(",", 1)[-1]
    if not text:
        return None
    try:
        raw = base64.b64decode(text, validate=True)
    except Exception:
        return None
    if not raw.startswith((b"GIF87a", b"GIF89a")):
        return None
    return raw


def parse_captcha(data: Dict[str, Any]) -> Dict[str, Any]:
    """校验并归一 `/api/v1/auth/captcha` 的响应。

    `captcha_type` 不是 `image`、或图片不是合法 GIF 时一律拒绝 —— 本插件不做 OCR，
    非图片形态（滑块/点选）在这里没有可用的落地方式，硬转只会让用户卡在「登录中」。
    """
    if not _ok_of(data):
        action = _action_of(data) or json.dumps(data, ensure_ascii=False)[:200]
        reason = classify(action)
        return {"ok": False, "reason": reason, "detail": redact(action)}
    payload = data.get("data") if isinstance(data.get("data"), dict) else {}
    kind = str(payload.get("captcha_type") or "").strip().lower()
    if kind != "image":
        return {"ok": False, "reason": "protocol",
                "detail": redact(f"不支持的验证码类型：{kind or '（空）'}")}
    key = str(payload.get("captcha_key") or "").strip()
    raw = _decode_gif(payload.get("image"))
    if not key or raw is None:
        return {"ok": False, "reason": "protocol",
                "detail": "验证码响应缺少 captcha_key，或图片不是合法 GIF"}
    ttl = payload.get("expires_in")
    try:
        expires = int(ttl)
    except (TypeError, ValueError):
        expires = CAPTCHA_TTL
    return {
        "ok": True,
        "captchaKey": key,
        "image": "data:image/gif;base64," + base64.b64encode(raw).decode("ascii"),
        "expiresIn": expires if expires > 0 else CAPTCHA_TTL,
    }


def captcha(proxy: str = "", host: str = "", home: Optional[str] = None,
            timeout: int = TIMEOUT, device: str = "") -> Dict[str, Any]:
    """取一张验证码：`{ok, captchaKey, image(data URI), expiresIn, host}` 或 `{ok: False, reason, detail}`。

    不缓存图片、不写盘；同一实例并发只允许一次（拿不到锁直接回 `busy`）。
    """
    if not _CAPTCHA_LOCK.acquire(blocking=False):
        return {"ok": False, "reason": "busy", "detail": "上一张验证码还没取回来"}
    try:
        device_value = device or device_uuid(home)
        candidates = hosts(home, host)
        if not candidates:
            return {"ok": False, "reason": "network", "detail": "没有可用的 JavDB 主机（route.json 不合法）"}
        last: Dict[str, Any] = {"reason": "network", "detail": "所有 JavDB 主机都无法取图"}
        for base in candidates:
            try:
                data = _post(base, "/api/v1/auth/captcha", public_params(device_value), proxy, timeout)
            except _HttpError as error:
                last = {"reason": error.reason, "detail": error.detail}
                continue
            parsed = parse_captcha(data)
            if parsed.get("ok"):
                parsed["host"] = base
                return parsed
            last = parsed
            if parsed.get("reason") == "upgrade_required":
                # 客户端被判「需要升级」时换 host 也没用（2026-12 实测四个 host 一致），别白跑
                break
        return {"ok": False, **last}
    finally:
        _CAPTCHA_LOCK.release()


# ---------------------------------------------------------------- 登录


def parse_login(data: Dict[str, Any], *secrets: str) -> Dict[str, Any]:
    """校验 `/api/v1/sessions` 的响应：`{ok, token}` 或 `{ok: False, reason, detail}`。"""
    payload = data.get("data") if isinstance(data.get("data"), dict) else {}
    token = str(payload.get("token") or payload.get("access_token") or "").strip()
    if _ok_of(data) and token:
        return {"ok": True, "token": token}
    action = _action_of(data) or json.dumps(data, ensure_ascii=False)[:300]
    reason = classify(action)
    return {"ok": False, "reason": reason, "detail": redact(action, *secrets)}


def login(username: str, password: str, captcha_key: str, code: str, proxy: str = "",
          host: str = "", home: Optional[str] = None, timeout: int = TIMEOUT,
          device: str = "") -> Dict[str, Any]:
    """带着验证码换 token：`{ok, token}` 或 `{ok: False, reason, detail}`。

    `host` 必须是**发这张验证码的那个 host**（`captcha()` 的返回值）；空串时按
    `route.json → HOSTS` 依次试（插件重启后丢了记忆的兜底，key 可能已不在该 host 上）。
    """
    user = str(username or "").strip()
    pwd = str(password or "")
    key = str(captcha_key or "").strip()
    value = str(code or "").strip()
    if not user or not pwd:
        return {"ok": False, "reason": "invalid_input", "detail": "请填写账号和密码"}
    if not key or not value:
        return {"ok": False, "reason": "invalid_captcha", "detail": "缺少 captcha_key 或验证码"}
    if not _LOGIN_LOCK.acquire(blocking=False):
        return {"ok": False, "reason": "busy", "detail": "上一次登录还没结束"}
    try:
        fields = public_params(device or device_uuid(home))
        fields.update({"username": user, "password": pwd,
                       "captcha_key": key, "captcha": value})
        candidates = hosts(home, host)
        if not candidates:
            return {"ok": False, "reason": "network", "detail": "没有可用的 JavDB 主机（route.json 不合法）"}
        last: Dict[str, Any] = {"reason": "network", "detail": "所有 JavDB 主机都无法登录"}
        for base in candidates:
            try:
                data = _post(base, "/api/v1/sessions", fields, proxy, timeout, pwd)
            except _HttpError as error:
                last = {"reason": error.reason, "detail": error.detail}
                continue
            parsed = parse_login(data, pwd)
            if parsed.get("ok"):
                return parsed
            # 业务判定（验证码/凭据/协议）换 host 也是同一句，直接收手；只有网络错误才继续试
            return {"ok": False, **parsed}
        return {"ok": False, **last}
    finally:
        _LOGIN_LOCK.release()


# ---------------------------------------------------------------- token 与写盘


def _to_int(value: Any) -> int:
    """尽力转 int（`"3491531"` / `3491531` / `3491531.0`），转不了回 0。"""
    if isinstance(value, bool):
        return 0
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return 0


def _jwt_claims(token: str) -> Dict[str, Any]:
    """本地解 JWT 的 payload（只 base64 解码，**不验签、不发请求**）。"""
    parts = str(token or "").strip().split(".")
    if len(parts) < 2:
        return {}
    segment = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(segment).decode("utf-8", "replace"))
    except Exception:
        return {}
    return claims if isinstance(claims, dict) else {}


def user_from_token(token: str) -> Tuple[int, str]:
    """从 token 的 claims 取 `(user_id, username)`：认 `id|user_id|uid|sub` 与嵌套 `user.id`。

    取不到 `user_id` 时回 `(0, ...)` —— javdb-cli 的 `Store.Default()` 在「恰好一个账号」时
    会自己推断，所以 `default_user_id = 0` 也能用。
    """
    claims = _jwt_claims(token)
    nested = claims.get("user") if isinstance(claims.get("user"), dict) else {}
    user_id = 0
    for source in (claims, nested):
        for field in ("id", "user_id", "uid", "sub"):
            user_id = _to_int(source.get(field))
            if user_id:
                break
        if user_id:
            break
    name = ""
    for source in (claims, nested):
        for field in ("username", "email", "name"):
            value = source.get(field)
            if isinstance(value, str) and value.strip():
                name = value.strip()
                break
        if name:
            break
    if not name:
        sub = claims.get("sub")
        if isinstance(sub, str) and sub.strip() and not _to_int(sub):
            name = sub.strip()
    return user_id, name


def is_jwt(token: str) -> bool:
    """粗检 token 形状：三段、中间段能解出 JSON（真正的有效性由 `javdb auth check` 说话）。"""
    return bool(_jwt_claims(token))


def write_auth(path: Any, user_id: Any, username: str, token: str, password: str = "") -> int:
    """按 `user_id` upsert 写 `auth.json`，返回账号条数；写失败抛 `OSError`。

    结构与 javdb-cli `internal/storage/auth/file.go` 一致：目录 0700、文件 0600、
    `auth.json.tmp` + `os.replace` 原子替换、`json.MarshalIndent` 风格、`default_user_id`
    指向本次账号。其它账号（含它们的密码与 token）原样保留。

    密码按 javdb-cli 自己的口径一并写出（CLI 的 `auto_relogin` 要用它），所以 auth.json 本身
    仍是明文凭据文件；它**绝不**进插件日志、插件配置或接口响应。
    """
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    _chmod(target.parent, 0o700)
    try:
        store = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        store = {}
    if not isinstance(store, dict):
        store = {}
    accounts = [dict(item) for item in (store.get("accounts") or []) if isinstance(item, dict)]
    uid = _to_int(user_id)
    name = str(username or "").strip()
    entry: Optional[Dict[str, Any]] = None
    if uid > 0:
        entry = next((a for a in accounts if _to_int(a.get("user_id")) == uid), None)
    elif name:
        entry = next((a for a in accounts if str(a.get("username") or "") == name), None)
    if entry is None and uid <= 0 and len(accounts) == 1:
        # 取不到 user_id 时按「单账号」推断（CLI 的 Store.Default() 同口径），免得凭空多一条空账号
        entry = accounts[0]
    if entry is None:
        entry = {}
        accounts.append(entry)
    entry["user_id"] = uid if uid > 0 else _to_int(entry.get("user_id"))
    entry["username"] = name or str(entry.get("username") or "")
    entry["token"] = str(token or "")
    if password:
        entry["password"] = str(password)
    elif "password" not in entry:
        entry["password"] = ""
    out = dict(store)
    out["default_user_id"] = entry["user_id"]
    out["accounts"] = accounts
    tmp = target.with_name(target.name + ".tmp")
    try:
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(out, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        _chmod(tmp, 0o600)
        os.replace(tmp, target)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass
    return len(accounts)


def _chmod(path: Path, mode: int) -> None:
    """改权限；Windows 只认只读位、权限位挂载（CIFS）也可能拒改 —— 失败不算写盘失败。"""
    try:
        os.chmod(path, mode)
    except OSError:
        if platform.system() != "Windows":
            logger.warning(f"AVHelper 设置 {path} 权限 {oct(mode)} 失败（继续）")


def snapshot(path: Any) -> Optional[bytes]:
    """读当前 `auth.json` 原文（复核失败时回滚用）；不存在/读不了回 None。"""
    try:
        return Path(path).read_bytes()
    except OSError:
        return None


def restore(path: Any, blob: Optional[bytes]) -> bool:
    """把 `auth.json` 还原成 `snapshot()` 拿到的原文；`None` 表示原本没有这个文件。"""
    target = Path(path)
    try:
        if blob is None:
            target.unlink(missing_ok=True)
            return True
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = target.with_name(target.name + ".tmp")
        with open(tmp, "wb") as handle:
            handle.write(blob)
            handle.flush()
            os.fsync(handle.fileno())
        _chmod(tmp, 0o600)
        os.replace(tmp, target)
        return True
    except OSError as error:
        logger.warning(f"AVHelper 还原 {target} 失败：{error}")
        return False
