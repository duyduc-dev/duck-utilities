"""The renderer against a real headless Chromium and small local servers."""

import asyncio
import threading
from contextlib import asynccontextmanager, contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import pytest
from fastapi.testclient import TestClient

from src.config import Settings
from src.main import create_app
from src.network import is_public_url
from src.renderer import RenderError, Renderer

LONG_TEXT = "The quick brown fox jumps over the lazy dog. " * 12


@contextmanager
def serve(routes: dict):
    """A server on a free local port; `routes` maps a path to (status, headers, body)."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            status, headers, body = routes.get(self.path, (404, {}, b"not found"))
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield server.server_address[1]
    finally:
        server.shutdown()


def html(body: str) -> tuple:
    return 200, {"Content-Type": "text/html; charset=utf-8"}, body.encode()


@asynccontextmanager
async def renderer_for(url_check=None):
    renderer = Renderer(
        Settings(allow_private_networks=True, settle_seconds=1, navigation_timeout_seconds=10),
        url_check,
    )
    await renderer.start()
    try:
        yield renderer
    finally:
        await renderer.stop()


def render(url: str, url_check=None):
    async def run():
        async with renderer_for(url_check) as renderer:
            return await renderer.render(url, 12000)

    return asyncio.run(run())


def test_text_built_by_javascript_is_read_like_a_person_would_see_it():
    page = html(
        "<html><head><title>Reader</title></head><body></body><script>"
        f"setTimeout(() => {{ document.body.innerHTML = '<h1>Chapter one</h1><p>{LONG_TEXT}</p>'; }}, 300);"
        "</script></html>"
    )
    with serve({"/": page}) as port:
        result = render(f"http://127.0.0.1:{port}/")

    assert result.title == "Reader"
    assert "quick brown fox" in result.text


def test_a_page_that_is_an_app_not_an_article_gives_what_is_on_the_screen():
    page = html("<html><body><div id=a>Balance</div><div id=b>1,234.50</div></body></html>")
    with serve({"/": page}) as port:
        result = render(f"http://127.0.0.1:{port}/")

    assert "Balance" in result.text
    assert "1,234.50" in result.text


def test_a_page_cannot_reach_an_address_the_check_refuses():
    # the page itself asks for another local server: its answer must never get into the page
    with serve({"/secret": (200, {"Content-Type": "text/plain", "Access-Control-Allow-Origin": "*"}, b"TOP-SECRET")}) as secret:
        script = (
            f"fetch('http://127.0.0.1:{secret}/secret').then(r => r.text())"
            ".then(t => { document.getElementById('out').textContent = 'leaked:' + t; })"
            ".catch(() => { document.getElementById('out').textContent = 'blocked'; });"
        )
        page = html(f"<html><body><p id=out>waiting</p><p>{LONG_TEXT}</p><script>{script}</script></body></html>")
        with serve({"/": page}) as port:

            async def only_the_page(url: str) -> bool:
                return urlsplit(url).port == port

            result = render(f"http://127.0.0.1:{port}/", only_the_page)

    assert "blocked" in result.text
    assert "TOP-SECRET" not in result.text


def test_a_redirect_to_an_address_the_check_refuses_is_stopped():
    with serve({"/secret": html("<html><body>TOP-SECRET " + LONG_TEXT + "</body></html>")}) as secret:
        with serve({"/": (302, {"Location": f"http://127.0.0.1:{secret}/secret"}, b"")}) as port:

            async def only_the_first(url: str) -> bool:
                return urlsplit(url).port == port

            with pytest.raises(RenderError):
                render(f"http://127.0.0.1:{port}/", only_the_first)


def test_a_redirect_to_a_page_that_is_allowed_is_followed_and_the_new_address_is_given():
    with serve({"/new": html("<html><head><title>New</title></head><body>" + LONG_TEXT + "</body></html>")}) as target:
        with serve({"/": (301, {"Location": f"http://127.0.0.1:{target}/new"}, b"")}) as port:
            result = render(f"http://127.0.0.1:{port}/")

    assert result.url == f"http://127.0.0.1:{target}/new"
    assert result.title == "New"
    assert "quick brown fox" in result.text


def test_errors_say_why():
    with serve(
        {
            "/pdf": (200, {"Content-Type": "application/pdf"}, b"%PDF-1.4"),
            "/empty": html("<html><body></body></html>"),
        }
    ) as port:
        with pytest.raises(RenderError, match="HTTP 404"):
            render(f"http://127.0.0.1:{port}/missing")
        with pytest.raises(RenderError, match="no readable text"):
            render(f"http://127.0.0.1:{port}/empty")
        with pytest.raises(RenderError):
            render(f"http://127.0.0.1:{port}/pdf")


def test_text_is_cut_at_the_limit():
    page = html(f"<html><body><p>{'word ' * 3000}</p></body></html>")
    with serve({"/": page}) as port:

        async def run():
            async with renderer_for() as renderer:
                return await renderer.render(f"http://127.0.0.1:{port}/", 1000)

        result = asyncio.run(run())

    assert len(result.text) == 1000
    assert result.truncated


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://localhost:8080/",
        "http://10.0.0.5/",
        "http://192.168.1.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "file:///etc/passwd",
        "ftp://example.com/",
        "http://this-name-does-not-exist.invalid/",
    ],
)
def test_addresses_that_are_not_the_public_internet_are_refused(url):
    assert asyncio.run(is_public_url(url)) is False


def test_a_public_address_is_allowed():
    assert asyncio.run(is_public_url("https://8.8.8.8/")) is True


def test_the_default_settings_refuse_a_local_address_before_the_browser_opens_it():
    async def run():
        renderer = Renderer(Settings())
        await renderer.start()
        try:
            await renderer.render("http://127.0.0.1:1/", 12000)
        finally:
            await renderer.stop()

    with pytest.raises(RenderError, match="public internet"):
        asyncio.run(run())


def test_the_api_needs_the_key_and_answers_with_the_text():
    page = html(f"<html><head><title>Hi</title></head><body><p>{LONG_TEXT}</p></body></html>")
    settings = Settings(browser_api_key="secret", allow_private_networks=True, settle_seconds=1)
    with serve({"/": page}) as port, TestClient(create_app(settings)) as client:
        body = {"url": f"http://127.0.0.1:{port}/"}

        assert client.get("/health").status_code == 200
        assert client.post("/api/v1/render", json=body).status_code == 401
        assert client.post("/api/v1/render", json=body, headers={"X-API-Key": "wrong"}).status_code == 401

        ok = client.post("/api/v1/render", json=body, headers={"X-API-Key": "secret"})
        assert ok.status_code == 200
        assert ok.json()["title"] == "Hi"
        assert "quick brown fox" in ok.json()["text"]

        missing = client.post(
            "/api/v1/render",
            json={"url": f"http://127.0.0.1:{port}/nope"},
            headers={"X-API-Key": "secret"},
        )
        assert missing.status_code == 422
        assert "404" in missing.json()["error"]
