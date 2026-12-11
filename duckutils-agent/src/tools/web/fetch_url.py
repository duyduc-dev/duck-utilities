"""The tool a model calls to read a web page."""

import asyncio
import ipaddress
import socket
from urllib.parse import urljoin, urlsplit

import httpx
import trafilatura
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.tools.registry import register

_MAX_DOWNLOAD_BYTES = 2_000_000
_MAX_REDIRECTS = 5
_TIMEOUT_SECONDS = 20
_USER_AGENT = "Mozilla/5.0 (compatible; DuckUtilsBot/1.0)"
_TEXT_TYPES = ("text/plain", "text/markdown", "application/json", "application/xml", "text/xml")


class FetchUrlInput(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
        description="Full http(s) URL of the page to read",
    )
    max_characters: int = Field(
        default=12000,
        ge=1000,
        le=40000,
        description="Longest text to return; the rest is cut",
    )


class FetchUrlTool(BaseTool):
    name: str = "fetch_url"
    description: str = (
        "Download a web page and return its main text, without menus and ads. Use it on URLs "
        "from web_search, or a URL the user gave. It cannot read PDFs or pages that need a login."
    )
    args_schema: type[BaseModel] = FetchUrlInput

    async def _arun(self, url: str, max_characters: int = 12000) -> str:
        # the model chooses the URL: never let it reach the servers of our own network
        current_url = url
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=_TIMEOUT_SECONDS,
            headers={"User-Agent": _USER_AGENT},
        ) as client:
            for _ in range(_MAX_REDIRECTS + 1):
                parts = urlsplit(current_url)
                if parts.scheme not in ("http", "https") or not parts.hostname:
                    return "Error: only http and https URLs are allowed."

                # a host this server cannot resolve is not on our network; behind a proxy, the
                # proxy resolves it
                try:
                    addresses = await asyncio.to_thread(
                        socket.getaddrinfo,
                        parts.hostname,
                        parts.port or 443,
                        type=socket.SOCK_STREAM,
                    )
                except socket.gaierror:
                    addresses = []

                is_public = all(
                    ipaddress.ip_address(address[4][0]).is_global for address in addresses
                )
                if not is_public:
                    return "Error: this address is not on the public internet."

                try:
                    async with client.stream("GET", current_url) as response:
                        if response.is_redirect and response.headers.get("location"):
                            current_url = urljoin(current_url, response.headers["location"])
                            continue

                        if response.is_error:
                            return f"Error: the site answered HTTP {response.status_code}."

                        content_type = (
                            response.headers.get("content-type", "").split(";")[0].strip().lower()
                        )
                        is_html = content_type in ("text/html", "application/xhtml+xml", "")
                        if not is_html and content_type not in _TEXT_TYPES:
                            return f"Error: cannot read content of type '{content_type}'."

                        body = b""
                        async for chunk in response.aiter_bytes():
                            body += chunk
                            if len(body) >= _MAX_DOWNLOAD_BYTES:
                                break

                        encoding = response.encoding or "utf-8"
                except httpx.HTTPError as exc:
                    return f"Error: {str(exc) or type(exc).__name__}."

                if is_html:
                    # extraction is CPU work on a large string
                    text = await asyncio.to_thread(
                        trafilatura.extract,
                        body,
                        include_links=False,
                        include_comments=False,
                        favor_recall=True,
                    )
                else:
                    text = body.decode(encoding, errors="replace")

                if not text:
                    return "Error: no readable text on this page (it may need JavaScript)."

                if len(text) > max_characters:
                    return f"{text[:max_characters]}\n\n[Cut: the page has more text.]"

                return text

        return "Error: too many redirects."

    def _run(self, *args, **kwargs) -> str:
        raise NotImplementedError("use ainvoke")


register(FetchUrlTool())
