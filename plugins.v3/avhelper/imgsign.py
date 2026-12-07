"""`/img?emby=` 的短期签名（M-4 方案 c）。

**为什么只有这条分支要签名**：`?url=` 只能取 10 个白名单域里的**公开**图片，`?emby=` 却拿着
配置里的媒体服务器 API Key 去取**私有**原图，而且只校验 id 形状、**不限定库**（Emby 里任何
条目的图都能取）。item id 是 128 位 GUID、猜不出来，但它会出现在截图、Issue、反代访问日志里
（本仓库就发生过把带完整查询串的日志贴进 GitHub Issue 的事），一旦泄露就是**永久**可用。
签名把「泄露后永久可用」压成「≤7 天」。

**签名是什么形状**

- 待签串 `"emby|{item_id}|{type}|{e}"`，签名 = `HMAC-SHA256(key, 待签串)` 的 hex 前 32 位；
- URL 变成 `/img?emby=<id>&type=<Primary|Thumb|Backdrop[/n]>&e=<过期秒>&s=<签名>`；
- `e` **按 UTC 自然日分桶**：同一自然日内生成的所有签名完全相同（`expiry()` 只取日期）。
  这一条不是美学问题：**浏览器的 HTTP 缓存键就是 URL**，`e` 每次变就等于全量重下封面。
  取「当日日终 + 7 天」⇒ 一个 URL 至少可用 7 天、最多 8 天；
- **签名不进缓存键**：磁盘缓存仍是 `emby:{id}:{type}`（`imgproxy.emby_cache_path()`）。
  否则按天分桶就是每天多一份副本，`forget_emby()` 删不干净（重刷元数据后还显示旧封面）。

**密钥**：`recipevault.digest("img")` —— 和换票配方共用同一个派生点（宿主 `SECRET_KEY`），
不落插件自己的库。宿主换了 `SECRET_KEY` 时旧链接全部失效，刷新页面即恢复。
拿不到宿主密钥时（独立加载、单测空壳）退化成**进程内随机密钥**：本进程签的本进程验得过，
重启后旧链接失效 —— 只影响那种残缺环境，真实宿主一定有 `SECRET_KEY`。

**这不是防重放**：这是只读、幂等的 GET，重放没有副作用；`e` + 可轮换的派生密钥限制的是
**泄露窗口**。
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from typing import Optional, Tuple

from . import recipevault

#: 查询串里的两个参数名（短名是为了让封面 URL 别太长；它们会跟着每张图的 URL 进浏览器缓存键）
PARAM_EXP = "e"
PARAM_SIG = "s"

#: 有效期（天）。实际可用时长 = 7~8 天（按天分桶的代价，见模块 docstring）。
TTL_DAYS = 7

#: 一天有多少秒（分桶单位：UTC 日界，不用本地时区 —— 服务器换时区不该让签名换桶）
DAY = 86400

#: 签名长度（hex 字符数）：128 位，暴力枚举不可行，URL 也不会太长
SIG_LEN = 32

#: `[]` = 还没算过；`[key]` = 可用
_KEY: list = []


def reset() -> None:
    """丢掉缓存的密钥（`init_plugin()` 与单测换宿主配置时调）。"""
    _KEY.clear()


def _key() -> bytes:
    """HMAC 密钥：`recipevault.digest("img")`；宿主没给 `SECRET_KEY` 时用进程内随机密钥。"""
    if _KEY:
        return _KEY[0]
    raw = recipevault.digest("img")
    _KEY.append(raw or secrets.token_bytes(32))
    return _KEY[0]


def _payload(item_id: str, img_type: str, exp: int) -> str:
    """待签串：把「取哪一张图」和「什么时候过期」绑在一起。"""
    return "emby|%s|%s|%d" % (str(item_id or "").strip(), str(img_type or "").strip(), int(exp))


def expiry(now: Optional[float] = None) -> int:
    """本次签出的过期时刻（Unix 秒）：**当日日终 + `TTL_DAYS` 天**，同一自然日恒定。"""
    stamp = time.time() if now is None else float(now)
    day = int(stamp // DAY)
    return (day + TTL_DAYS + 1) * DAY


def signature(item_id: str, img_type: str, exp: int) -> str:
    """`HMAC-SHA256(key, "emby|id|type|e")` 的 hex 前 `SIG_LEN` 位。"""
    mac = hmac.new(_key(), _payload(item_id, img_type, exp).encode("utf-8"), hashlib.sha256)
    return mac.hexdigest()[:SIG_LEN]


def params(item_id: str, img_type: str, now: Optional[float] = None) -> Tuple[str, str]:
    """返回 `(e, s)`：给 `__init__.emby_image_url()` 拼 URL 用。"""
    exp = expiry(now)
    return str(exp), signature(item_id, img_type, exp)


def query(item_id: str, img_type: str, now: Optional[float] = None) -> str:
    """`&e=…&s=…` 片段（直接拼在 `?emby=<id>&type=<type>` 之后）。"""
    exp, sig = params(item_id, img_type, now)
    return "&%s=%s&%s=%s" % (PARAM_EXP, exp, PARAM_SIG, sig)


def verify(item_id: str, img_type: str, exp: object, sig: object,
           now: Optional[float] = None) -> bool:
    """校验签名；**任何不认识/已过期/对不上的输入都返回 False，绝不抛异常**。

    过期用 `exp > now` 判（`=` 也算过期）：`e` 是过期时刻，不是有效期的起点。
    """
    text = str(exp if exp is not None else "").strip()
    given = str(sig if sig is not None else "").strip().lower()
    if not text.isdigit() or len(text) > 12 or len(given) != SIG_LEN:
        return False
    stamp = int(text)
    if stamp <= int(time.time() if now is None else float(now)):
        return False
    return hmac.compare_digest(given, signature(item_id, img_type, stamp))
