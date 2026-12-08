"""Outbound request policy for catalog-supplied URLs.

The collector calls health, metrics, OpenAPI and runbook URLs that teams write
into their own files. Those requests leave from the server, so a URL is only
fetched when the operator allowed its destination in platform.yaml
(spec.network.allow). Allow rules are host names (optionally with a port) or
CIDR ranges. Link-local, cloud metadata, multicast and unspecified addresses
are refused even when a broader CIDR would include them. Loopback is refused
unless a rule names it explicitly.

Every resolved address of a host must pass, which defeats names that point at
both a permitted and a forbidden address. A host that changes its DNS answer
between this check and the connection (DNS rebinding) is a remaining risk; it
is documented in docs/SECURITY.md.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urlsplit

BLOCKED = [
    ipaddress.ip_network(n)
    for n in (
        "0.0.0.0/8",
        "169.254.0.0/16",  # link-local, includes 169.254.169.254 cloud metadata
        "100.100.100.200/32",  # Alibaba Cloud metadata
        "224.0.0.0/4",
        "240.0.0.0/4",
        "255.255.255.255/32",
        "::/128",
        "fe80::/10",
        "fd00:ec2::254/128",  # AWS IPv6 metadata
        "ff00::/8",
    )
]
LOOPBACK = [ipaddress.ip_network("127.0.0.0/8"), ipaddress.ip_network("::1/128")]


@dataclass(frozen=True)
class Rule:
    host: str | None
    network: ipaddress.IPv4Network | ipaddress.IPv6Network | None
    port: int | None

    def port_ok(self, port: int):
        return self.port is None or self.port == port


def parse_rule(entry) -> Rule:
    if not isinstance(entry, str) or not entry.strip():
        raise ValueError("must be a host name, host:port or CIDR such as 10.20.0.0/16")
    text = entry.strip().lower()
    port = None
    if text.startswith("["):
        host, _, rest = text[1:].partition("]")
        if rest.startswith(":"):
            port = _port(rest[1:])
        text = host
    elif text.count(":") == 1:
        text, raw = text.split(":")
        port = _port(raw)
    try:
        network = ipaddress.ip_network(text, strict=False)
    except ValueError:
        network = None
    if network is not None:
        if any(network.overlaps(b) and network.subnet_of(b) for b in BLOCKED if b.version == network.version):
            raise ValueError("link-local, metadata and multicast ranges cannot be allowed")
        if network.prefixlen == 0:
            raise ValueError("allowing every address defeats the policy; list your networks")
        return Rule(None, network, port)
    if not all(
        part and len(part) < 64 and part.replace("-", "").replace("_", "").isalnum() for part in text.split(".")
    ):
        raise ValueError("is neither a valid host name nor a CIDR range")
    return Rule(text, None, port)


def _port(raw):
    if not raw.isdigit() or not 0 < int(raw) < 65536:
        raise ValueError("port must be a number from 1 to 65535")
    return int(raw)


def _target(url):
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("only http and https URLs are fetched")
    if parts.username or parts.password:
        raise ValueError("URLs with embedded credentials are refused")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    return parts.hostname.lower(), port


def _address_ok(ip, rules, named):
    if any(ip in b for b in BLOCKED if b.version == ip.version):
        return "resolves to a link-local, metadata or multicast address"
    if any(ip in b for b in LOOPBACK if b.version == ip.version) and not named:
        if not any(r.network is not None and ip in r.network for r in rules):
            return "resolves to loopback, which is only reachable when a rule names it"
    return None


def static_check(url: str, allow: list[str]) -> str | None:
    """Config-time check without DNS: is the destination plausibly allowed?"""
    try:
        host, port = _target(url)
    except ValueError as exc:
        return str(exc)
    rules = [parse_rule(e) for e in allow]
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip is not None:
        problem = _address_ok(ip, rules, named=False)
        if problem:
            return f"{host} {problem}"
        if any(r.network is not None and ip in r.network and r.port_ok(port) for r in rules):
            return None
        return f"{host}:{port} is not in the allowed networks"
    if any(r.host == host and r.port_ok(port) for r in rules):
        return None
    if any(r.network is not None for r in rules):
        return None  # decided after DNS resolution
    return f"{host}:{port} is not in the allowed hosts"


class Guard:
    def __init__(self, allow: list[str]):
        self.rules = [parse_rule(e) for e in allow]

    async def check(self, url: str) -> str | None:
        """Return None when the URL may be fetched, otherwise the reason."""
        try:
            host, port = _target(url)
        except ValueError as exc:
            return str(exc)
        named = any(r.host == host and r.port_ok(port) for r in self.rules)
        try:
            literal = ipaddress.ip_address(host)
            addresses = [literal]
        except ValueError:
            try:
                infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
            except socket.gaierror:
                return f"{host} does not resolve"
            addresses = sorted({ipaddress.ip_address(i[4][0].split("%")[0]) for i in infos}, key=str)
        if not addresses:
            return f"{host} does not resolve"
        for ip in addresses:
            problem = _address_ok(ip, self.rules, named)
            if problem:
                return f"{host} {problem}"
            if not named and not any(
                r.network is not None and ip in r.network and r.port_ok(port) for r in self.rules
            ):
                return f"{host}:{port} ({ip}) is not in spec.network.allow"
        return None
