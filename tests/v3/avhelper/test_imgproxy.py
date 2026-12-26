"""`imgproxy.py` 单测：白名单/SSRF、XOR 解包、Emby 原图直取、封面智能裁切。

本文件只碰 `imgproxy`（契约 §3.5），全部走假 HTTP 层 —— **不真连图床、不真连 Emby**。
`imgproxy` 的磁盘缓存被 monkeypatch 到 `tmp_path`（`paths._DATA_ROOT`），不污染线上缓存。
"""

import importlib.util
import io
import os
import sys
import threading
import types
from pathlib import Path

import pytest

PLUGIN_DIR = Path(__file__).resolve().parents[3] / "plugins.v3" / "avhelper"
# 与 conftest 用同一个合成包名：避免同一份模块被加载出两个互不相干的副本
PKG_NAME = "avhelper_under_test"


def _load(name: str):
    """按 conftest 的口径加载插件目录下的单个模块（本文件不改 conftest，故自带一份）。"""
    if PKG_NAME not in sys.modules:
        pkg = types.ModuleType(PKG_NAME)
        pkg.__path__ = [str(PLUGIN_DIR)]
        sys.modules[PKG_NAME] = pkg
    key = f"{PKG_NAME}.{name}"
    if key in sys.modules:
        return sys.modules[key]
    spec = importlib.util.spec_from_file_location(key, PLUGIN_DIR / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[key] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="session")
def imgproxy():
    """imgproxy 模块（延迟导入 Pillow，本机有没有都能加载）。"""
    return _load("imgproxy")


@pytest.fixture
def cache_root(imgproxy, monkeypatch, tmp_path):
    """把数据根指到 tmp_path —— 图片缓存落 tmp，不碰线上 `/avhelper/cache`。"""
    paths_mod = _load("paths")
    monkeypatch.setattr(paths_mod, "_DATA_ROOT", tmp_path)
    return tmp_path


class _FakeResp:
    """`urllib` 响应对象的最小替身（支持 `with` / `read(n)` / `status`）。"""

    def __init__(self, body: bytes, status: int = 200):
        self.body = body
        self.status = status

    def read(self, size: int = -1) -> bytes:
        # 生产代码用 `read(MAX+1)` 限读（0.9.4 B1），替身必须支持带参数的 read
        return self.body if size is None or size < 0 else self.body[:size]

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class _FakeHTTP:
    """假 HTTP 层：记录每次调用，按预设脚本回响应或抛异常。"""

    def __init__(self, *results):
        self.calls = []
        self._results = list(results)

    def __call__(self, req, proxy="", timeout=45, direct=False, follow_redirects=True):
        self.calls.append({"url": getattr(req, "full_url", str(req)),
                           "headers": dict(getattr(req, "headers", {}) or {}),
                           "proxy": proxy, "timeout": timeout, "direct": direct,
                           "follow_redirects": follow_redirects})
        if not self._results:
            raise AssertionError("假 HTTP 层没有更多预设响应了（第 %d 次调用）" % len(self.calls))
        item = self._results.pop(0)
        if isinstance(item, Exception):
            raise item
        return _FakeResp(item)

    @property
    def urls(self):
        return [c["url"] for c in self.calls]


def test_web_cover_skips_old_disk_cache_and_shares_app_cache(imgproxy, cache_root, monkeypatch):
    import hashlib

    web = "https://c0.jdbstatic.com/covers/eb/EbQm8A.jpg"
    app = "https://tp.mllsh.com/rhe951l4q/covers/eb/EbQm8A.jpg"
    old = Path(imgproxy.cache_dir()) / (hashlib.sha1(web.encode()).hexdigest() + ".jpg")
    old.parent.mkdir(parents=True, exist_ok=True)
    old.write_bytes(b"\xff\xd8\xffold")
    http = _FakeHTTP(b"\xff\xd8\xffnew")
    monkeypatch.setattr(imgproxy, "_open", http)
    assert imgproxy.cached_etag(url=web) is None
    assert imgproxy.fetch(web) == imgproxy.fetch(app) == b"\xff\xd8\xffnew"
    assert http.urls == [app]
    assert imgproxy.cached_etag(url=web) == imgproxy.cached_etag(url=app)


@pytest.mark.parametrize("url", [
    "https://c0.jdbstatic.com/thumbs/eb/EbQm8A.jpg",
    "https://c0.jdbstatic.com/samples/eb/EbQm8A_l_0.jpg",
    "https://c0.jdbstatic.com/avatars/eb/EbQm8A.jpg",
    "https://c0.jdbstatic.com.evil.example/covers/eb/EbQm8A.jpg",
    "https://c0.jdbstatic.com@evil.example/covers/eb/EbQm8A.jpg",
    "https://c0.jdbstatic.com/covers/../EbQm8A.jpg",
    "https://c0.jdbstatic.com/covers/eb/EbQm8A.jpg?sig=abc",
])
def test_only_standard_javdb_covers_are_rerouted(imgproxy, url):
    assert imgproxy.preferred_cover(url) == url
    assert not imgproxy.cover_thumbnail(url)


def _bands(width=1400, height=1000):
    """左红 / 中绿 / 右蓝的三段色带图：用来验证到底裁了哪一侧。"""
    Image = pytest.importorskip("PIL.Image")
    img = Image.new("RGB", (width, height), (255, 0, 0))
    third = width // 3
    img.paste((0, 255, 0), (third, 0, 2 * third, height))
    img.paste((0, 0, 255), (2 * third, 0, width, height))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue(), img


# ---------------------------------------------------------------------------
# 一、白名单与 SSRF 边界
# ---------------------------------------------------------------------------

ALLOWED_EXACT = [
    "https://tp.spfcas.com/rhe951l4q/covers/96/96GB0p.jpg",
    # JavDB 图床现役域名（2026-12-05，Issue #8）：与旧域同一条 CDN、同样的 XOR 包装
    "https://tp.mllsh.com/rhe951l4q/covers/qa/qA33DD.jpg",
    "https://tp.mllsh.com/rhe951l4q/small_covers/qa/qA33DD.jpg",
    "https://tp.mllsh.com/rhe951l4q/samples/qa/qA33DD_l_0.jpg",
    "https://tp.mllsh.com/rhe951l4q/avatars/kg/kGqY.jpg",
    "https://images.projectjav.com/data/screenshots/snos-380.jpg?v=1791538589",
    "https://cf.javfree.me/HLIC/GVH-883-1080p.jpeg",
    "https://img.j-cdn.com/avatar/60390.jpg",
    "https://raw.githubusercontent.com/gfriends/gfriends/master/Content/1-Diaz/Rio.jpg",
    # jsdelivr 镜像：只放行 gfriends 仓库（0.9.4 B1 的路径前缀限制）
    "https://cdn.jsdelivr.net/gh/gfriends/gfriends@master/Content/1-Diaz/Rio.jpg",
]

ALLOWED_SUFFIX = [
    "https://c0.jdbstatic.com/covers/96/96GB0p.jpg",
    "https://c1.jdbstatic.com/avatars/yp/YPKz.jpg",
    "https://images.jdbstatic.com/x.png",
    "https://pics.dmm.co.jp/digital/video/snos00380/snos00380pl.jpg",
    "https://awsimgsrc.dmm.co.jp/pics_dig/digital/video/snos00380/snos00380pl.jpg",
]

REJECTED = [
    # 后缀域的反例：不许"以白名单串结尾"就算数
    "https://evil-jdbstatic.com/covers/96/96GB0p.jpg",
    "https://evil-dmm.co.jp/x.jpg",
    "https://jdbstatic.com/x.jpg",                  # 域本身不在白名单（只认子域）
    "https://dmm.co.jp/x.jpg",
    "https://nottp.spfcas.com/x.jpg",               # 精确域不认子域
    "https://tp.spfcas.com.evil.com/x.jpg",
    "https://nottp.mllsh.com/x.jpg",               # 现役域同样是精确匹配
    "https://tp.mllsh.com.evil.com/x.jpg",
    "https://mllsh.com/x.jpg",                     # 裸域不在白名单（只有 tp. 这个子域）
    "https://ftp.mllsh.com/cover/95114/96/96/96239p.jpg",   # 公网已 NXDOMAIN 的老图床：不放行（Issue #8）
    "https://raw.githubusercontent.com.evil.com/x.jpg",
    # GitHub / jsdelivr 只放行 gfriends 仓库（0.9.4 B1）：别把公共 CDN 当自家图床
    "https://raw.githubusercontent.com/evil/repo/master/x.png",
    "https://raw.githubusercontent.com/gfriends/gfriends/master/Filetree.json",
    "https://cdn.jsdelivr.net/gh/evil/repo@master/x.png",
    "https://cdn.jsdelivr.net/npm/vue@3/dist/vue.js",
    # MetaTube 遗留域已从白名单删除（0.9.4 B1：库里 0 引用）
    "https://pic.duga.jp/unsecure/firststar/1968/noauth/jacket.jpg",
    # scheme
    "http://tp.spfcas.com/x.jpg",
    "http://tp.mllsh.com/x.jpg",
    "http://pics.dmm.co.jp/digital/video/x/x.jpg",
    "ftp://tp.spfcas.com/x.jpg",
    "//tp.spfcas.com/x.jpg",
    # IP 字面量（含局域网 Emby 本身：它有自己的入口 `emby_image()`，不走 /img）
    # 地址一律用 RFC 5737 TEST-NET（`192.0.2.0/24`）：既保住"IP 字面量"这条语义，
    # 又不泄露任何真实内网坐标（`tests/` 会随公开仓库发布）。
    "https://127.0.0.1/x.jpg",
    "http://192.0.2.50:8096/emby/Items/1/Images/Primary",
    "https://[::1]/x.jpg",
    "https://2130706433/x.jpg",
    # `@` 混淆（userinfo）
    "https://tp.spfcas.com@evil.com/x.jpg",
    "https://tp.mllsh.com@evil.com/x.jpg",
    "https://evil.com@tp.spfcas.com/x.jpg",
    "https://user:pw@tp.spfcas.com/x.jpg",   # sensitive-ok 反例：userinfo 混淆正是要挡的写法
    # 非标端口
    "https://tp.spfcas.com:8080/x.jpg",
    "https://tp.mllsh.com:8080/x.jpg",
    "https://tp.spfcas.com:abc/x.jpg",
    # 空 / 畸形
    "",
    None,
    "tp.spfcas.com/x.jpg",
    "https://",
    "https:///x.jpg",
    "https://localhost/x.jpg",
]


@pytest.mark.parametrize("url", ALLOWED_EXACT)
def test_is_allowed_exact_hosts(imgproxy, url):
    assert imgproxy.is_allowed(url) is True


@pytest.mark.parametrize("url", ALLOWED_SUFFIX)
def test_is_allowed_suffix_hosts(imgproxy, url):
    assert imgproxy.is_allowed(url) is True


@pytest.mark.parametrize("url", REJECTED)
def test_is_allowed_rejects(imgproxy, url):
    assert imgproxy.is_allowed(url) is False


def test_suffix_rule_is_dot_bound(imgproxy, monkeypatch):
    """后缀必须带点：`evil-jdbstatic.com` / 裸域 一律不通过（验收硬用例）。"""
    assert imgproxy.host_allowed("c0.jdbstatic.com") is True
    assert imgproxy.host_allowed("evil-jdbstatic.com") is False
    assert imgproxy.host_allowed("jdbstatic.com") is False
    assert imgproxy.host_allowed("pics.dmm.co.jp") is True
    assert imgproxy.host_allowed("evil-dmm.co.jp") is False
    assert imgproxy.host_allowed("127.0.0.1") is False
    assert imgproxy.host_allowed("") is False
    # 白名单里漏写前导点也必须仍然安全（自动补点，不靠配的人记得）
    monkeypatch.setattr(imgproxy, "ALLOWED_SUFFIXES", ("jdbstatic.com",))
    assert imgproxy.host_allowed("c0.jdbstatic.com") is True
    assert imgproxy.host_allowed("evil-jdbstatic.com") is False


def test_upgrade_scheme_only_for_whitelisted(imgproxy):
    """MetaTube/javtxt 给的 DMM 图是 http → 只给白名单域升级，别的原样退回。"""
    assert imgproxy.upgrade_scheme("http://pics.dmm.co.jp/a/b.jpg") == \
        "https://pics.dmm.co.jp/a/b.jpg"
    assert imgproxy.upgrade_scheme("http://tp.spfcas.com/x.jpg") == \
        "https://tp.spfcas.com/x.jpg"
    assert imgproxy.upgrade_scheme("http://evil-jdbstatic.com/x.jpg") == \
        "http://evil-jdbstatic.com/x.jpg"
    assert imgproxy.upgrade_scheme("https://tp.spfcas.com/x.jpg") == \
        "https://tp.spfcas.com/x.jpg"
    assert imgproxy.upgrade_scheme("http://192.0.2.50/x.jpg") == \
        "http://192.0.2.50/x.jpg"


# ---------------------------------------------------------------------------
# 二、Referer 策略
# ---------------------------------------------------------------------------

def test_referer_policy(imgproxy):
    """每个 host 的 Referer 按实测定；未知 host 走历史默认值。"""
    assert imgproxy.referer_for("tp.spfcas.com") == "https://javdb.com/"
    assert imgproxy.referer_for("tp.mllsh.com") == "https://javdb.com/"   # 现役域：实测三种 Referer 全 200
    assert imgproxy.referer_for("images.projectjav.com") == "https://projectjav.com/"
    assert imgproxy.referer_for("cf.javfree.me") == ""
    assert imgproxy.referer_for("img.j-cdn.com") == "https://javtxt.net/"   # 严格：只有它放行
    # MetaTube 遗留域（0.9.4 B1 删掉）：既不在白名单，也没有专门的 Referer
    assert imgproxy.host_allowed("pic.duga.jp") is False
    assert imgproxy.referer_for("raw.githubusercontent.com") == ""
    assert imgproxy.referer_for("c0.jdbstatic.com") == ""                   # 后缀域
    assert imgproxy.referer_for("pics.dmm.co.jp") == ""
    assert imgproxy.referer_for("unknown.example.com") == imgproxy.DEFAULT_REFERER


def test_fetch_sends_referer_per_host(imgproxy, cache_root, monkeypatch):
    jpeg = b"\xff\xd8\xff\xdb" + b"\x00" * 64
    http = _FakeHTTP(jpeg, jpeg, jpeg)
    monkeypatch.setattr(imgproxy, "_open", http)
    imgproxy.fetch("https://images.projectjav.com/a.jpg")
    imgproxy.fetch("https://img.j-cdn.com/avatar/1.jpg")
    imgproxy.fetch("https://tp.mllsh.com/rhe951l4q/covers/qa/qA33DD.jpg")
    assert http.calls[0]["headers"]["Referer"] == "https://projectjav.com/"
    assert http.calls[1]["headers"]["Referer"] == "https://javtxt.net/"
    assert http.calls[2]["headers"]["Referer"] == "https://javdb.com/"


def test_fetch_unwraps_mllsh_xor_wrapped_jpeg(imgproxy, cache_root, monkeypatch):
    """Issue #8 的回归用例：现役图床 tp.mllsh.com 的封面必须能取到并解包成 JPEG。

    2026-12-05 实测它与 tp.spfcas.com 是同一条 CDN：同一路径字节完全相同，
    `Content-Type: application/octet-stream`、首字节为 XOR key。改前 `is_allowed()`
    直接拒绝（白名单只有旧域）→ `/img` 连请求都不发就回 404，封面/预览图全线空白。
    """
    jpeg = b"\xff\xd8\xff\xe0" + b"Exif" + bytes(range(256)) * 2
    key = 0x5A                                   # 实测封面首字节就是 0x5A
    wrapped = bytes([key]) + bytes(b ^ key for b in jpeg)
    http = _FakeHTTP(wrapped)
    monkeypatch.setattr(imgproxy, "_open", http)

    url = "https://tp.mllsh.com/rhe951l4q/covers/qa/qA33DD.jpg"
    assert imgproxy.is_allowed(url) is True
    assert imgproxy.cached(url) is False
    assert imgproxy.fetch(url) == jpeg
    assert http.urls == [url]
    assert imgproxy.cached(url) is True
    # 命中缓存不再发请求，且第二次拿到的仍是解包后的 JPEG
    assert imgproxy.fetch(url) == jpeg
    assert len(http.calls) == 1


# ---------------------------------------------------------------------------
# 三、XOR 解包 / 魔数（向后兼容）
# ---------------------------------------------------------------------------

def test_unwrap_passes_plain_images(imgproxy):
    """WebP/PNG/JPEG/GIF 直传（长图是 WebP，必须原样透传）。"""
    webp = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x01" * 16
    png = b"\x89PNG\r\n\x1a\n" + b"\x02" * 20
    jpeg = b"\xff\xd8\xff\xe0" + b"\x03" * 20
    gif = b"GIF89a" + b"\x04" * 20
    for blob in (webp, png, jpeg, gif):
        assert imgproxy.unwrap(blob) == blob
        assert imgproxy.is_plain_image(blob) is True


def test_unwrap_rejects_non_webp_riff(imgproxy):
    """裸 `RIFF` 不等于图片：WAV/AVI 不该被当成"已是图片"放行（本次收紧的点）。"""
    wav = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x05" * 16
    assert imgproxy.is_plain_image(wav) is False
    assert imgproxy.unwrap(wav) != wav
    # 但 WebP 仍然直传
    assert imgproxy.is_plain_image(b"RIFF\x24\x00\x00\x00WEBPVP8 ") is True


def test_unwrap_xor_wrapped_jpeg(imgproxy):
    """JavDB 图床的 XOR 包装：首字节为 key，其余逐字节异或。"""
    jpeg = b"\xff\xd8\xff\xdb" + bytes(range(30))
    key = 0x5A
    wrapped = bytes([key]) + bytes(b ^ key for b in jpeg[:-1])
    assert imgproxy.unwrap(wrapped + bytes([jpeg[-1] ^ key])) == jpeg
    assert imgproxy.unwrap(b"\x01\x02") == b"\x01\x02"      # 太短 → 原样返回


def test_media_type_by_magic(imgproxy):
    assert imgproxy.media_type(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "image/webp"
    assert imgproxy.media_type(b"\x89PNG\r\n\x1a\n") == "image/png"
    assert imgproxy.media_type(b"GIF89a") == "image/gif"
    assert imgproxy.media_type(b"\xff\xd8\xff\xe0") == "image/jpeg"
    assert imgproxy.media_type(b"RIFF\x00\x00\x00\x00WAVE") == "application/octet-stream"
    assert imgproxy.media_type(b"<html>") == "application/octet-stream"


# ---------------------------------------------------------------------------
# 四、fetch()：缓存、解包、白名单闸门（签名与行为向后兼容）
# ---------------------------------------------------------------------------

def test_fetch_unwraps_and_caches(imgproxy, cache_root, monkeypatch):
    jpeg = b"\xff\xd8\xff\xdb" + bytes(range(256)) * 2
    key = 0x33
    wrapped = bytes([key]) + bytes(b ^ key for b in jpeg)
    http = _FakeHTTP(wrapped)
    monkeypatch.setattr(imgproxy, "_open", http)

    url = "https://tp.spfcas.com/rhe951l4q/covers/96/96GB0p.jpg"
    assert imgproxy.cached(url) is False
    assert imgproxy.fetch(url) == jpeg
    assert len(http.calls) == 1
    assert imgproxy.cached(url) is True
    # 命中缓存不再发请求
    assert imgproxy.fetch(url) == jpeg
    assert len(http.calls) == 1
    # 缓存文件就在 images 目录下，且不是 emby- 前缀
    files = [p.name for p in (cache_root / "images").glob("*")]
    assert len(files) == 1 and not files[0].startswith("emby-")


def test_fetch_webp_passthrough(imgproxy, cache_root, monkeypatch):
    webp = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x0a" * 32
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(webp))
    got = imgproxy.fetch("https://images.projectjav.com/data/screenshots/x.jpg")
    assert got == webp
    assert imgproxy.media_type(got) == "image/webp"


def test_fetch_blocks_before_network(imgproxy, cache_root, monkeypatch):
    """非白名单 / IP / `@` 混淆：一次网络都不发。

    （白名单域的 `http://` 是**故意**升级成 https 后放行的，见 `test_fetch_upgrades_dmm_http`；
    它们在 `is_allowed()` 层面仍然是 False，由 `test_is_allowed_rejects` 覆盖。）
    """
    http = _FakeHTTP()
    monkeypatch.setattr(imgproxy, "_open", http)
    for url in REJECTED:
        if isinstance(url, str) and imgproxy.is_allowed(imgproxy.upgrade_scheme(url)):
            continue
        assert imgproxy.fetch(url) is None
    assert http.calls == []


def test_fetch_upgrades_dmm_http(imgproxy, cache_root, monkeypatch):
    """MetaTube(JAV321) 给的 `http://pics.dmm.co.jp/…` 要能取到，且真的走 https。"""
    jpeg = b"\xff\xd8\xff\xdb" + b"\x0b" * 32
    http = _FakeHTTP(jpeg)
    monkeypatch.setattr(imgproxy, "_open", http)
    got = imgproxy.fetch("http://pics.dmm.co.jp/digital/video/ssis00001/ssis00001ps.jpg")
    assert got == jpeg
    assert http.urls == ["https://pics.dmm.co.jp/digital/video/ssis00001/ssis00001ps.jpg"]
    # 升级后的 URL 与直接传 https 命中同一份缓存
    assert imgproxy.cached("https://pics.dmm.co.jp/digital/video/ssis00001/ssis00001ps.jpg")
    assert imgproxy.fetch("https://pics.dmm.co.jp/digital/video/ssis00001/ssis00001ps.jpg") == jpeg
    assert len(http.calls) == 1


def test_fetch_rejects_non_image_and_http_errors(imgproxy, cache_root, monkeypatch):
    """非图片正文 / 网络异常都算取不到；网络异常会内部重试 2 次（1.1.7），这里把等待清零。"""
    html = b"<!DOCTYPE html><html>403</html>"
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(html))
    assert imgproxy.fetch("https://tp.spfcas.com/x.jpg") is None
    _waits(imgproxy, monkeypatch)
    monkeypatch.setattr(imgproxy, "_open",
                        _FakeHTTP(OSError("boom"), OSError("boom"), OSError("boom")))
    assert imgproxy.fetch("https://tp.spfcas.com/y.jpg") is None
    assert imgproxy.last_fetch_error() == "upstream_error"


def test_fetch_passes_proxy(imgproxy, cache_root, monkeypatch):
    http = _FakeHTTP(b"\xff\xd8\xff\xdb" + b"\x0c" * 16)
    monkeypatch.setattr(imgproxy, "_open", http)
    imgproxy.fetch("https://tp.spfcas.com/p.jpg", proxy="http://proxy.invalid:7890")
    assert http.calls[0]["proxy"] == "http://proxy.invalid:7890"
    assert http.calls[0]["direct"] is False


# ---------------------------------------------------------------------------
# 五、emby_image()：拼 URL、缓存键、失败降级
# ---------------------------------------------------------------------------

EMBY = "http://192.0.2.50:8096"   # RFC 5737 TEST-NET：假的局域网地址，不泄露真实坐标
# 假密钥：这里**只**用于拼 URL 与缓存键的断言，绝不是真凭据。
# ⚠️ 2026-10-14 修：这个常量原先被写成了本机线上 Emby 的真实 API Key，而 `tests/` 会随
# 公开仓库（`MoviePilot-Plugins-AV/` 子树）一起发布 —— 等于把密钥公开。任何测试都不得内置真凭据。
KEY = "fake-emby-api-key-for-tests"
JPEG = b"\xff\xd8\xff\xe0" + b"\x0d" * 128


def test_emby_image_uses_token_header_and_no_key_in_url(imgproxy, cache_root, monkeypatch):
    """0.9.4 B2：密钥走 `X-Emby-Token` 请求头，**URL 里不许出现 api_key**。"""
    http = _FakeHTTP(JPEG)
    monkeypatch.setattr(imgproxy, "_open", http)

    assert imgproxy.emby_image(EMBY, KEY, "12598") == JPEG
    assert http.urls == ["%s/emby/Items/12598/Images/Primary" % EMBY]
    assert "api_key" not in http.urls[0]
    # urllib 会把头名规范成 `X-emby-token`（首字母大写），所以按小写比对
    headers = {name.lower(): value for name, value in http.calls[0]["headers"].items()}
    assert headers["x-emby-token"] == KEY
    # 局域网直连 + 不跟跳转（跟到别的 host 就等于把 token 发出去）
    assert http.calls[0]["direct"] is True
    assert http.calls[0]["proxy"] == ""
    assert http.calls[0]["follow_redirects"] is False
    assert http.calls[0]["headers"]["Accept"] == "image/*"


def test_emby_image_falls_back_to_query_on_401(imgproxy, cache_root, monkeypatch):
    """老版本 Emby 只认查询串：401 时回退一次（键会进 URL，但日志已脱敏）。"""

    class _HTTP401:
        def __init__(self):
            self.calls = []

        def __call__(self, req, proxy="", timeout=45, direct=False, follow_redirects=True):
            self.calls.append(getattr(req, "full_url", str(req)))
            if len(self.calls) == 1:
                raise imgproxy.urllib.error.HTTPError(
                    self.calls[0], 401, "Unauthorized", {}, None)
            return _FakeResp(JPEG)

    http = _HTTP401()
    monkeypatch.setattr(imgproxy, "_open", http)
    assert imgproxy.emby_image(EMBY, KEY, "401-fallback") == JPEG
    assert http.calls[0] == "%s/emby/Items/401-fallback/Images/Primary" % EMBY
    assert http.calls[1] == "%s/emby/Items/401-fallback/Images/Primary?api_key=%s" % (EMBY, KEY)


def test_emby_image_rejects_unknown_image_type(imgproxy, cache_root, monkeypatch):
    """类型白名单（B1）：非法 type 连请求都不发、不建缓存键。"""
    http = _FakeHTTP()
    monkeypatch.setattr(imgproxy, "_open", http)
    for bad in ("../../etc/passwd", "Primary/../../x", "Whatever", "x" * 80):
        assert imgproxy.emby_image(EMBY, KEY, "12598", bad) is None
    assert http.calls == []


def test_emby_image_host_normalization(imgproxy, cache_root, monkeypatch):
    """`host` 带尾斜杠 / 带 `/emby` / 不带 scheme 都要拼成同一个 URL。"""
    seen = []
    for idx, host in enumerate(("http://192.0.2.50:8096/",
                                "http://192.0.2.50:8096/emby",
                                "192.0.2.50:8096")):
        item = "1259%d" % idx                       # 换 id，免得第二次就命中缓存不发请求
        http = _FakeHTTP(JPEG)
        monkeypatch.setattr(imgproxy, "_open", http)
        imgproxy.emby_image(host, KEY, item)
        seen.append(http.urls[0])
    assert seen == ["%s/emby/Items/1259%d/Images/Primary" % (EMBY, i)
                    for i in range(3)]
    assert imgproxy.emby_base("http://192.0.2.50:8096/emby/") == EMBY
    assert imgproxy.emby_base("192.0.2.50:8096") == EMBY
    assert imgproxy.emby_base("") == ""


def test_emby_image_img_type_and_person(imgproxy, cache_root, monkeypatch):
    """`Backdrop/0` 与 `?emby_person=`（就是另一个 item id）都要支持。"""
    http = _FakeHTTP(JPEG, JPEG)
    monkeypatch.setattr(imgproxy, "_open", http)
    imgproxy.emby_image(EMBY, KEY, "12598", "Backdrop/0")
    imgproxy.emby_image(EMBY, KEY, "fake-person-id-0001")   # Person Id
    assert http.urls[0].endswith("/Images/Backdrop/0")
    assert http.urls[1] == "%s/emby/Items/fake-person-id-0001/Images/Primary" % EMBY


def test_emby_cache_key_is_separate_from_url_cache(imgproxy, cache_root, monkeypatch):
    """emby 图与普通 URL 图、不同 img_type、不同 item 的缓存键必须互不相同。"""
    http = _FakeHTTP(JPEG, JPEG, JPEG, JPEG)
    monkeypatch.setattr(imgproxy, "_open", http)
    url = "https://tp.spfcas.com/rhe951l4q/covers/96/96GB0p.jpg"
    imgproxy.fetch(url)
    imgproxy.emby_image(EMBY, KEY, "12598")
    imgproxy.emby_image(EMBY, KEY, "12598", "Thumb")
    imgproxy.emby_image(EMBY, KEY, "12599")
    names = sorted(p.name for p in (cache_root / "images").glob("*"))
    assert len(names) == 4, names
    emby_files = [n for n in names if n.startswith("emby-")]
    assert len(emby_files) == 3
    url_file = [n for n in names if not n.startswith("emby-")][0]
    # 缓存键是 sha1("emby:<id>:<type>")，绝不可能撞上 sha1(URL)
    emby_name = os.path.basename(imgproxy.emby_cache_path("12598"))
    assert emby_name in names and emby_name.startswith("emby-") and emby_name != url_file
    assert imgproxy.emby_cache_path("12598") == imgproxy.emby_cache_path("12598", "Primary")
    assert imgproxy.emby_cache_path("12598") != imgproxy.emby_cache_path("12598", "Thumb")
    assert imgproxy.emby_cache_path("12598") != imgproxy.emby_cache_path("12599")
    # 与 URL 图的缓存路径不可能同一条（前缀 + 摘要口径都不同）
    assert imgproxy.emby_cache_path("12598") != imgproxy._cache_path(url)
    # 二次调用命中磁盘缓存：不再发请求
    assert imgproxy.emby_image(EMBY, KEY, "12598") == JPEG
    assert len(http.calls) == 4
    assert imgproxy.cached_emby("12598") is True
    assert imgproxy.cached_emby("12598", "Thumb") is True
    assert imgproxy.cached_emby("nope") is False


def test_emby_image_failure_paths(imgproxy, cache_root, monkeypatch):
    # 1. 非图片响应（Emby 的 404 HTML）→ None，且不落缓存
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(b"<html>not found</html>"))
    assert imgproxy.emby_image(EMBY, KEY, "404") is None
    assert imgproxy.cached_emby("404") is False
    # 2. 网络异常 → None（不抛）
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(OSError("connection refused")))
    assert imgproxy.emby_image(EMBY, KEY, "12598") is None
    # 3. 空响应 → None
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(b""))
    assert imgproxy.emby_image(EMBY, KEY, "12598") is None
    # 4. 缺参不发请求
    http = _FakeHTTP()
    monkeypatch.setattr(imgproxy, "_open", http)
    assert imgproxy.emby_image("", KEY, "12598") is None
    assert imgproxy.emby_image(EMBY, "", "12598") is None
    assert imgproxy.emby_image(EMBY, KEY, "") is None
    assert http.calls == []


def test_emby_image_quotes_weird_ids(imgproxy, cache_root, monkeypatch):
    """item_id 里的怪字符要被百分号编码，别让它改变路径结构。"""
    http = _FakeHTTP(JPEG)
    monkeypatch.setattr(imgproxy, "_open", http)
    imgproxy.emby_image(EMBY, KEY, "12/../34?x=1")
    assert http.urls[0].startswith("%s/emby/Items/12%%2F..%%2F34%%3Fx%%3D1/Images/Primary" % EMBY)


# ---------------------------------------------------------------------------
# 七、缓存写入（0.8.1）：原子替换，绝不留半截图
# ---------------------------------------------------------------------------

def test_store_is_atomic_and_leaves_no_tmp_file(imgproxy, cache_root):
    """写缓存 → 目标文件完整、目录里不留 `.tmp`。"""
    path = str(cache_root / "images" / "a.jpg")
    payload = b"\xff\xd8\xff\xe0" + b"x" * 4096
    imgproxy._store(path, payload)
    assert Path(path).read_bytes() == payload
    leftovers = [p.name for p in Path(path).parent.iterdir() if p.name.endswith(".tmp")]
    assert leftovers == []


def test_store_keeps_old_file_when_write_fails(imgproxy, cache_root, monkeypatch):
    """写失败（磁盘满 / 权限）时目标文件仍是**旧的那份完整图**，不会被截断成空文件。"""
    path = str(cache_root / "images" / "b.jpg")
    old = b"\xff\xd8\xff\xe0" + b"old" * 100
    imgproxy._store(path, old)

    def boom(*args, **kwargs):
        raise OSError("no space left")

    monkeypatch.setattr(imgproxy.os, "fsync", boom)
    imgproxy._store(path, b"\xff\xd8\xff\xe0" + b"new" * 100)
    assert Path(path).read_bytes() == old
    assert [p.name for p in Path(path).parent.iterdir() if p.name.endswith(".tmp")] == []


def test_concurrent_writers_never_leave_a_truncated_file(imgproxy, cache_root):
    """8 个线程抢写同一个缓存路径 → 最终文件必定是**某一次完整写入**，不是交错截断。"""
    path = str(cache_root / "images" / "c.jpg")
    payloads = [b"\xff\xd8\xff\xe0" + bytes([i]) * 20000 for i in range(8)]
    threads = [threading.Thread(target=imgproxy._store, args=(path, data)) for data in payloads]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(20)
    got = Path(path).read_bytes()
    assert got in payloads
    assert [p.name for p in Path(path).parent.iterdir() if p.name.endswith(".tmp")] == []

# ---------------------------------------------------------------------------
# 九、0.9.4 B1：匿名 `/img` 的入参边界（id / type / 路径前缀 / 限读 / 跳转）
# ---------------------------------------------------------------------------


def test_image_id_whitelist(imgproxy):
    """`?emby=` 只收合法 id 形状：别的字符（`/`、`.`、空白、超长）一律拒绝。"""
    for good in ("12598", "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6", "fake-person-id-0001"):
        assert imgproxy.image_id_ok(good) is True
    for bad in ("", "   ", "12/34", "12..34", "../../etc/passwd", "x" * 65, "1 2", "id;drop"):
        assert imgproxy.image_id_ok(bad) is False


def test_image_type_whitelist(imgproxy):
    """`type` 只认 Emby 的四种写法（它会拼进回源 URL 与缓存键）。"""
    for good in ("Primary", "Thumb", "Backdrop", "Backdrop/0", "Backdrop/12"):
        assert imgproxy.normalize_image_type(good) == good
    for bad in ("", None, "../../x", "Primary/../../x", "Whatever", "Backdrop/x", "Backdrops"):
        # 空值按默认 Primary；非法值回空串（调用方 404）
        expected = "Primary" if bad in ("", None) else ""
        assert imgproxy.normalize_image_type(bad) == expected


def test_github_and_jsdelivr_are_path_scoped(imgproxy):
    """公共 CDN 只放行 gfriends 仓库的头像路径（别拿插件当 GitHub 图床）。"""
    # gfriends 仓库下：放行
    assert imgproxy.is_allowed("https://raw.githubusercontent.com/gfriends/gfriends/master/Content/1-Diaz/Rio.jpg")
    assert imgproxy.is_allowed("https://cdn.jsdelivr.net/gh/gfriends/gfriends@master/Content/1-Diaz/Rio.jpg")
    # 别的仓库 / 同仓库的非头像路径：拒绝
    assert imgproxy.is_allowed("https://raw.githubusercontent.com/evil/evil/master/x.jpg") is False
    assert imgproxy.is_allowed("https://raw.githubusercontent.com/gfriends/gfriends/master/Filetree.json") is False
    assert imgproxy.is_allowed("https://cdn.jsdelivr.net/gh/evil/evil@main/x.jpg") is False
    # 其余白名单域不受路径限制（图床整站都是图）
    assert imgproxy.is_allowed("https://tp.spfcas.com/anything/goes.jpg")
    assert imgproxy.is_allowed("https://tp.mllsh.com/anything/goes.jpg")


def test_oversized_body_is_dropped(imgproxy, cache_root, monkeypatch):
    """超过 `MAX_IMAGE_BYTES` 的响应直接放弃（不缓存、不返回）。"""
    huge = b"\xff\xd8\xff\xdb" + b"\x00" * 64
    monkeypatch.setattr(imgproxy, "MAX_IMAGE_BYTES", 32)
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(huge))
    assert imgproxy.fetch("https://tp.spfcas.com/big.jpg") is None
    assert imgproxy.cached("https://tp.spfcas.com/big.jpg") is False


def test_redirect_handler_rechecks_allowlist(imgproxy):
    """跟跳转的每一跳都要重新过白名单（老实现只查第一跳）。"""
    handler = imgproxy._SafeRedirectHandler()
    allowed_req = imgproxy.urllib.request.Request("https://tp.spfcas.com/a.jpg")

    class _FP:
        def close(self):
            pass

    # 跳到白名单内：交给父类处理（父类会拼出新的 Request）
    ok = handler.redirect_request(allowed_req, _FP(), 302, "Found", {},
                                  "https://images.projectjav.com/b.jpg")
    assert getattr(ok, "full_url", "") == "https://images.projectjav.com/b.jpg"
    # 跳到白名单外：直接抛错，绝不把 evil 的字节抓回来
    with pytest.raises(imgproxy.urllib.error.HTTPError):
        handler.redirect_request(allowed_req, _FP(), 302, "Found", {}, "https://evil.example/x.jpg")
    # 相对跳转也要拼成绝对地址再判（否则可以绕过）
    with pytest.raises(imgproxy.urllib.error.HTTPError):
        handler.redirect_request(allowed_req, _FP(), 302, "Found", {}, "//evil.example/x.jpg")


def test_mteam_cover_allowed_with_dedicated_referer(imgproxy):
    """馒头种子封面：白名单精确放行，且 Referer 固定发 `https://kp.m-team.cc/`。

    实测空 Referer 返回 403、带该 Referer 返回 200 image/jpeg —— 这两条一起断言，
    只改白名单不发 Referer 等于仍然拿不到图。
    """
    url = "https://img.m-team.cc/images/2026/11/28/abcdef.jpg"
    assert imgproxy.is_allowed(url) is True
    assert imgproxy.referer_for("img.m-team.cc") == "https://kp.m-team.cc/"


@pytest.mark.parametrize("url", [
    "https://thumbs2.imgbox.com/ab/cd/x.jpg",       # 任意第三方图床：映射阶段就该丢弃
    "https://i.example-cdn.com/x.jpg",
    "https://img.m-team.cc.evil.com/x.jpg",         # 精确域不认子域后缀
])
def test_unknown_image_hosts_rejected(imgproxy, url):
    assert imgproxy.is_allowed(url) is False


# ---------------------------------------------------------------------------
# 七、上游瞬断：内部重试与错误分档（1.1.7）
#
# 实测背景（2026-12-10，SNOS-494 的 11 张预览图）：`tp.mllsh.com` 在 TLS 握手阶段高比例瞬断
# —— 走软路由代理 5 次里 4 次抛 `SSL: UNEXPECTED_EOF_WHILE_READING`，容器直连 5 次里 3 次
# `Connection reset by peer`，而单次失败只耗 10~20ms。老实现 0 重试且一律吞成 `None`
# → 端点回 404 → 前端把瞬断当成「这张图不存在」永久锁死。
# ---------------------------------------------------------------------------

#: 实测的两种瞬断异常形态（一个 TLS EOF、一个连接被重置）。
TLS_EOF = OSError("UNEXPECTED_EOF_WHILE_READING")
RESET = ConnectionResetError(104, "Connection reset by peer")


def _waits(imgproxy, monkeypatch):
    """把内部退避换成记账：单测里要验「等了几次、等了多久」，但一秒都不真睡。"""
    recorded = []
    monkeypatch.setattr(imgproxy, "_retry_delay", lambda attempt, rand=None: recorded.append(attempt) or 0)
    return recorded


class _HTTP:
    """按脚本回 `HTTPError` 的小工具（`_FakeHTTP` 只认 Exception 实例，这里要带状态码）。"""

    def __init__(self, status, url):
        self.status = status
        self.url = url
        self.calls = []

    def __call__(self, req, *args, **kwargs):
        self.calls.append(getattr(req, "full_url", self.url))
        raise imgproxy_http_error(self.url, self.status)


def imgproxy_http_error(url, status):
    """构造一个带状态码的 `HTTPError`（`fp` 给 None 就够，本模块不读它）。"""
    import urllib.error

    return urllib.error.HTTPError(url, status, "boom", {}, None)


def test_fetch_retries_transient_tls_eof_and_succeeds(imgproxy, cache_root, monkeypatch):
    """前两次 TLS 瞬断、第三次成功：仍要落盘，`last_fetch_error()` 必须回到空。"""
    waits = _waits(imgproxy, monkeypatch)
    jpeg = b"\xff\xd8\xff\xdb" + b"\x0e" * 32
    http = _FakeHTTP(urllib_error(imgproxy, TLS_EOF), urllib_error(imgproxy, TLS_EOF), jpeg)
    monkeypatch.setattr(imgproxy, "_open", http)

    assert imgproxy.fetch("https://tp.mllsh.com/rhe951l4q/samples/zn/x_l_0.jpg") == jpeg
    assert len(http.calls) == 3              # 1 次首次 + 2 次重试
    assert waits == [0, 1]                   # 两次重试各退避一次（间隔由 _retry_delay 给）
    assert imgproxy.last_fetch_error() == ""
    assert imgproxy.cached("https://tp.mllsh.com/rhe951l4q/samples/zn/x_l_0.jpg") is True


def urllib_error(imgproxy, exc):
    """`urllib` 的网络异常包一层 `URLError`（真实形态就是 `URLError: <urlopen error ...>`）。"""
    return imgproxy.urllib.error.URLError(exc)


def test_fetch_exhausts_retries_and_marks_upstream_error(imgproxy, cache_root, monkeypatch):
    """连续三次连接被重置：返回 `None` 且标 `upstream_error`（端点据此回 502，不再伪装 404）。"""
    waits = _waits(imgproxy, monkeypatch)
    http = _FakeHTTP(urllib_error(imgproxy, RESET), urllib_error(imgproxy, RESET),
                     urllib_error(imgproxy, RESET))
    monkeypatch.setattr(imgproxy, "_open", http)

    assert imgproxy.fetch("https://tp.mllsh.com/rhe951l4q/samples/zn/y_l_1.jpg") is None
    assert len(http.calls) == 1 + imgproxy.UPSTREAM_RETRIES == 3
    assert waits == [0, 1]
    assert imgproxy.last_fetch_error() == "upstream_error"


def test_fetch_does_not_retry_upstream_404(imgproxy, cache_root, monkeypatch):
    """上游真 404：只打一次，标 `not_found`（重试只会白烧图床与我方限流额度）。"""
    waits = _waits(imgproxy, monkeypatch)
    http = _HTTP(404, "https://tp.mllsh.com/rhe951l4q/samples/zn/gone_l_2.jpg")
    monkeypatch.setattr(imgproxy, "_open", http)

    assert imgproxy.fetch("https://tp.mllsh.com/rhe951l4q/samples/zn/gone_l_2.jpg") is None
    assert len(http.calls) == 1
    assert waits == []
    assert imgproxy.last_fetch_error() == "not_found"


@pytest.mark.parametrize("status", [429, 500, 502, 503, 504])
def test_fetch_retries_upstream_transient_statuses(imgproxy, cache_root, monkeypatch, status):
    """上游 429/5xx 算瞬态：退避一次后成功即返回，`last_fetch_error()` 回到空。"""
    _waits(imgproxy, monkeypatch)
    jpeg = b"\xff\xd8\xff\xdb" + b"\x0f" * 16
    url = "https://tp.mllsh.com/rhe951l4q/samples/zn/z_l_%d.jpg" % status
    http = _FakeHTTP(imgproxy_http_error(url, status), jpeg)
    monkeypatch.setattr(imgproxy, "_open", http)

    assert imgproxy.fetch(url) == jpeg
    assert len(http.calls) == 2
    assert imgproxy.last_fetch_error() == ""


def test_fetch_uses_short_upstream_timeout(imgproxy, cache_root, monkeypatch):
    """单次上游超时收到 15s：45s 会让一条死连接把 `/img` 的并发槽钉死三刻钟。"""
    jpeg = b"\xff\xd8\xff\xdb" + b"\x10" * 16
    http = _FakeHTTP(jpeg)
    monkeypatch.setattr(imgproxy, "_open", http)
    imgproxy.fetch("https://tp.spfcas.com/timeout.jpg")
    assert http.calls[0]["timeout"] == imgproxy.UPSTREAM_TIMEOUT == 15


def test_fetch_non_image_body_is_not_retried(imgproxy, cache_root, monkeypatch):
    """拿回来的是 HTML 错误页（不是图）：一次性放弃，标 `not_found`，不重试。"""
    waits = _waits(imgproxy, monkeypatch)
    http = _FakeHTTP(b"<!DOCTYPE html><html>403</html>")
    monkeypatch.setattr(imgproxy, "_open", http)
    assert imgproxy.fetch("https://tp.spfcas.com/html.jpg") is None
    assert len(http.calls) == 1
    assert waits == []
    assert imgproxy.last_fetch_error() == "not_found"


def test_fetch_clears_stale_error_on_success_and_cache_hit(imgproxy, cache_root, monkeypatch):
    """成功与缓存命中都要把上一条失败结论清掉（否则同一线程的下一次 404 会被误报成 502）。"""
    monkeypatch.setattr(imgproxy, "_open", _HTTP(404, "https://tp.spfcas.com/a.jpg"))
    assert imgproxy.fetch("https://tp.spfcas.com/a.jpg") is None
    assert imgproxy.last_fetch_error() == "not_found"

    jpeg = b"\xff\xd8\xff\xdb" + b"\x11" * 16
    monkeypatch.setattr(imgproxy, "_open", _FakeHTTP(jpeg))
    assert imgproxy.fetch("https://tp.spfcas.com/ok.jpg") == jpeg
    assert imgproxy.last_fetch_error() == ""
    # 缓存命中（不再出网）同样算「无错」
    monkeypatch.setattr(imgproxy, "_open", _HTTP(404, "https://tp.spfcas.com/ok.jpg"))
    assert imgproxy.fetch("https://tp.spfcas.com/ok.jpg") == jpeg
    assert imgproxy.last_fetch_error() == ""


def test_fetch_singleflight_dedups_concurrent_same_url(imgproxy, cache_root, monkeypatch):
    """同一未缓存 URL 并发两路：上游只打一次，两路拿到同一份字节（省槽、也少一次 TLS 握手）。"""
    jpeg = b"\xff\xd8\xff\xe0" + b"\x12" * 32
    gate = threading.Event()
    calls = []

    def slow_open(req, *args, **kwargs):
        calls.append(getattr(req, "full_url", ""))
        gate.wait(2)
        return _FakeResp(jpeg)

    monkeypatch.setattr(imgproxy, "_open", slow_open)
    url = "https://tp.mllsh.com/rhe951l4q/covers/qa/dup.jpg"
    out = {}

    def worker(key):
        out[key] = imgproxy.fetch(url)

    first = threading.Thread(target=worker, args=("a",))
    first.start()
    for _ in range(400):                     # 等第一位真的进到回源阶段
        if calls:
            break
        threading.Event().wait(0.005)
    second = threading.Thread(target=worker, args=("b",))
    second.start()
    threading.Event().wait(0.02)             # 让第二位的票一定落在第一位还没写盘的那段
    gate.set()
    first.join(5)
    second.join(5)

    assert out == {"a": jpeg, "b": jpeg}
    assert len(calls) == 1
