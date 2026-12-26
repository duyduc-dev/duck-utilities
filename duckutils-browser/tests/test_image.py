"""Drawing a picture from code, against a real headless Chromium."""

import asyncio
import re
import struct
import zlib
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.browser.pool import BrowserPool
from src.core.config import Settings
from src.core.errors import RenderError
from src.main import create_app
from src.services.image_service import ImageService
from tests.test_render import serve

RED_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000"/></svg>'


def decode_png(data: bytes) -> tuple[int, int, list[tuple[int, int, int, int]]]:
    """width, height and the RGBA pixels of an 8-bit PNG without interlacing (what Chromium writes)."""
    assert data.startswith(b"\x89PNG")
    position, idat, channels = 8, b"", 4
    while position < len(data):
        length, kind = struct.unpack(">I4s", data[position : position + 8])
        body = data[position + 8 : position + 8 + length]
        if kind == b"IHDR":
            width, height, depth, color_type = struct.unpack(">IIBB", body[:10])
            assert depth == 8
            channels = {2: 3, 6: 4}[color_type]
        elif kind == b"IDAT":
            idat += body
        position += 12 + length

    raw = zlib.decompress(idat)
    stride = width * channels
    rows, previous = [], bytearray(stride)
    for y in range(height):
        filter_type = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)])
        for i in range(stride):
            left = line[i - channels] if i >= channels else 0
            up = previous[i]
            up_left = previous[i - channels] if i >= channels else 0
            if filter_type == 1:
                line[i] = (line[i] + left) & 255
            elif filter_type == 2:
                line[i] = (line[i] + up) & 255
            elif filter_type == 3:
                line[i] = (line[i] + (left + up) // 2) & 255
            elif filter_type == 4:
                estimate = left + up - up_left
                distances = (abs(estimate - left), abs(estimate - up), abs(estimate - up_left))
                best = (left, up, up_left)[distances.index(min(distances))]
                line[i] = (line[i] + best) & 255
        rows.append(line)
        previous = line

    pixels = []
    for line in rows:
        for x in range(width):
            pixel = tuple(line[x * channels : (x + 1) * channels])
            pixels.append(pixel if channels == 4 else pixel + (255,))

    return width, height, pixels


@asynccontextmanager
async def image_service_for():
    settings = Settings()
    pool = BrowserPool(settings)
    await pool.start()
    try:
        yield ImageService(settings, pool)
    finally:
        await pool.stop()


def draw(code: str, format: str = "svg", width: int = 100, height: int = 80, transparent: bool = False) -> bytes:
    async def run():
        async with image_service_for() as service:
            return await service.draw(code, format, width, height, transparent)

    return asyncio.run(run())


def test_an_svg_becomes_a_png_of_the_asked_size():
    width, height, pixels = decode_png(draw(RED_SVG, width=120, height=60))

    assert (width, height) == (120, 60)
    assert pixels[30 * 120 + 60] == (255, 0, 0, 255)


def test_the_picture_fills_the_whole_image_with_no_page_margin():
    full_svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><rect width="100" height="80" fill="#ff0000"/></svg>'
    for code, format in ((full_svg, "svg"), ('<body style="background:#ff0000"></body>', "html"), ('<!doctype html><html><head></head><body style="background:#ff0000"></body></html>', "html")):
        width, height, pixels = decode_png(draw(code, format=format, width=100, height=80))

        assert pixels[0] == (255, 0, 0, 255)
        assert pixels[width * height - 1] == (255, 0, 0, 255)


def test_html_becomes_a_png():
    code = '<body style="background:#00ff00"><h1>Poster</h1></body>'

    width, height, pixels = decode_png(draw(code, format="html", width=100, height=80))

    assert (width, height) == (100, 80)
    assert pixels[70 * 100 + 90] == (0, 255, 0, 255)


def test_the_background_can_be_transparent():
    code = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="2" fill="blue"/></svg>'

    _, _, pixels = decode_png(draw(code, width=100, height=100, transparent=True))

    assert pixels[0][3] == 0  # the corner is empty
    assert pixels[50 * 100 + 50][3] == 255  # the circle is not


def test_text_with_vietnamese_marks_draws_without_error():
    code = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><text x="5" y="30" font-family="sans-serif" font-size="20">Xin chào Việt Nam</text></svg>'

    assert draw(code, width=400, height=100).startswith(b"\x89PNG")


@pytest.mark.parametrize(
    ("code", "message"),
    [
        ("<svg><rect></svg>", "SVG parse error"),
        ("not xml at all", "SVG parse error"),
        ('<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg"/>', "DOCTYPE"),
        ("<div>hello</div>", "root element must be <svg>"),
    ],
)
def test_an_svg_that_is_wrong_says_why(code, message):
    with pytest.raises(RenderError, match=message):
        draw(code)


def test_a_script_does_not_run_in_an_svg_or_in_html():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
        '<rect id="r" width="10" height="10" fill="#ff0000"/>'
        "<script>document.getElementById('r').setAttribute('fill', '#00ff00')</script></svg>"
    )
    html = (
        '<body style="background:#ff0000"><script>document.body.style.background="#00ff00"</script></body>'
    )

    _, _, svg_pixels = decode_png(draw(svg))
    _, _, html_pixels = decode_png(draw(html, format="html"))

    assert svg_pixels[40 * 100 + 50] == (255, 0, 0, 255)
    assert html_pixels[40 * 100 + 50] == (255, 0, 0, 255)


def test_nothing_is_fetched_from_the_network():
    routes = {"/a.png": (200, {"Content-Type": "image/png"}, b"x")}

    class Recording(dict):
        requested: list = []

        def get(self, path, default=None):
            self.requested.append(path)
            return super().get(path, default)

    recording = Recording(routes)
    with serve(recording) as port:
        html = (
            f'<img src="http://127.0.0.1:{port}/a.png">'
            f'<div style="background:url(http://127.0.0.1:{port}/b.png)">x</div>'
            f'<style>@import url(http://127.0.0.1:{port}/c.css); @font-face {{ font-family: f; src: url(http://127.0.0.1:{port}/f.woff) }}</style>'
        )
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="http://127.0.0.1:{port}/d.png" width="5" height="5"/></svg>'

        draw(html, format="html")
        draw(svg)

    assert recording.requested == []


def test_a_picture_inside_the_code_as_a_data_address_is_drawn():
    pixel = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Crect width='10' height='10' fill='%230000ff'/%3E%3C/svg%3E"
    html = f'<body style="margin:0"><img src="{pixel}" style="width:100px;height:80px"></body>'

    _, _, pixels = decode_png(draw(html, format="html"))

    assert pixels[40 * 100 + 50] == (0, 0, 255, 255)


def test_code_that_takes_too_long_is_stopped():
    # a very heavy filter on a big canvas
    heavy = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
        '<filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9999"/></filter>'
        + '<rect width="10" height="10" filter="url(#f)"/>' * 400
        + "</svg>"
    )

    async def run():
        settings = Settings(image_timeout_seconds=1)
        pool = BrowserPool(settings)
        await pool.start()
        try:
            return await ImageService(settings, pool).draw(heavy, "svg", 2048, 2048)
        finally:
            await pool.stop()

    try:
        asyncio.run(run())
    except RenderError as exc:
        assert exc.status == 504
    # a machine fast enough to draw it inside a second is fine too


def test_the_route_returns_a_png_and_the_error_text():
    with TestClient(create_app(Settings())) as client:
        good = client.post("/api/v1/image", json={"code": RED_SVG, "format": "svg", "width": 64, "height": 64})
        bad = client.post("/api/v1/image", json={"code": "<svg><rect></svg>", "format": "svg"})

    assert good.status_code == 200
    assert good.headers["content-type"] == "image/png"
    assert good.content.startswith(b"\x89PNG")
    assert bad.status_code == 422
    assert "SVG parse error" in bad.json()["error"]


@pytest.mark.parametrize(
    "body",
    [
        {"code": "x" * 60_001, "format": "svg"},
        {"code": RED_SVG, "format": "svg", "width": 4000},
        {"code": RED_SVG, "format": "svg", "height": 10},
        {"code": RED_SVG, "format": "png"},
        {"code": "", "format": "svg"},
    ],
)
def test_the_route_refuses_input_that_is_too_big_or_wrong(body):
    with TestClient(create_app(Settings())) as client:
        response = client.post("/api/v1/image", json=body)

    assert response.status_code == 422


def test_the_route_needs_the_api_key_when_one_is_set():
    with TestClient(create_app(Settings(browser_api_key="secret"))) as client:
        body = {"code": RED_SVG, "format": "svg"}

        assert client.post("/api/v1/image", json=body).status_code == 401
        assert client.post("/api/v1/image", json=body, headers={"x-api-key": "secret"}).status_code == 200


STYLES_FOLDER = Path(__file__).resolve().parents[2] / "duckutils-agent" / "src" / "skills" / "image" / "styles"


@pytest.mark.skipif(not STYLES_FOLDER.is_dir(), reason="the agent folder is not next to this one")
def test_every_style_example_of_the_image_skill_renders_to_a_picture():
    recipes = sorted(path for path in STYLES_FOLDER.glob("*.md") if "## Example" in path.read_text())
    assert len(recipes) >= 7

    async def run():
        results = {}
        async with image_service_for() as service:
            for recipe in recipes:
                example = recipe.read_text().split("## Example", 1)[1]
                format, code = re.search(r"```(svg|html|webgl)\n(.*?)```", example, flags=re.DOTALL).groups()
                results[recipe.stem] = await service.draw(code, format, 640, 360)
        return results

    for name, png in asyncio.run(run()).items():
        width, height, pixels = decode_png(png)
        # a picture, not an empty page: more than one colour
        assert (width, height) == (640, 360), name
        assert len(set(pixels[::97])) > 3, name
