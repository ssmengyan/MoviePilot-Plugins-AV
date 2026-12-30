"""javdb-cli 子进程封装：发现层（榜单/演员/详情/磁力）。

所有调用走子进程，输出按 utf-8 解码；失败返回 None 由上层降级，不抛异常到 UI。

**失败一律留痕**（2026-10-11 加）：这里曾经是裸 `except Exception: return None`，于是
「榜单加载不出来」在宿主日志里一行都不留 —— 分不清是二进制没下下来、代理不通、站点超时，
还是站点返回了错误页。现在每次失败都记 warning（含脱敏后的命令行、耗时、stderr 摘要），
原因同时存进 `_LAST_ERROR` 供接口透出到界面提示：用户看到的就不再是笼统的
「站点超时或代理不可达」，而是子进程真正吐出来的那句话。

二进制路径与代理都不写死：路径由 `paths.javdb_bin()` 按配置/历史路径/PATH 依次解析，
代理留空时**不传 `--proxy`**，让 javdb-cli 自己回落 `HTTPS_PROXY`/`ALL_PROXY` 或它的本地配置。
"""

import json
import re
import subprocess
import time
from typing import Any, Dict, List, Optional

from app.sdk.logging import logger

from . import javdbweb, paths

# 默认不内置任何代理：内地以外直连即可，内地用户在插件设置里填自己的代理
DEFAULT_PROXY = ""
TIMEOUT = 60
# 普通网络故障只短暂退避。登录失效、版本不兼容单独处理。
COOLDOWN_AFTER = 2
COOLDOWN_SECONDS = 30
WEB_RECHECK_SECONDS = 300
LOGIN_ERROR_MARKERS = (
    "JWTVerificationError",
    "Invalid Signature",
    "請登錄帳號",
    "请登录账号",
    "You need to sign in",
    "LoginRequired",
    "TokenExpired",
    "TokenInvalid",
)
# 选线、取图、账号复核、业务请求都可能出现这个错误。
UPGRADE_MARKERS = (
    "UpgradeRequired",
    "Please update the app",
    "請更新 App",
    "请更新 App",
)
UPGRADE_MESSAGE = "JavDB App 接口要求升级（UpgradeRequired），暂时无法通过 App 确认登录态。"
_FAIL_COUNT: Dict[str, int] = {}
_COOLDOWN_UNTIL: Dict[str, float] = {}
_LAST_ERROR: Dict[str, str] = {}       # key → 最近一次失败原因（进程内，重启即清）
_LAST_FAIL_AT: Dict[str, float] = {}   # key → 最近一次失败时间戳
_AUTH_EXPIRED: bool = False


def is_auth_error(text: Any) -> bool:
    """CLI 的通用建议也可能包含 javdb auth login，优先识别协议错误。"""
    s = str(text or "")
    if not s or is_upgrade_required(s):
        return False
    lower = s.lower()
    return any(marker.lower() in lower for marker in LOGIN_ERROR_MARKERS)


def is_upgrade_required(text: Any) -> bool:
    """识别 App 接口要求升级。"""
    s = str(text or "")
    if not s:
        return False
    lower = s.lower()
    return any(marker.lower() in lower for marker in UPGRADE_MARKERS)


def auth_expired() -> bool:
    """最近一次 javdb-cli 调用是否遇到登录失效。"""
    return bool(_AUTH_EXPIRED)


def clear_auth_expired() -> None:
    """清除进程内登录失效标记。"""
    global _AUTH_EXPIRED
    _AUTH_EXPIRED = False


def mask(text: Any) -> str:
    """抹掉 URL 里的 `user:pass@`（代理可能带凭据，日志与界面都不能落明文）。"""
    return re.sub(r"://[^/@\s]+@", "://***@", str(text or ""))


def _redact_secret(text: Any, secret: str) -> str:
    """把文本里出现的密码原文全部替换成 `***`，同时保留 `mask()` 的代理口令脱敏。

    账号密码是用户在设置台里填的敏感值：子进程的报错、命令回显与异常文本里都可能
    原样带出密码，落日志或返回前端之前一律先过这里，避免密码泄漏。
    """
    out = mask(text)
    secret = str(secret or "")
    if secret:
        out = out.replace(secret, "***")
    return out


#: 跨模块公开入口：图形验证码登录（`javdbauth.py`）的报错也要过同一套脱敏
def redact_secret(text: Any, secret: str = "") -> str:
    """`_redact_secret()` 的公开名（同一实现，别在新模块里另抄一份）。"""
    return _redact_secret(text, secret)


# javdb 的报错里每个候选主机都挂着一条上百字符的查询串，真正的原因排在它后面
_URL_QUERY = re.compile(r"\?[^\"\s;]*")


def _tail(blob: Any, limit: int = 300) -> str:
    """把子进程输出压成一行短摘要。

    javdb 的失败长这样：`auto select host: route selection failed: https://<host>:
    Get "https://<host>/api/v1/startup?<一长串>": dial tcp 1.2.3.4:443: i/o timeout; …`
    —— 真正的原因（`dial tcp` / `i/o timeout` / `connection refused`）在**查询串后面**，
    硬截 300 字正好把原因截没，所以先把查询串抹掉再截。
    """
    raw = blob.decode("utf-8", "replace") if isinstance(blob, (bytes, bytearray)) else str(blob or "")
    raw = _URL_QUERY.sub("", mask(raw))
    return " ".join(raw.split())[:limit] or "（无输出）"


def last_error(key: str) -> str:
    """某条命令最近一次失败的原因（没有就空串）。"""
    return _LAST_ERROR.get(key, "")


def cooldown_left(key: str) -> int:
    """某条命令还剩多少秒冷却（0 = 没在冷却）。"""
    return max(0, int(_COOLDOWN_UNTIL.get(key, 0) - time.time()))


def state() -> Dict[str, Any]:
    """失败快照（供 `/diag` 输出）：原因、计数、冷却剩余。"""
    return {
        "lastError": dict(_LAST_ERROR),
        "lastFailAt": {k: int(v) for k, v in _LAST_FAIL_AT.items()},
        "failCount": dict(_FAIL_COUNT),
        "cooldownLeft": {k: left for k in list(_COOLDOWN_UNTIL) if (left := cooldown_left(k)) > 0},
        "authExpired": bool(_AUTH_EXPIRED),
    }


def reset() -> None:
    """清空失败计数与冷却（`init_plugin` 每次都会调）。

    冷却挂在模块级，改代理 / 换网络后必然重跑 `init_plugin`：不在这里清零，用户
    改完代理后需要立刻允许重新请求。
    """
    global _AUTH_EXPIRED
    _FAIL_COUNT.clear()
    _COOLDOWN_UNTIL.clear()
    _LAST_ERROR.clear()
    _LAST_FAIL_AT.clear()
    _AUTH_EXPIRED = False


def _norm_num_key(value: Any) -> str:
    """番号粗归一（去连字符与空白、转大写）：仅用于 `--id` 串片校验。"""
    return re.sub(r"[^A-Z0-9]+", "", str(value or "").upper())


class PreviewWebModeError(Exception):
    """当前使用官网账号，禁止借用 CLI 账号获取预告片。"""


class JavdbClient:
    """javdb-cli 调用门面。"""

    def __init__(self, bin_path: Optional[str] = None, proxy: str = DEFAULT_PROXY):
        self.bin_path = bin_path or paths.javdb_bin()
        self.proxy = proxy
        self._web_until = 0.0

    def last_error(self, key: str) -> str:
        """最近一次失败原因（转发模块级函数，方便调用方只持有 client）。"""
        return last_error(key)

    def cooldown_left(self, key: str) -> int:
        """该命令还剩多少秒冷却。"""
        return cooldown_left(key)

    def auth_expired(self) -> bool:
        """最近一次 javdb-cli 调用是否遇到登录失效。"""
        return auth_expired()

    def state(self) -> Dict[str, Any]:
        """失败快照（转发模块级 `state()`：原因、计数、冷却剩余、登录失效位）。"""
        return state()

    def clear_auth_expired(self) -> None:
        """清除进程内登录失效标记。"""
        clear_auth_expired()

    def prefer_web(self) -> bool:
        return time.monotonic() < self._web_until

    def use_web_temporarily(self) -> None:
        clear_auth_expired()
        self._web_until = time.monotonic() + WEB_RECHECK_SECONDS

    def use_app(self) -> None:
        self._web_until = 0.0
        clear_auth_expired()

    def _auth_fail(self, key: str, reason: str) -> None:
        """记一次登录失效：写日志、存原因、置位 _AUTH_EXPIRED，但绝不累失败计数或进冷却。"""
        global _AUTH_EXPIRED
        _AUTH_EXPIRED = True
        _LAST_ERROR[key] = reason
        _LAST_FAIL_AT[key] = time.time()
        logger.warning(f"AVHelper javdb 登录失效（不进冷却）：{key}；原因：{reason}")

    def _fail(self, key: str, reason: str) -> None:
        """记录普通故障，并在连续失败后短暂退避。"""
        _LAST_ERROR[key] = reason
        _LAST_FAIL_AT[key] = time.time()
        _FAIL_COUNT[key] = _FAIL_COUNT.get(key, 0) + 1
        count = _FAIL_COUNT[key]
        if count >= COOLDOWN_AFTER:
            _COOLDOWN_UNTIL[key] = time.time() + COOLDOWN_SECONDS
            _FAIL_COUNT[key] = 0
            logger.warning(f"AVHelper javdb 连续 {COOLDOWN_AFTER} 次失败，冷却 "
                           f"{COOLDOWN_SECONDS} 秒：{key}；原因：{reason}")
        else:
            logger.warning(f"AVHelper javdb 调用失败（第 {count} 次）：{key}；原因：{reason}")

    def _web(self, key: str, args: List[str]) -> Optional[Dict]:
        """CLI 无法处理当前 App 协议时读取官网。网页公开数据不能证明 App 登录有效。"""
        try:
            data = javdbweb.read(self.proxy, args)
        except javdbweb.WebError as error:
            if error.reason == "rate_limited":
                _COOLDOWN_UNTIL[key] = time.time() + COOLDOWN_SECONDS
            prefix = "JavDB App 接口要求升级（UpgradeRequired）。" if self.prefer_web() else ""
            _LAST_ERROR[key] = prefix + str(error)
            _LAST_FAIL_AT[key] = time.time()
            logger.warning(f"AVHelper {key}：{_LAST_ERROR[key]}")
            return None
        _FAIL_COUNT.pop(key, None)
        _COOLDOWN_UNTIL.pop(key, None)
        _LAST_ERROR.pop(key, None)
        _LAST_FAIL_AT.pop(key, None)
        return data

    def _run(self, key: str, args: List[str], force: bool = False,
             timeout: Optional[int] = None) -> Optional[Any]:
        """执行一次 javdb-cli 并解析 JSON；失败/冷却中返回 None（原因见 `last_error`）。

        :param force: 跳过冷却检查（`/diag` 自检用：用户刚改完代理就要能立刻复测）
        :param timeout: 覆盖默认超时（自检用短超时，别让人干等 60 秒）
        """
        wait = timeout or TIMEOUT
        if not force:
            left = cooldown_left(key)
            if left > 0:
                logger.info(f"AVHelper javdb 冷却中（{left} 秒后才重试）：{key}；"
                            f"上次失败：{_LAST_ERROR.get(key, '未知')}")
                return None
            # 用户选择官网账号后，不能因 App 重试窗口到期而切回另一个账号。
            if self.prefer_web() or javdbweb.has_session():
                return self._web(key, args)
        # 代理留空就不传 --proxy：显式传空串会把 javdb-cli 自己的环境变量/配置一并压掉
        cmd = [self.bin_path] + (["--proxy", self.proxy] if self.proxy else []) + args + ["--json"]
        shown = mask(" ".join(cmd))
        started = time.time()
        try:
            # stdin 必须显式置为 DEVNULL：javdb 在继承到打开的管道时会阻塞等待 EOF，
            # 导致 uvicorn 进程内每次调用都被 60s 超时（命令行 docker exec 不复现）。
            proc = subprocess.run(
                cmd,
                capture_output=True,
                timeout=wait,
                stdin=subprocess.DEVNULL,
            )
        except FileNotFoundError:
            self._fail(key, f"javdb 二进制不存在或不可执行：{self.bin_path}"
                            f"（设置台「常规」里的 javdb 路径，或启动时自动下载失败）；命令：{shown}")
            return None
        except PermissionError:
            self._fail(key, f"javdb 二进制没有执行权限：{self.bin_path}；命令：{shown}")
            return None
        except subprocess.TimeoutExpired:
            self._fail(key, f"调用超时 {wait}s（网络不通 / 代理不可达 / 站点无响应）；命令：{shown}")
            return None
        except Exception as error:
            self._fail(key, f"调用异常 {type(error).__name__}：{error}；命令：{shown}")
            return None
        elapsed = time.time() - started
        out_raw = proc.stdout.decode("utf-8", "replace") if isinstance(proc.stdout, (bytes, bytearray)) else str(proc.stdout or "")
        err_raw = proc.stderr.decode("utf-8", "replace") if isinstance(proc.stderr, (bytes, bytearray)) else str(proc.stderr or "")
        combined = f"{err_raw}\n{out_raw}"
        try:
            data = json.loads(out_raw)
        except ValueError:
            data = None
        error = combined if proc.returncode != 0 or data is None else ""
        if not error and isinstance(data, dict) and (data.get("error") or data.get("success") in (False, 0, "0")):
            error = " ".join(str(data.get(k) or "") for k in ("error", "action", "message"))
        if is_upgrade_required(error):
            self.use_web_temporarily()
            logger.info("AVHelper JavDB App 接口要求升级，本次使用官网，5 分钟后重新检测 App 接口")
            return self._web(key, args)
        if is_auth_error(error):
            if javdbweb.has_session():
                return self._web(key, args)
            self._auth_fail(key, f"javdb 登录已失效（{elapsed:.1f}s）：{_tail(error)}；请在设置台重新登录")
            return None
        if proc.returncode != 0:
            self._fail(key, f"javdb 退出码 {proc.returncode}（{elapsed:.1f}s）："
                            f"{_tail(proc.stderr)}；命令：{shown}")
            return None
        if data is None:
            self._fail(key, f"javdb 输出不是合法 JSON（{elapsed:.1f}s，退出码 0）："
                            f"{_tail(proc.stdout)}；命令：{shown}")
            return None
        if error:
            self._fail(key, f"javdb 请求失败（{elapsed:.1f}s）：{_tail(error)}")
            return None
        if _LAST_ERROR.pop(key, None):
            logger.info(f"AVHelper javdb 恢复正常：{key}（{elapsed:.1f}s）")
        _COOLDOWN_UNTIL.pop(key, None)
        _LAST_FAIL_AT.pop(key, None)
        self._web_until = 0
        clear_auth_expired()
        _FAIL_COUNT[key] = 0
        return data

    def auth_check(self, timeout: int = 20) -> Dict[str, Any]:
        """主动检测 javdb-cli 登录态，始终绕过冷却。"""
        wait = int(timeout or 20)
        cmd = [self.bin_path] + (["--proxy", self.proxy] if self.proxy else []) + ["auth", "check"]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                timeout=wait,
                stdin=subprocess.DEVNULL,
            )
        except FileNotFoundError:
            return {"ok": False, "logged_in": False, "reason": "bin_missing",
                    "detail": f"javdb 二进制不存在或不可执行：{self.bin_path}"}
        except PermissionError:
            return {"ok": False, "logged_in": False, "reason": "permission_denied",
                    "detail": f"javdb 二进制没有执行权限：{self.bin_path}"}
        except subprocess.TimeoutExpired:
            return {"ok": False, "logged_in": False, "reason": "timeout",
                    "detail": f"检测登录态超时（{wait}s）"}
        except Exception as error:
            return {"ok": False, "logged_in": False, "reason": "error",
                    "detail": f"{type(error).__name__}: {error}"}

        out_raw = proc.stdout.decode("utf-8", "replace") if isinstance(proc.stdout, (bytes, bytearray)) else str(proc.stdout or "")
        err_raw = proc.stderr.decode("utf-8", "replace") if isinstance(proc.stderr, (bytes, bytearray)) else str(proc.stderr or "")
        combined = f"{out_raw}\n{err_raw}"
        if is_upgrade_required(combined):
            self.use_web_temporarily()
            return {"ok": False, "logged_in": False, "reason": "upgrade_required", "detail": UPGRADE_MESSAGE}
        if is_auth_error(combined):
            global _AUTH_EXPIRED
            _AUTH_EXPIRED = True
            detail = _tail(err_raw if err_raw.strip() else out_raw)
            return {"ok": True, "logged_in": False, "reason": "auth_expired",
                    "detail": detail or "JavDB 登录已失效"}
        try:
            parsed = json.loads(out_raw) if out_raw.strip().startswith("{") else None
        except Exception:
            parsed = None
        if isinstance(parsed, dict) and any(k in parsed for k in ("logged_in", "authenticated", "valid")):
            logged = bool(parsed.get("logged_in", parsed.get("authenticated", parsed.get("valid"))))
            detail = str(parsed.get("detail") or parsed.get("message") or "").strip()
            if logged:
                self._web_until = 0
                clear_auth_expired()
                return {"ok": True, "logged_in": True, "reason": "", "detail": detail or "已登录"}
            _AUTH_EXPIRED = True
            return {"ok": True, "logged_in": False, "reason": "auth_expired", "detail": detail or "未登录"}
        if proc.returncode == 0:
            lower = combined.lower()
            detail = _tail(out_raw if out_raw.strip() else err_raw) if combined.strip() else ""
            if any(marker in lower for marker in ("not logged", "unauthenticated", "expired", "未登录", "未登錄", "已失效")):
                _AUTH_EXPIRED = True
                return {"ok": True, "logged_in": False, "reason": "auth_expired",
                        "detail": detail or "未登录"}
            self._web_until = 0
            clear_auth_expired()
            out = {"ok": True, "logged_in": True, "reason": "", "detail": detail or "已登录"}
            # 0.8.5 的 `auth check` 成功时输出 `ok\t<user_id>\t<username>`：顺手解析出来，
            # 设置台就能在「已登录」旁边显示账号（解析不到不影响判定）
            matched = re.search(r"\bok\b\s+(\d+)\s+(\S+)", combined)
            if matched:
                out["user_id"] = int(matched.group(1))
                out["username"] = matched.group(2)
            return out
        detail = _tail(err_raw if err_raw.strip() else out_raw) if combined.strip() else ""
        return {"ok": False, "logged_in": False, "reason": f"exit_{proc.returncode}",
                "detail": detail or f"javdb 退出码 {proc.returncode}"}

    def auth_login(self, username: str, password: str, *, auto_relogin: Optional[bool] = None,
                  timeout: int = 30) -> Dict[str, Any]:
        """执行一次 `javdb auth login`（免命令行登录）。

        **不进入冷却**：登录失败与网络异常都只回一句脱敏后的失败原因，让用户在设置台
        立刻重试，而不是被上一个错误代理留下的冷却挡住。密码原文绝不落日志、绝不回传。
        """
        user = str(username or "").strip()
        pwd = str(password or "")
        if not user or not pwd:
            return {"ok": False, "logged_in": False, "reason": "invalid_input",
                    "detail": "请填写账号和密码"}
        wait = int(timeout or 30)
        cmd = [self.bin_path]
        if self.proxy:
            cmd += ["--proxy", self.proxy]
        cmd += ["auth", "login", "-u", user, "-p", pwd, "--use"]
        shown = _redact_secret(" ".join(cmd), pwd)
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=wait,
                stdin=subprocess.DEVNULL,
            )
        except FileNotFoundError:
            detail = _redact_secret(f"javdb 二进制不存在或不可执行：{self.bin_path}", pwd)
            logger.warning(f"AVHelper javdb 账号登录失败（{detail}）；命令：{shown}")
            return {"ok": False, "logged_in": False, "reason": "bin_missing", "detail": detail}
        except PermissionError:
            detail = _redact_secret(f"javdb 二进制没有执行权限：{self.bin_path}", pwd)
            logger.warning(f"AVHelper javdb 账号登录失败（{detail}）；命令：{shown}")
            return {"ok": False, "logged_in": False, "reason": "permission_denied", "detail": detail}
        except subprocess.TimeoutExpired:
            detail = _redact_secret(f"登录超时（{wait}s）：账号登录未完成，请检查代理或稍后重试", pwd)
            logger.warning(f"AVHelper javdb 账号登录超时（{wait}s）；命令：{shown}")
            return {"ok": False, "logged_in": False, "reason": "timeout", "detail": detail}
        except Exception as error:
            detail = _redact_secret(f"{type(error).__name__}: {error}", pwd)
            logger.warning(f"AVHelper javdb 账号登录异常（{detail}）；命令：{shown}")
            return {"ok": False, "logged_in": False, "reason": "error", "detail": detail}

        out_raw = proc.stdout if isinstance(proc.stdout, str) else (proc.stdout or "")
        err_raw = proc.stderr if isinstance(proc.stderr, str) else (proc.stderr or "")
        combined = f"{err_raw}\n{out_raw}"
        if proc.returncode == 0 and not is_auth_error(combined) and not is_upgrade_required(combined):
            clear_auth_expired()
            if isinstance(auto_relogin, bool):
                self.set_auto_relogin(auto_relogin, timeout=wait)
            summary = _tail(out_raw if out_raw.strip() else err_raw)
            return {"ok": True, "logged_in": True, "reason": "ok",
                    "detail": _redact_secret(summary, pwd)}
        err_tail = _tail(err_raw if err_raw.strip() else out_raw)
        # 子进程什么都没说时 `_tail` 会回「（无输出）」，那种占位话对用户没意义，改给可操作提示
        if not combined.strip():
            detail = "账号或密码错误，或代理不可达"
        else:
            detail = _redact_secret(err_tail, pwd) or "账号或密码错误，或代理不可达"
        # 协议错误不能推断为密码错误。
        reason = "upgrade_required" if is_upgrade_required(combined) else "login_failed"
        logger.warning(f"AVHelper javdb 账号登录失败（{reason}，退出码 {proc.returncode}）：{detail}")
        return {"ok": False, "logged_in": False, "reason": reason, "detail": detail}

    def set_auto_relogin(self, enabled: bool, timeout: int = 30) -> bool:
        """写 javdb-cli 的 `auto_relogin`（失败只打 warning，不影响调用方的登录结果）。

        默认关：token 被吊销时 CLI 会拿存着的密码去重登 → 撞图形验证码 → 连「匿名降级」
        这条退路也一起堵掉（每条读命令都失败，文案还更乱）。只有用户在设置台显式勾选才开。
        """
        cmd = [self.bin_path, "config", "set", "auto_relogin", "true" if enabled else "false"]
        try:
            subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=int(timeout or 30),
                stdin=subprocess.DEVNULL,
            )
            return True
        except Exception as error:
            logger.warning(
                f"AVHelper 设置 javdb auto_relogin 失败（不影响本次登录）："
                f"{type(error).__name__}: {error}"
            )
            return False

    def rankings(self, period: str = "week", kind: str = "censored") -> Optional[Dict]:
        """榜单：period=day/week/month，kind=censored/uncensored/fc2。"""
        return self._run(f"rank:{period}:{kind}",
                         ["rankings", "movies", "--period", period, "--type", kind])

    def actors_rank(self) -> Optional[Dict]:
        """演员榜。"""
        return self._run("actors_rank", ["rankings", "actors"])

    def actor(self, name: str, page: int = 1, limit: int = 30) -> Optional[Dict]:
        """演员档案 + 作品史（一次只取一页；站点单页上限 50）。

        不再用 `--all`：它最多连抓 50 页（20/页）≈ 35 秒，且上千部的大牌演员只能拿到 1000 部
        （实测 4376 部的演员）。调用方按页取，翻页键即缓存键，避免一个演员只坏一页就整体冷却。
        """
        page = max(1, int(page or 1))
        limit = max(1, int(limit or 30))
        args = ["actor", name, "--page", str(page), "--limit", str(limit)]
        return self._run(f"actor:{name}:p{page}:l{limit}", args)

    def search(self, keyword: str) -> Optional[Dict]:
        """番号/关键词搜索。"""
        return self._run(f"search:{keyword}", ["search", keyword])

    def fresh_preview(self, number: str, mid: str):
        """只取一次 CLI 详情。签名可能出现在错误输出中，不进入通用日志或失败缓存。"""
        if self.prefer_web() or javdbweb.has_session():
            raise PreviewWebModeError
        cmd = [self.bin_path] + (["--proxy", self.proxy] if self.proxy else [])
        cmd += ["detail"] + (["--id", mid] if mid else [number]) + ["--json"]
        proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=15)
        return json.loads(proc.stdout) if proc.returncode == 0 else None

    def detail(self, number: str, mid: str = "", with_magnets: bool = False) -> Optional[Dict]:
        """影片详情。

        :param number: 番号（决定失败计数与缓存键，日志里也用它）
        :param mid: javdb 内部 id；已知时走 --id，省掉一次「番号 → id」的搜索往返
        :param with_magnets: 同一条命令一并取磁力，省掉第二次进程启动与重复解析
        :return: 影片字段字典；with_magnets 时额外带一个 `magnets` 列表
        """
        args = ["detail"]
        if mid:
            args += ["--id", str(mid)]
        else:
            args.append(str(number))
        if with_magnets:
            args.append("--magnets")
        data = self._run(f"detail:{number}", args)
        if mid and isinstance(data, dict):
            want = _norm_num_key(number)
            got = _norm_num_key(data.get("number"))
            if want and got and got != want:
                logger.warning(
                    f"AVHelper detail --id 串片保护：请求 {number} 但 id={mid} 返回 "
                    f"{data.get('number')}，改按番号重抓"
                )
                retry_args = ["detail", str(number)] + (["--magnets"] if with_magnets else [])
                return self._run(f"detail:{number}", retry_args)
        return data

    def magnets(self, number: str, cnsub: bool = True) -> Optional[Dict]:
        """磁力链接列表。"""
        args = ["magnets", number] + (["--cnsub"] if cnsub else [])
        return self._run(f"magnets:{number}:{cnsub}", args)
