"""A per-render HTTP proxy that checks and pins the destination of every connection."""

import asyncio
import ipaddress
import logging
import socket
from contextlib import asynccontextmanager, suppress
from typing import AsyncIterator
from urllib.parse import urlsplit

from src.browser.request_guard import UrlCheck

logger = logging.getLogger(__name__)
_MAX_HEADER_BYTES = 65536


@asynccontextmanager
async def filter_proxy(
    url_check: UrlCheck,
    allow_private_networks: bool,
) -> AsyncIterator[str]:
    connections: set[asyncio.Task] = set()

    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        task = asyncio.current_task()
        if task:
            connections.add(task)
        upstream = None
        try:
            header = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10)
            if len(header) > _MAX_HEADER_BYTES:
                raise ValueError("proxy request headers are too large")
            request_line, *headers = header[:-4].split(b"\r\n")
            method, target, version = request_line.decode("ascii").split(" ", 2)
            if version not in ("HTTP/1.0", "HTTP/1.1"):
                raise ValueError("unsupported proxy protocol")

            if method == "CONNECT":
                parts = urlsplit("https://" + target)
            else:
                parts = urlsplit(target)
                if parts.scheme != "http":
                    raise ValueError("unsupported proxy URL")
            if not parts.hostname or parts.username is not None or parts.password is not None:
                raise ValueError("invalid proxy destination")
            port = parts.port or (443 if method == "CONNECT" else 80)
            if not 1 <= port <= 65535:
                raise ValueError("invalid proxy port")

            destination = parts.geturl()
            if not await url_check(destination):
                writer.write(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                await writer.drain()
                return

            addresses = await asyncio.get_running_loop().getaddrinfo(
                parts.hostname,
                port,
                type=socket.SOCK_STREAM,
            )
            if not addresses or (
                not allow_private_networks
                and any(not ipaddress.ip_address(address[4][0]).is_global for address in addresses)
            ):
                writer.write(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                await writer.drain()
                return

            # Connect to the checked numeric address, not the hostname, to prevent DNS rebinding.
            address = addresses[0][4][0]
            upstream_reader, upstream = await asyncio.open_connection(address, port)
            if method == "CONNECT":
                writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                await writer.drain()
            else:
                path = parts.path or "/"
                if parts.query:
                    path += "?" + parts.query
                forwarded_headers = [
                    line for line in headers
                    if not line.lower().startswith((b"proxy-connection:", b"connection:"))
                ]
                upstream.write(
                    f"{method} {path} {version}\r\n".encode("ascii")
                    + b"\r\n".join(forwarded_headers)
                    + b"\r\nConnection: close\r\n\r\n"
                )
                await upstream.drain()

            async def copy(source: asyncio.StreamReader, target_writer: asyncio.StreamWriter) -> None:
                while data := await source.read(65536):
                    target_writer.write(data)
                    await target_writer.drain()

            tasks = [
                asyncio.create_task(copy(reader, upstream)),
                asyncio.create_task(copy(upstream_reader, writer)),
            ]
            try:
                done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for completed in done:
                    completed.result()
                for pending_task in pending:
                    pending_task.cancel()
                await asyncio.gather(*pending, return_exceptions=True)
            finally:
                for copy_task in tasks:
                    copy_task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
        except (ValueError, UnicodeError, asyncio.IncompleteReadError, asyncio.LimitOverrunError) as exc:
            logger.info("proxy_rejected_request: %s", exc)
        except (OSError, asyncio.TimeoutError) as exc:
            logger.info("proxy_connection_failed: %s", exc)
        finally:
            if upstream:
                upstream.close()
                with suppress(OSError):
                    await upstream.wait_closed()
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()
            if task:
                connections.discard(task)

    server = await asyncio.start_server(handle, "127.0.0.1", 0, limit=_MAX_HEADER_BYTES)
    try:
        port = server.sockets[0].getsockname()[1]
        yield f"http://127.0.0.1:{port}"
    finally:
        server.close()
        # idle keep-alive connections would keep wait_closed() waiting, so they are cut first
        for task in tuple(connections):
            task.cancel()
        await asyncio.gather(*connections, return_exceptions=True)
        await server.wait_closed()
