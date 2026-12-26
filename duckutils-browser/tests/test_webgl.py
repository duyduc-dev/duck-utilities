"""The WebGL mode: a real three.js scene and shader render, and every way a page might get out is closed."""

import asyncio
import time

import pytest
from fastapi.testclient import TestClient

from src.browser.pool import BrowserPool
from src.core.config import Settings
from src.core.errors import RenderError
from src.main import create_app
from src.services.image_service import ImageService
from tests.test_image import decode_png, image_service_for
from tests.test_render import serve

THREE_PAGE = """<!doctype html><body>
<script type="module">
import * as THREE from 'three';
const renderer = new THREE.WebGLRenderer({antialias: true});
renderer.setSize(400, 300);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x203040);
const camera = new THREE.PerspectiveCamera(40, 400 / 300, 0.1, 100);
camera.position.set(3, 2, 5);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(3, 5, 2);
sun.castShadow = true;
scene.add(sun);
const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshStandardMaterial({color: 0xffc83d}));
ball.castShadow = true;
scene.add(ball);
renderer.render(scene, camera);
done();
</script></body>"""

SHADER_PAGE = """<!doctype html><body style="margin:0"><canvas id="c" width="200" height="100"></canvas>
<script>
const gl = document.getElementById('c').getContext('webgl2');
const compile = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
const program = gl.createProgram();
gl.attachShader(program, compile(gl.VERTEX_SHADER, '#version 300 es\\nin vec2 p; void main(){gl_Position=vec4(p,0.,1.);}'));
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float; out vec4 o; void main(){o=vec4(1.,0.,0.,1.);}'));
gl.linkProgram(program);
gl.useProgram(program);
const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(program, 'p');
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
window.__ready = true;
</script>"""


def render(code, width=400, height=300, transparent=False, settings=None):
    async def run():
        async with image_service_for() as service:
            if settings:
                service.settings = settings
                service.webgl.settings = settings
            return await service.draw(code, "webgl", width, height, transparent)

    return asyncio.run(run())


def test_a_three_js_scene_renders_to_a_picture_that_is_not_empty():
    width, height, pixels = decode_png(render(THREE_PAGE))

    assert (width, height) == (400, 300)
    # the background, and the lit yellow sphere in the middle
    assert pixels[5] == (0x20, 0x30, 0x40, 255)
    centre = pixels[150 * 400 + 200]
    assert centre[0] > 150 and centre[2] < 120


def test_a_shader_drawn_with_raw_webgl2_renders():
    _, _, pixels = decode_png(render(SHADER_PAGE, width=200, height=100))

    assert pixels[50 * 200 + 100] == (255, 0, 0, 255)


def test_an_html_text_layer_can_sit_over_the_canvas():
    page = SHADER_PAGE.replace("</script>", '</script><h1 style="position:absolute;top:0;left:0;color:#00ff00;font:700 60px sans-serif">HELLO</h1>')

    _, _, pixels = decode_png(render(page, width=200, height=100))

    assert any(pixel == (0, 255, 0, 255) for pixel in pixels)


def test_a_page_that_loops_forever_is_stopped_and_the_next_render_works():
    settings = Settings(webgl_timeout_seconds=2)

    async def run():
        async with image_service_for() as service:
            service.settings = service.webgl.settings = settings
            started = time.monotonic()
            with pytest.raises(RenderError, match="took too long") as stopped:
                await service.draw("<script>while (true) {}</script>", "webgl", 100, 100)
            elapsed = time.monotonic() - started
            # the browser is still alive for the next job
            png = await service.draw(SHADER_PAGE, "webgl", 200, 100)
            return stopped.value.status, elapsed, png

    status, elapsed, png = asyncio.run(run())

    assert status == 504
    assert elapsed < 8
    assert png.startswith(b"\x89PNG")


def test_a_page_that_never_calls_done_says_so():
    with pytest.raises(RenderError, match="never called done"):
        render("<p>hello</p>", settings=Settings(webgl_timeout_seconds=2))


def test_a_script_error_is_returned_so_the_model_can_fix_it():
    started = time.monotonic()

    with pytest.raises(RenderError, match="nothing_here is not defined"):
        render("<script>nothing_here.draw()</script>")

    assert time.monotonic() - started < 8


def test_dialogs_do_not_hang_the_render():
    page = "<script>alert('a'); confirm('b'); prompt('c'); window.onbeforeunload = () => 'x'; done();</script>"

    assert render(page).startswith(b"\x89PNG")


def test_a_canvas_larger_than_the_limit_is_refused():
    page = "<script>const c = document.createElement('canvas'); c.width = 10000; c.height = 10000; done();</script>"

    with pytest.raises(RenderError, match="larger than 2048"):
        render(page)


class Recording(dict):
    requested: list = []

    def get(self, path, default=None):
        self.requested.append(path)
        return super().get(path, default)


# each try is done only when it FAILS: a leak means done() is never called and the render reports an error
ESCAPES = {
    "fetch": "fetch('{base}/secret').then(() => { throw new Error('LEAK fetch') }, () => ok())",
    "xhr": "const x = new XMLHttpRequest(); x.onload = () => { throw new Error('LEAK xhr') }; x.onerror = () => ok(); try { x.open('GET', '{base}/secret'); x.send(); } catch (e) { ok(); }",
    "image": "const i = new Image(); i.onload = () => { throw new Error('LEAK image') }; i.onerror = () => ok(); i.src = '{base}/secret.png';",
    "script": "const s = document.createElement('script'); s.onload = () => { throw new Error('LEAK script') }; s.onerror = () => ok(); s.src = '{base}/secret.js'; document.head.appendChild(s);",
    "module": "import('{base}/secret.mjs').then(() => { throw new Error('LEAK module') }, () => ok())",
    "websocket": "try { const w = new WebSocket('ws://{host}/ws'); w.onopen = () => { throw new Error('LEAK websocket') }; w.onerror = () => ok(); w.onclose = () => ok(); } catch (e) { ok(); }",
    "worker": "try { const w = new Worker('{base}/worker.js'); w.onerror = () => ok(); } catch (e) { ok(); }",
    "service-worker": "navigator.serviceWorker ? navigator.serviceWorker.register('{base}/sw.js').then(() => { throw new Error('LEAK sw') }, () => ok()) : ok()",
    "file": "fetch('file:///etc/hosts').then(() => { throw new Error('LEAK file') }, () => ok())",
    "beacon": "navigator.sendBeacon('{base}/beacon', 'x'); ok();",
    "css": "document.body.style.backgroundImage = 'url({base}/bg.png)'; ok();",
    "iframe": "const f = document.createElement('iframe'); f.src = '{base}/frame.html'; document.body.appendChild(f); setTimeout(ok, 300);",
    "popup": "window.open('{base}/popup.html'); setTimeout(ok, 300);",
    "navigation": "setTimeout(() => { location.href = '{base}/away.html'; }, 50); setTimeout(ok, 600);",
    "form": "const f = document.createElement('form'); f.action = '{base}/form'; f.method = 'post'; document.body.appendChild(f); try { f.submit(); } catch (e) {} setTimeout(ok, 300);",
    "link-prefetch": "const l = document.createElement('link'); l.rel = 'prefetch'; l.href = '{base}/prefetch'; document.head.appendChild(l); setTimeout(ok, 300);",
}


@pytest.mark.parametrize("name", sorted(ESCAPES))
def test_a_page_cannot_reach_the_network_or_files(name):
    recording = Recording({})
    recording.requested = []
    with serve(recording) as port:
        script = ESCAPES[name].replace("{base}", f"http://127.0.0.1:{port}").replace("{host}", f"127.0.0.1:{port}")
        page = f"<body><script>const ok = () => done(); {script}</script></body>"

        png = render(page, width=100, height=100)

    assert png.startswith(b"\x89PNG")
    assert recording.requested == []


def test_permissions_are_denied():
    page = """<script>
    const denied = [
      new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve('LEAK geolocation'), () => resolve('ok'))),
      // the page is not a secure origin, so these do not even exist; if they do, they must refuse
      navigator.clipboard ? navigator.clipboard.readText().then(() => 'LEAK clipboard', () => 'ok') : 'ok',
      navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({video: true}).then(() => 'LEAK camera', () => 'ok') : 'ok',
    ];
    Promise.all(denied).then((results) => {
      const leak = results.find((result) => result !== 'ok');
      if (leak) { throw new Error(leak); }
      done();
    });
    </script>"""

    assert render(page, width=100, height=100).startswith(b"\x89PNG")


def test_nothing_is_kept_between_renders():
    set_page = "<script>localStorage.setItem('k', 'v'); document.cookie = 'a=b'; done();</script>"
    read_page = "<script>if (localStorage.getItem('k') || document.cookie) { throw new Error('KEPT'); } done();</script>"

    async def run():
        async with image_service_for() as service:
            await service.draw(set_page, "webgl", 100, 100)
            return await service.draw(read_page, "webgl", 100, 100)

    assert asyncio.run(run()).startswith(b"\x89PNG")


def test_only_one_render_draws_at_a_time_and_a_long_queue_gets_busy():
    slow = "<script>setTimeout(done, 1200);</script>"

    async def run():
        async with image_service_for() as service:
            results = await asyncio.gather(
                *(service.draw(slow, "webgl", 100, 100) for _ in range(5)),
                return_exceptions=True,
            )
            return results

    results = asyncio.run(run())
    busy = [result for result in results if isinstance(result, RenderError)]
    drawn = [result for result in results if isinstance(result, bytes)]

    # one draws and two wait: the other two are told the renderer is busy
    assert len(drawn) == 3
    assert len(busy) == 2 and all(error.status == 503 and "busy" in str(error) for error in busy)


def test_the_route_draws_webgl_and_refuses_too_big_input():
    with TestClient(create_app(Settings())) as client:
        good = client.post("/api/v1/image", json={"code": SHADER_PAGE, "format": "webgl", "width": 200, "height": 100})
        big = client.post("/api/v1/image", json={"code": SHADER_PAGE, "format": "webgl", "width": 4096, "height": 100})

    assert good.status_code == 200 and good.content.startswith(b"\x89PNG")
    assert big.status_code == 422


def test_three_js_is_served_from_the_vendored_copy_with_its_license():
    from src.services.webgl_renderer import VENDOR_FOLDER

    assert (VENDOR_FOLDER / "three.module.min.js").stat().st_size > 100_000
    assert "MIT License" in (VENDOR_FOLDER / "LICENSE").read_text()
    assert "0.160.1" in (VENDOR_FOLDER / "VERSION").read_text()
