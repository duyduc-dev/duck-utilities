"""The renderer against a real headless Chromium and small local servers."""

import asyncio
import threading
from contextlib import asynccontextmanager, contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

from src.browser.filter_proxy import filter_proxy
from src.browser.network import is_public_url
from src.browser.pool import BrowserPool
from src.browser.request_guard import RequestGuard
from src.core.config import Settings
from src.core.errors import RenderError
from src.main import create_app
from src.services.pdf_service import PdfService
from src.services.render_service import RenderService
from src.services.screenshot_service import ScreenshotService

LONG_TEXT = "The quick brown fox jumps over the lazy dog. " * 12


@pytest.mark.parametrize("headless", [True, False])
def test_browser_launch_uses_the_configured_headless_mode(headless):
    async def run():
        pool = BrowserPool(Settings(browser_headless=headless))
        page = SimpleNamespace(evaluate=AsyncMock(return_value="Mozilla/5.0 HeadlessChrome/1.0"), close=AsyncMock())
        launch = AsyncMock(return_value=SimpleNamespace(new_page=AsyncMock(return_value=page)))
        pool.playwright = SimpleNamespace(chromium=SimpleNamespace(launch=launch))

        await pool._launch()

        assert launch.await_args.kwargs["headless"] is headless
        assert pool.default_user_agent == "Mozilla/5.0 Chrome/1.0"

    asyncio.run(run())


def test_pages_are_opened_with_a_user_agent_that_does_not_say_headless():
    async def run():
        settings = Settings()
        pool = BrowserPool(settings)
        await pool.start()
        try:
            async with pool.context() as context:
                page = await context.new_page()
                return await page.evaluate("navigator.userAgent")
        finally:
            await pool.stop()

    user_agent = asyncio.run(run())

    assert "Headless" not in user_agent
    assert "Chrome/" in user_agent


def test_allowed_requests_continue_in_chromium():
    async def run():
        async def allowed(url: str) -> bool:
            return True

        route = SimpleNamespace(
            request=SimpleNamespace(url="https://example.com/", resource_type="document"),
            continue_=AsyncMock(),
            abort=AsyncMock(),
            fetch=AsyncMock(),
        )
        await RequestGuard(Settings(), allowed).handle(route)
        route.continue_.assert_awaited_once()
        route.fetch.assert_not_awaited()

    asyncio.run(run())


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
    settings = Settings(allow_private_networks=True, settle_seconds=1, navigation_timeout_seconds=10)
    pool = BrowserPool(settings)
    await pool.start()
    try:
        yield RenderService(settings, pool, url_check)
    finally:
        await pool.stop()


@asynccontextmanager
async def pdf_service_for():
    settings = Settings(navigation_timeout_seconds=10)
    pool = BrowserPool(settings)
    await pool.start()
    try:
        yield PdfService(settings, pool)
    finally:
        await pool.stop()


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
    class RecordingRoutes(dict):
        def __init__(self):
            super().__init__({"/secret": html("<html><body>TOP-SECRET " + LONG_TEXT + "</body></html>")})
            self.requested = []

        def get(self, path, default=None):
            self.requested.append(path)
            return super().get(path, default)

    routes = RecordingRoutes()
    with serve(routes) as secret:
        with serve({"/": (302, {"Location": f"http://127.0.0.1:{secret}/secret"}, b"")}) as port:

            async def only_the_first(url: str) -> bool:
                return urlsplit(url).port == port

            with pytest.raises(RenderError):
                render(f"http://127.0.0.1:{port}/", only_the_first)

    assert routes.requested == []


def test_a_subrequest_redirect_cannot_reach_a_refused_address():
    class RecordingRoutes(dict):
        def __init__(self):
            super().__init__({"/secret": html("secret")})
            self.requested = []

        def get(self, path, default=None):
            self.requested.append(path)
            return super().get(path, default)

    routes = RecordingRoutes()
    with serve(routes) as secret:
        page = html(
            "<html><body><p id='out'>waiting</p><script>"
            "fetch('/redirect').then(r => r.text()).then(t => {"
            "document.getElementById('out').textContent = t;"
            "}).catch(() => {document.getElementById('out').textContent = 'blocked';});"
            "</script></body></html>"
        )
        with serve({
            "/": page,
            "/redirect": (302, {"Location": f"http://localhost:{secret}/secret"}, b""),
        }) as port:
            async def only_the_page(url: str) -> bool:
                return urlsplit(url).port == port

            result = render(f"http://127.0.0.1:{port}/", only_the_page)

    assert "secret" not in result.text
    assert routes.requested == []


def test_proxy_denies_private_dns_results_even_if_the_url_check_allows_them():
    class RecordingRoutes(dict):
        def __init__(self):
            super().__init__({"/secret": html("<html><body>TOP-SECRET</body></html>")})
            self.requested = []

        def get(self, path, default=None):
            self.requested.append(path)
            return super().get(path, default)

    async def allowed(url: str) -> bool:
        return True

    routes = RecordingRoutes()
    with serve(routes) as port:
        async def run():
            async with filter_proxy(allowed, allow_private_networks=False) as proxy:
                async with httpx.AsyncClient(proxy=proxy, trust_env=False) as client:
                    response = await client.get(f"http://localhost:{port}/secret")
                    with pytest.raises(httpx.ProxyError):
                        await client.get(f"https://localhost:{port}/secret")
                    return response

        response = asyncio.run(run())

    assert response.status_code == 403
    assert routes.requested == []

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
        settings = Settings()
        pool = BrowserPool(settings)
        await pool.start()
        try:
            await RenderService(settings, pool).render("http://127.0.0.1:1/", 12000)
        finally:
            await pool.stop()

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


def test_a_document_is_printed_to_a_pdf_with_text_that_can_be_selected():
    async def run():
        async with pdf_service_for() as service:
            return await service.to_pdf("<h1>Xin chào Việt Nam</h1><p>Tiếng Việt có dấu</p>")

    pdf = asyncio.run(run())

    assert pdf.startswith(b"%PDF")
    # real text, not a picture: a PDF reader can find it
    pypdf = pytest.importorskip("pypdf")
    import io

    text = "".join(page.extract_text() for page in pypdf.PdfReader(io.BytesIO(pdf)).pages)
    assert "Việt Nam" in text


def test_a_regular_document_keeps_its_headings_lists_and_table():
    document = (
        "<h1>Project notes</h1><p>Keep this overview.</p>"
        "<h2>Tasks</h2><ol><li>First task</li><li>Second task</li></ol>"
        "<table><thead><tr><th>Owner</th><th>Status</th></tr></thead>"
        "<tbody><tr><td>Alex</td><td>Ready</td></tr></tbody></table>"
    )

    async def run():
        async with pdf_service_for() as service:
            return await service.to_pdf(document)

    pypdf = pytest.importorskip("pypdf")
    import io

    pdf = pypdf.PdfReader(io.BytesIO(asyncio.run(run())))
    text = "\n".join(page.extract_text() for page in pdf.pages)
    assert all(value in text for value in ("Project notes", "First task", "Second task", "Owner", "Ready"))


def test_a_document_cannot_fetch_anything_or_run_scripts():
    class Recording(dict):
        requested: list = []

        def get(self, path, default=None):
            self.requested.append(path)
            return super().get(path, default)

    routes = Recording({"/secret": (200, {"Content-Type": "text/plain"}, b"secret")})

    with serve(routes) as port:
        document = (
            f'<img src="http://127.0.0.1:{port}/secret"><p id="p">plain</p>'
            '<script>document.getElementById("p").textContent = "scripted"</script>'
        )

        async def run():
            async with pdf_service_for() as service:
                return await service.to_pdf(document)

        pdf = asyncio.run(run())

    pypdf = pytest.importorskip("pypdf")
    import io

    text = "".join(page.extract_text() for page in pypdf.PdfReader(io.BytesIO(pdf)).pages)
    assert "plain" in text and "scripted" not in text
    assert routes.requested == []


def worksheet_html() -> str:
    dots = "." * 90
    pages = []
    for page_number in range(5):
        questions = "".join(
            f'<li class="pdf-worksheet-question"><h2 class="pdf-worksheet-question-title">'
            f"{number}. Question {number}: what does part {number} of ExcelFormer do?</h2>"
            '<div class="pdf-worksheet-lines">'
            + f'<p class="answer-line">{dots}</p>' * 10
            + "</div></li>"
            for number in range(page_number * 2 + 1, page_number * 2 + 3)
        )
        pages.append(
            '<main class="pdf-worksheet-page">'
            '<header class="pdf-worksheet-header"><h1>ExcelFormer study questions</h1>'
            '<div class="pdf-worksheet-subtitle">Write your answers in the spaces provided.</div></header>'
            f'<ol class="pdf-worksheet-questions">{questions}</ol>'
            f'<footer class="pdf-worksheet-footer">Page {page_number + 1} of 5</footer></main>'
        )
    return f"<html><head><title>Worksheet</title></head><body>{''.join(pages)}</body></html>"


def test_a_worksheet_is_printed_in_five_a4_pages_with_every_question_and_answer_line():
    async def run():
        async with pdf_service_for() as service:
            return await service.to_pdf(worksheet_html())

    pypdf = pytest.importorskip("pypdf")
    import io
    import re

    reader = pypdf.PdfReader(io.BytesIO(asyncio.run(run())))

    # A4 is 210 x 297 mm = 595 x 842 points
    assert all(abs(float(page.mediabox.width) - 595) < 2 and abs(float(page.mediabox.height) - 842) < 2 for page in reader.pages)
    assert len(reader.pages) == 5

    for page_number, page in enumerate(reader.pages, start=1):
        text = page.extract_text()
        assert len(re.findall(r"Question \d+:", text)) == 2
        assert len(re.findall(r"\.{20,}", text)) == 20
        assert f"Page {page_number} of 5" in text


@asynccontextmanager
async def screenshots_for(url_check=None):
    settings = Settings(allow_private_networks=True, settle_seconds=1, navigation_timeout_seconds=10)
    pool = BrowserPool(settings)
    await pool.start()
    try:
        yield ScreenshotService(settings, pool, url_check)
    finally:
        await pool.stop()


def png_size(content: bytes) -> tuple[int, int]:
    assert content.startswith(b"\x89PNG\r\n\x1a\n")
    return int.from_bytes(content[16:20], "big"), int.from_bytes(content[20:24], "big")


def test_a_screenshot_shows_the_first_screen_and_the_whole_page_up_to_a_limit():
    tall = html("<html><body style='margin:0'><div style='height:20000px;background:#09f'>tall</div></body></html>")
    with serve({"/": tall}) as port:

        async def run():
            async with screenshots_for() as service:
                first = await service.capture(f"http://127.0.0.1:{port}/", full_page=False)
                whole = await service.capture(f"http://127.0.0.1:{port}/", full_page=True)
                middle = await service.capture(f"http://127.0.0.1:{port}/", full_page=False, offset=19500)
                with pytest.raises(RenderError, match="nothing below"):
                    await service.capture(f"http://127.0.0.1:{port}/", full_page=False, offset=20000)
                return first, whole, middle

        first, whole, middle = asyncio.run(run())

    assert png_size(first.content) == (1280, 900)
    assert first.page_height == 20000
    # a page of 20000 px is cut at the limit, so the picture stays small
    assert png_size(whole.content) == (1280, 6000)
    # a slice near the end is only as tall as what is left
    assert png_size(middle.content) == (1280, 500)


def test_a_screenshot_includes_images_that_a_text_read_skips():
    # one red pixel, as a PNG
    pixel = bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108020000009077"
        "53de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082"
    )
    page = html("<html><body style='margin:0'><img src='/pixel.png' style='width:1280px;height:900px'></body></html>")
    with serve({"/": page, "/pixel.png": (200, {"Content-Type": "image/png"}, pixel)}) as port:

        async def run():
            async with screenshots_for() as service:
                return await service.capture(f"http://127.0.0.1:{port}/", full_page=False)

        picture = asyncio.run(run()).content

    # the red image is in the picture: the middle of the screen is red, not white
    async def centre_is_red() -> bool:
        from playwright.async_api import async_playwright

        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch()
            page = await browser.new_page()
            await page.set_content("<canvas id=c></canvas>")
            import base64

            red = await page.evaluate(
                "async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64;"
                " await img.decode(); const c = document.getElementById('c'); c.width = img.width; c.height = img.height;"
                " const g = c.getContext('2d'); g.drawImage(img, 0, 0);"
                " const [r, gr, b] = g.getImageData(640, 450, 1, 1).data; return r > 200 && gr < 80 && b < 80; }",
                base64.b64encode(picture).decode(),
            )
            await browser.close()
            return red

    assert asyncio.run(centre_is_red())


def test_a_screenshot_of_a_refused_address_is_an_error():
    async def refuse(url: str) -> bool:
        return False

    async def run():
        async with screenshots_for(refuse) as service:
            await service.capture("http://127.0.0.1:1/", full_page=False)

    with pytest.raises(RenderError, match="public internet"):
        asyncio.run(run())


def test_the_screenshot_api_returns_a_png_and_needs_the_key():
    page = html("<html><body><h1>Hello</h1></body></html>")
    settings = Settings(browser_api_key="secret", allow_private_networks=True, settle_seconds=1)
    with serve({"/": page}) as port, TestClient(create_app(settings)) as client:
        body = {"url": f"http://127.0.0.1:{port}/"}

        assert client.post("/api/v1/screenshot", json=body).status_code == 401

        ok = client.post("/api/v1/screenshot", json=body, headers={"X-API-Key": "secret"})
        assert ok.status_code == 200
        assert ok.headers["content-type"] == "image/png"
        assert png_size(ok.content) == (1280, 900)
        assert ok.headers["x-page-height"] == "900"

        slice_ = client.post("/api/v1/screenshot", json={**body, "offset": 100}, headers={"X-API-Key": "secret"})
        assert slice_.status_code == 200
        assert png_size(slice_.content) == (1280, 800)

        past_the_end = client.post("/api/v1/screenshot", json={**body, "offset": 5000}, headers={"X-API-Key": "secret"})
        assert past_the_end.status_code == 422
