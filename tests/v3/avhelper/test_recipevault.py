"""换票配方的服务端密封（安全批次一 H-1 / L-2）：`recipevault` 的加解密与降级口径。

盯住三件事：

1. **能加密时真的加密**：密文里搜不到配方原文（base64 只是编码，等于明文）；
2. **密钥变了不静默用错**：换 `SECRET_KEY` 后 `unseal()` 回空串（下载会回落到磁力 / 让用户重搜）；
3. **拿不到宿主密钥时降级但如实报告**：`plain:` 前缀 + `sealed()` 为 False（落盘前会 warning）。
"""

import types



def _with_secret(monkeypatch, recipevault_mod, secret: str) -> None:
    """把宿主 `settings.SECRET_KEY` 换成给定值并清掉派生密钥缓存。"""
    fake = types.SimpleNamespace(SECRET_KEY=secret)
    monkeypatch.setattr(recipevault_mod, "_settings", lambda: fake)
    recipevault_mod.reset()


RECIPE = (
    "[eyJtZXRob2QiOiJwb3N0IiwiaGVhZGVyIjp7IngtYXBpLWtleSI6Ik1URUFNX0tFWSJ9fV0"
    "https://api.m-team.cc/api/torrent/genDlToken"
)


class TestSealWithHostKey:
    def test_sealed_output_hides_plaintext(self, recipevault_mod, monkeypatch):
        _with_secret(monkeypatch, recipevault_mod, "host-secret-key")
        assert recipevault_mod.sealed() is True
        blob = recipevault_mod.seal(RECIPE)
        assert blob.startswith(recipevault_mod.SEALED_PREFIX)
        assert "MTEAM_KEY" not in blob and RECIPE not in blob
        assert recipevault_mod.unseal(blob) == RECIPE

    def test_different_host_key_cannot_open_it(self, recipevault_mod, monkeypatch):
        _with_secret(monkeypatch, recipevault_mod, "host-secret-key")
        blob = recipevault_mod.seal(RECIPE)
        _with_secret(monkeypatch, recipevault_mod, "another-host-key")
        assert recipevault_mod.unseal(blob) == ""

    def test_empty_and_unknown_blobs_are_empty(self, recipevault_mod, monkeypatch):
        _with_secret(monkeypatch, recipevault_mod, "host-secret-key")
        assert recipevault_mod.seal("") == ""
        assert recipevault_mod.unseal("") == ""
        assert recipevault_mod.unseal("not-a-sealed-blob") == ""

    def test_passphrase_roundtrip_is_stable(self, recipevault_mod, monkeypatch):
        """同一个密钥封两次得到不同密文（Fernet 带随机 IV），但都能解回原文。"""
        _with_secret(monkeypatch, recipevault_mod, "host-secret-key")
        first = recipevault_mod.seal(RECIPE)
        second = recipevault_mod.seal(RECIPE)
        assert first != second
        assert recipevault_mod.unseal(first) == recipevault_mod.unseal(second) == RECIPE


class TestWithoutHostKey:
    def test_falls_back_to_plain_and_reports_it(self, recipevault_mod, monkeypatch):
        """拿不到宿主 `SECRET_KEY`：功能不能坏，但 `sealed()` 必须如实说 False。"""
        monkeypatch.setattr(recipevault_mod, "_settings", lambda: None)
        recipevault_mod.reset()
        assert recipevault_mod.sealed() is False
        blob = recipevault_mod.seal(RECIPE)
        assert blob.startswith(recipevault_mod.PLAIN_PREFIX)
        assert recipevault_mod.unseal(blob) == RECIPE
