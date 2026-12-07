"""换票配方的服务端封装：只落密文，绝不随任务体下发给浏览器。

站点 `_enclosure` 里是**换票配方**：M-Team 的 `x-api-key`、肉丝的 `Authorization: Bearer`、
NexusPHP 的 `passkey`。以前它跟着 `task.cands` 一起落库、又跟着 `/tasks/search` 的响应
回到浏览器（安全审查 H-1 / L-2）。现在 `store.task_add()` 落库前把它摘出来交给本模块
`seal()`，单独存进 `task_secret` 表；`TaskEngine.download()` 提交前再 `unseal()` 回来。

**密钥从宿主 `settings.SECRET_KEY` 派生，不落插件自己的库**：只拷一份 `avhelper.db`
（或它的 `.pre-migrate-*.bak` 备份）的人，拿到的只有密文。

拿不到宿主密钥时（独立加载的单测、宿主流失该字段）退化成 `plain:` 前缀的明文封装 ——
功能一模一样，但那时它只是「封装」不是「加密」，`sealed()` 会如实回答 False，
`store` 落盘前据此打一条 warning（别让用户以为已经加密了）。
"""

from __future__ import annotations

import base64
import hashlib
from typing import Any, Optional

try:                                        # 与 store.py 同一口径：可独立加载（单测无宿主）
    from app.sdk.logging import logger
except Exception:                           # pragma: no cover - 独立加载分支
    import logging

    logger = logging.getLogger("AVHelper")

#: 密文前缀（与明文的 `plain:` 区分；认不出的前缀一律当明文以外的坏数据处理）
SEALED_PREFIX = "seal:"
#: 明文封装前缀（宿主密钥不可用时的退化形态）
PLAIN_PREFIX = "plain:"

#: `[]` = 还没算过；`[b""]` = 算过但拿不到密钥；`[key]` = 可用
_KEY: list = []
_WARNED = False


def _settings() -> Any:
    """宿主配置对象；拿不到（独立加载 / 单测空壳）返回 None。"""
    try:
        from app.sdk.config import settings           # 延迟导入：模块本身要能独立加载

        return settings
    except Exception:
        return None


def digest(namespace: str) -> bytes:
    """派生密钥的**唯一**落点：`sha256("avhelper:<namespace>:" + SECRET_KEY)` 的原始摘要。

    插件里所有「靠宿主密钥派生的东西」都从这里取，不另开第二套密钥来源：
    `recipe` = 换票配方的 Fernet 密钥（本模块），`img` = `/img?emby=` 的短期签名
    （`imgsign.py`）。拿不到密钥（独立加载 / 单测空壳）返回 `b""`，由调用方决定退化形态。
    """
    settings = _settings()
    secret = str(getattr(settings, "SECRET_KEY", "") or "") if settings is not None else ""
    if not secret:
        return b""
    return hashlib.sha256(("avhelper:%s:" % namespace + secret).encode("utf-8")).digest()


def _key() -> bytes:
    """派生 Fernet 密钥：`digest("recipe")` 的 urlsafe base64。

    宿主换了 `SECRET_KEY`（重装 / 手工改 `config/app.env`）时旧密文解不开 —— 那时
    `unseal()` 返回空串，下载会退回「磁力 / 直连」那两条路并让用户重新搜索，不会静默用错配方。
    """
    if _KEY:
        return _KEY[0]
    raw = digest("recipe")
    _KEY.append(base64.urlsafe_b64encode(raw) if raw else b"")
    return _KEY[0]


def reset() -> None:
    """丢掉缓存的密钥（单测换宿主配置、或插件重新加载时用）。"""
    _KEY.clear()


def _fernet() -> Any:
    """Fernet 实例（宿主自带 `cryptography`，MP 自己就用它加密凭据）；不可用返回 None。"""
    key = _key()
    if not key:
        return None
    try:
        from cryptography.fernet import Fernet

        return Fernet(key)
    except Exception:                                 # pragma: no cover - 宿主缺依赖
        return None


def sealed() -> bool:
    """当前进程能不能真加密（False = 只能明文封装，落盘前会打 warning）。"""
    return _fernet() is not None


def seal(text: str) -> str:
    """把一段文本封起来：能加密就加密，否则加 `plain:` 前缀原样保存。"""
    raw = str(text or "")
    if not raw:
        return ""
    fernet = _fernet()
    if fernet is not None:
        return SEALED_PREFIX + fernet.encrypt(raw.encode("utf-8")).decode("ascii")
    global _WARNED
    if not _WARNED:
        _WARNED = True
        if logger is not None:
            logger.warning("AVHelper 拿不到宿主 SECRET_KEY：换票配方只能明文封装（不影响下载）")
    return PLAIN_PREFIX + base64.b64encode(raw.encode("utf-8")).decode("ascii")


def unseal(blob: Optional[str]) -> str:
    """解封；解不开（换了密钥 / 数据损坏）时返回空串，不抛异常。"""
    text = str(blob or "")
    if not text:
        return ""
    if text.startswith(PLAIN_PREFIX):
        try:
            return base64.b64decode(text[len(PLAIN_PREFIX):].encode("ascii")).decode("utf-8")
        except Exception:
            return ""
    if not text.startswith(SEALED_PREFIX):
        return ""                                    # 认不出的形态：当没有
    fernet = _fernet()
    if fernet is None:
        return ""
    try:
        return fernet.decrypt(text[len(SEALED_PREFIX):].encode("ascii")).decode("utf-8")
    except Exception:
        if logger is not None:
            logger.warning("AVHelper 换票配方解不开（宿主 SECRET_KEY 变过？）：请重新搜索该番号")
        return ""
