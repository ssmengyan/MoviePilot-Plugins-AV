"""Connect only to public addresses resolved and checked for subtitle requests."""

import ipaddress
import re
import socket
import ssl
from contextlib import contextmanager
from urllib.parse import urlsplit

from requests.utils import get_auth_from_url, prepend_scheme_if_needed, select_proxy
from urllib3 import PoolManager, ProxyManager, Timeout, make_headers
from urllib3.exceptions import HTTPError

from .subtitlecommon import SubtitleError


def public_addresses(host: str, port: int) -> list[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    addresses = list(dict.fromkeys(ipaddress.ip_address(item[4][0]) for item in
                                   socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)))
    for address in addresses:
        check = getattr(address, "ipv4_mapped", None) or address
        if not check.is_global or check.is_multicast or check.is_reserved or getattr(check, "is_site_local", False):
            return []
    return addresses


def _pool(proxy, tls):
    if not proxy:
        return PoolManager(**tls)
    proxy = prepend_scheme_if_needed(proxy, "http")
    if urlsplit(proxy).scheme.startswith("socks"):
        from urllib3.contrib.socks import SOCKSProxyManager

        return SOCKSProxyManager(proxy, **tls)
    user, password = get_auth_from_url(proxy)
    headers = make_headers(proxy_basic_auth=f"{user}:{password}") if user or password else None
    return ProxyManager(proxy, proxy_headers=headers, **tls)


@contextmanager
def public_get(url: str, headers: dict, proxies=None):
    try:
        parts = urlsplit(url)
        scheme, host = parts.scheme, parts.hostname
        port = 443 if scheme == "https" else 80
        if (scheme not in ("http", "https") or not host or parts.port not in (None, port)
                or parts.username is not None or parts.password is not None
                or re.search(r"[\s\\\x00-\x1f\x7f]", url) or "%" in host):
            raise ValueError
        host = host.encode("idna").decode("ascii")
    except ValueError:
        raise SubtitleError("字幕下载地址无效。") from None

    try:
        addresses = public_addresses(host, port)
    except OSError as exc:
        raise SubtitleError("无法解析字幕下载地址。") from exc
    if not addresses:
        raise SubtitleError("字幕下载地址必须指向公网。")

    tls = {"server_hostname": host, "assert_hostname": host,
           "ssl_context": ssl.create_default_context()} if scheme == "https" else {}
    host_header = f"[{host}]" if ":" in host else host
    headers = {**headers, "Host": host_header, "Accept-Encoding": "identity"}
    target = parts.path or "/"
    if parts.query:
        target += "?" + parts.query

    with _pool(select_proxy(url, proxies or {}), tls) as pool:
        for address in addresses[:4]:
            authority = f"[{address}]" if address.version == 6 else str(address)
            # Keep the original HTTP Host and TLS identity, but connect to the checked IP.
            try:
                response = pool.request("GET", f"{scheme}://{authority}{target}", headers=headers,
                                        timeout=Timeout(connect=5, read=15), retries=False,
                                        redirect=False, preload_content=False)
            except (HTTPError, OSError):
                continue
            try:
                yield response
                return
            finally:
                response.close()
    raise SubtitleError("无法下载 MoviePilot 站点字幕，请重新搜索。")
