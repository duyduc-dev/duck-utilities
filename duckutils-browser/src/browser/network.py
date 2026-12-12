"""Which addresses the browser may reach. A page can make its own requests, so this is checked for each one."""

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit


async def is_public_url(url: str) -> bool:
    """True for an http(s) URL whose host is on the public internet (never loopback, private or link-local)."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return False

    # an address given as numbers needs no lookup
    try:
        return ipaddress.ip_address(parts.hostname).is_global
    except ValueError:
        pass

    # a name that does not resolve cannot be reached by the browser either
    try:
        addresses = await asyncio.to_thread(
            socket.getaddrinfo,
            parts.hostname,
            parts.port or 443,
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror:
        return False

    return bool(addresses) and all(
        ipaddress.ip_address(address[4][0]).is_global for address in addresses
    )
