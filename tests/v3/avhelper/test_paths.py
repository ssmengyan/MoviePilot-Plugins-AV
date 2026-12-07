"""`paths` 模块的单测：数据根与 javdb 路径的解析顺序、平台资源名、压缩包解包。

全部不联网：`ensure_javdb()` 的下载分支用 monkeypatch 顶掉。
"""

import io
import tarfile
import zipfile
from pathlib import Path


def _tar_gz(payload: bytes) -> bytes:
    """造一个只含 javdb 的 tar.gz。"""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tf:
        info = tarfile.TarInfo("javdb")
        info.size = len(payload)
        tf.addfile(info, io.BytesIO(payload))
    return buffer.getvalue()


def _zip(payload: bytes) -> bytes:
    """造一个只含 javdb 的 zip。"""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.writestr("javdb", payload)
    return buffer.getvalue()


class TestResolveRoot:
    """数据根解析：配置优先，其次历史挂载卷，最后宿主插件数据目录。"""

    def test_configured_value_wins(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "nonexistent")
        fallback = tmp_path / "plugin-data"
        paths_mod.configure(data_root=str(tmp_path / "custom"),
                            javdb_bin="", fallback_root=fallback)
        assert paths_mod.data_root() == tmp_path / "custom"
        assert paths_mod.meta_dir() == tmp_path / "custom" / "meta"
        assert paths_mod.db_path() == tmp_path / "custom" / "meta" / "avhelper.db"

    def test_legacy_mount_wins_over_host_dir(self, paths_mod, tmp_path, monkeypatch):
        legacy = tmp_path / "avhelper"
        legacy.mkdir()
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", legacy)
        monkeypatch.setattr(paths_mod, "LEGACY_DATA_ROOT", legacy / "cache")
        paths_mod.configure(data_root="", javdb_bin="", fallback_root=tmp_path / "plugin-data")
        assert paths_mod.data_root() == legacy / "cache"

    def test_falls_back_to_host_plugin_dir(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        fallback = tmp_path / "plugin-data"
        paths_mod.configure(data_root="  ", javdb_bin="", fallback_root=fallback)
        assert paths_mod.data_root() == fallback


class TestResolveBin:
    """javdb 路径解析：配置 > 历史路径 > PATH > 数据根下 bin。"""

    def test_configured_value_wins(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        paths_mod.configure(data_root=str(tmp_path / "data"),
                            javdb_bin="/opt/bin/javdb", fallback_root=tmp_path)
        assert paths_mod.javdb_bin() == "/opt/bin/javdb"

    def test_legacy_path_when_executable(self, paths_mod, tmp_path, monkeypatch):
        legacy = tmp_path / "avhelper"
        binary = legacy / "bin" / "javdb"
        binary.parent.mkdir(parents=True)
        binary.write_text("#!/bin/sh\n", encoding="utf-8")
        binary.chmod(0o755)
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", legacy)
        monkeypatch.setattr(paths_mod, "LEGACY_JAVDB", binary)
        paths_mod.configure(data_root=str(tmp_path / "data"), javdb_bin="", fallback_root=tmp_path)
        assert paths_mod.javdb_bin() == str(binary)
        assert paths_mod.javdb_ready() is True

    def test_defaults_to_data_root_bin(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        monkeypatch.setattr(paths_mod, "LEGACY_JAVDB", tmp_path / "avhelper" / "bin" / "javdb")
        monkeypatch.setattr(paths_mod.shutil, "which", lambda _name: None)
        paths_mod.configure(data_root=str(tmp_path / "data"), javdb_bin="", fallback_root=tmp_path)
        assert Path(paths_mod.javdb_bin()) == tmp_path / "data" / "bin" / "javdb"
        assert paths_mod.javdb_ready() is False


class TestDataRootGuard:
    """M-7：`data_root` 不能是宿主/系统公共目录，也不能是 SQLite 与媒体根的上级。

    旧实现原样接受配置，而每晚 04:00 的容量淘汰会在 `data_root` 下**全根递归**删文件
    （只保 `avhelper.db*`）—— 填 `/config` 就是把宿主的 `user.db` 与其它插件数据当缓存清掉。
    """

    @staticmethod
    def _isolate(paths_mod, monkeypatch, tmp_path):
        """探针路口径：没有 `/avhelper` 历史卷，全部走传入的 fallback。"""
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "no-legacy-volume")

    def test_dangerous_directories_are_rejected_and_fall_back(self, paths_mod, tmp_path,
                                                             monkeypatch):
        self._isolate(paths_mod, monkeypatch, tmp_path)
        fallback = tmp_path / "plugin-data"
        for bad in ("/", "/config", "/app", "/media", "/media/9kg"):
            warning = paths_mod.configure(data_root=bad, javdb_bin="", fallback_root=fallback)
            assert paths_mod.data_root() == fallback, bad
            assert "已被拒绝" in warning and bad in warning, bad

    def test_ancestor_of_plugin_data_dir_is_rejected(self, paths_mod, tmp_path, monkeypatch):
        """`/config/plugins` 是 SQLite 所在目录的上级：会把其它插件的数据一起卷进来。"""
        self._isolate(paths_mod, monkeypatch, tmp_path)
        fallback = tmp_path / "config" / "plugins" / "AVHelper"
        warning = paths_mod.configure(data_root=str(fallback.parent), javdb_bin="",
                                      fallback_root=fallback)
        assert paths_mod.data_root() == fallback
        assert "上级目录" in warning

    def test_media_root_parent_is_rejected(self, paths_mod, tmp_path, monkeypatch):
        self._isolate(paths_mod, monkeypatch, tmp_path)
        media_root = tmp_path / "media" / "9kg" / "avi"
        warning = paths_mod.configure(data_root=str(tmp_path / "media"), javdb_bin="",
                                      fallback_root=tmp_path / "plugin-data",
                                      protect=[media_root])
        assert paths_mod.data_root() == tmp_path / "plugin-data"
        assert "上级目录" in warning

    def test_relative_path_is_rejected(self, paths_mod, tmp_path, monkeypatch):
        self._isolate(paths_mod, monkeypatch, tmp_path)
        warning = paths_mod.configure(data_root="relative/data", javdb_bin="",
                                      fallback_root=tmp_path / "plugin-data")
        assert paths_mod.data_root() == tmp_path / "plugin-data"
        assert warning

    def test_a_dedicated_directory_is_accepted_silently(self, paths_mod, tmp_path, monkeypatch):
        self._isolate(paths_mod, monkeypatch, tmp_path)
        dedicated = tmp_path / "avhelper-data"
        warning = paths_mod.configure(data_root=str(dedicated), javdb_bin="",
                                      fallback_root=tmp_path / "plugin-data")
        assert paths_mod.data_root() == dedicated
        assert warning == ""
        assert paths_mod.root_issue(str(dedicated)) == ""

    def test_root_issue_is_pure_and_does_not_change_state(self, paths_mod, tmp_path,
                                                        monkeypatch):
        self._isolate(paths_mod, monkeypatch, tmp_path)
        before = paths_mod.data_root()
        assert paths_mod.root_issue("/config")
        assert paths_mod.root_issue("") == ""
        assert paths_mod.data_root() == before


class TestPlatformAsset:
    """Release 资源名按 GOOS/GOARCH 口径拼装。"""
    def test_linux_amd64_uses_tar_gz(self, paths_mod, monkeypatch):
        monkeypatch.setattr(paths_mod.platform, "system", lambda: "Linux")
        monkeypatch.setattr(paths_mod.platform, "machine", lambda: "x86_64")
        name, ext = paths_mod._pick_asset()
        assert name == f"javdb-cli_{paths_mod.JAVDB_VERSION}_linux_amd64.tar.gz"
        assert ext == "tar.gz"

    def test_windows_arm64_uses_zip(self, paths_mod, monkeypatch):
        monkeypatch.setattr(paths_mod.platform, "system", lambda: "Windows")
        monkeypatch.setattr(paths_mod.platform, "machine", lambda: "ARM64")
        name, ext = paths_mod._pick_asset()
        assert name.endswith("_windows_arm64.zip")
        assert ext == "zip"

    def test_unknown_platform_returns_empty(self, paths_mod, monkeypatch):
        monkeypatch.setattr(paths_mod.platform, "system", lambda: "Plan9")
        monkeypatch.setattr(paths_mod.platform, "machine", lambda: "mips")
        assert paths_mod._pick_asset() == ("", "")


class TestExtractArchive:
    """两种压缩格式都能取出 javdb 可执行文件并加上执行位。"""

    def test_tar_gz(self, paths_mod, tmp_path):
        target = tmp_path / "bin" / "javdb"
        assert paths_mod._extract_archive(_tar_gz(b"BIN"), "tar.gz", target) is True
        assert target.read_bytes() == b"BIN"

    def test_zip(self, paths_mod, tmp_path):
        target = tmp_path / "bin" / "javdb"
        assert paths_mod._extract_archive(_zip(b"BIN"), "zip", target) is True
        assert target.read_bytes() == b"BIN"

    def test_missing_member_is_reported(self, paths_mod, tmp_path):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as zf:
            zf.writestr("readme.txt", "nope")
        assert paths_mod._extract_archive(buffer.getvalue(), "zip", tmp_path / "javdb") is False

    def test_corrupt_bytes_are_reported(self, paths_mod, tmp_path):
        assert paths_mod._extract_archive(b"not an archive", "tar.gz", tmp_path / "javdb") is False


class TestEnsureJavdb:
    """`ensure_javdb()`：已就位不发请求；缺文件时下载并解包；失败只回原因不抛异常。"""

    def test_ready_short_circuits(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        binary = tmp_path / "data" / "bin" / "javdb"
        binary.parent.mkdir(parents=True)
        binary.write_text("x", encoding="utf-8")
        binary.chmod(0o755)
        paths_mod.configure(data_root=str(tmp_path / "data"), javdb_bin="", fallback_root=tmp_path)
        monkeypatch.setattr(paths_mod, "_download",
                            lambda *a, **k: (_ for _ in ()).throw(AssertionError("不该下载")))
        ok, detail = paths_mod.ensure_javdb()
        assert ok is True and detail == str(binary)

    def test_downloads_and_extracts(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        paths_mod.configure(data_root=str(tmp_path / "data"), javdb_bin="", fallback_root=tmp_path)
        monkeypatch.setattr(paths_mod.platform, "system", lambda: "Linux")
        monkeypatch.setattr(paths_mod.platform, "machine", lambda: "x86_64")
        monkeypatch.setattr(paths_mod, "_download", lambda url, proxy, **k: _tar_gz(b"BIN"))
        ok, detail = paths_mod.ensure_javdb(proxy="http://proxy:7890")
        assert ok is True
        assert Path(detail).read_bytes() == b"BIN"

    def test_download_failure_is_reported(self, paths_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(paths_mod, "LEGACY_ROOT", tmp_path / "avhelper")
        paths_mod.configure(data_root=str(tmp_path / "data"), javdb_bin="", fallback_root=tmp_path)
        monkeypatch.setattr(paths_mod.platform, "system", lambda: "Linux")
        monkeypatch.setattr(paths_mod.platform, "machine", lambda: "x86_64")

        def boom(*_args, **_kwargs):
            raise OSError("network down")

        monkeypatch.setattr(paths_mod, "_download", boom)
        ok, detail = paths_mod.ensure_javdb()
        assert ok is False
        assert "javdb" in detail and "network down" in detail


class TestCacheLimit:
    """缓存上限（GB）归一（0.6.3）：默认 1G，脏数据回落默认值，上下夹取。

    这一条是**用户点名的默认值**：老版本写死 60G，对小硬盘用户过于吓人；
    实测数据根长期占用不到 0.3G，所以默认 1G。归零**不等于**「不限制」：
    淘汰逻辑拿它当字节上限，0 会让每晚 4 点的清理把缓存目录整个清空。
    """

    def test_default_is_one_gigabyte(self, paths_mod):
        assert paths_mod.DEFAULT_CACHE_MAX_GB == 1.0
        assert paths_mod.cache_limit_gb(None) == 1.0
        assert paths_mod.cache_limit_gb("") == 1.0
        assert paths_mod.cache_limit_gb("   ") == 1.0
        assert paths_mod.cache_limit_gb("abc") == 1.0

    def test_zero_and_negative_fall_back_instead_of_unlimited(self, paths_mod):
        assert paths_mod.cache_limit_gb(0) == 1.0
        assert paths_mod.cache_limit_gb("0") == 1.0
        assert paths_mod.cache_limit_gb(-5) == 1.0
        assert paths_mod.cache_limit_gb(float("nan")) == 1.0
        assert paths_mod.cache_limit_gb(float("inf")) == 1.0

    def test_parses_and_clamps(self, paths_mod):
        assert paths_mod.cache_limit_gb("2.5") == 2.5
        assert paths_mod.cache_limit_gb(3) == 3.0
        assert paths_mod.cache_limit_gb(0.01) == paths_mod.CACHE_MAX_GB_MIN
        assert paths_mod.cache_limit_gb(999999) == paths_mod.CACHE_MAX_GB_MAX

    def test_bytes_form(self, paths_mod):
        assert paths_mod.cache_limit_bytes("2") == 2 * 1024 ** 3
        assert paths_mod.cache_limit_bytes("") == 1024 ** 3


class TestResources:
    """资源目录解析：内置目录兜底，`{data_root}/resources` 逐文件覆盖。

    这些文件是**随包发行**的代码资产（映射表/词典），所以内置路径必须存在且优先级的
    判据是「文件在不在」而不是「配置写没写」——用户只覆盖一份时另两份仍走内置。
    """

    def test_builtin_exists_and_is_used_by_default(self, paths_mod, tmp_path):
        paths_mod.configure(data_root=str(tmp_path / "root"), javdb_bin="",
                            fallback_root=tmp_path / "plugin-data")
        assert paths_mod.resources_dir() == paths_mod.BUILTIN_RESOURCES
        # 找不到的资源返回内置路径，绝不抛异常（资源缺失只该让刮削降级）
        assert paths_mod.resource_file("nope.xml") == paths_mod.BUILTIN_RESOURCES / "nope.xml"
        assert paths_mod.resource_file("") == paths_mod.BUILTIN_RESOURCES

    def test_user_override_wins_per_file(self, paths_mod, tmp_path):
        root = tmp_path / "root"
        override = root / "resources"
        override.mkdir(parents=True)
        (override / "mapping_actor.xml").write_text("<x/>", encoding="utf-8")
        paths_mod.configure(data_root=str(root), javdb_bin="", fallback_root=tmp_path / "p")
        assert paths_mod.resources_dir() == override
        assert paths_mod.resource_file("mapping_actor.xml") == override / "mapping_actor.xml"
        # 没被覆盖的那份仍旧走内置
        assert paths_mod.resource_file("NOTICE.md") == \
            paths_mod.BUILTIN_RESOURCES / "NOTICE.md"
