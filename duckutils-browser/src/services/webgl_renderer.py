"""Draws a WebGL page to a PNG. The only mode that runs JavaScript, so it is the most closed one.

The page is one self-contained HTML document written by a model. What keeps it harmless:
- a fresh browser context for each render, with nothing kept (no cookies, no storage, no service workers);
- the page is served by this code from a made-up address, and every other request is cut: the only thing it
  can load is the vendored three.js (src/vendor/three), and `data:` addresses. Web sockets are closed;
- a Content-Security-Policy that forbids connections, workers, frames and forms as well;
- no permissions (camera, location, clipboard), no downloads, popups are closed, dialogs are dismissed;
- a canvas larger than the limit is refused, and the whole job has a hard time limit that closes the page;
- one render at a time (a short queue, then a "busy" error), because software WebGL is heavy.
"""

import asyncio
import re
from pathlib import Path

from playwright.async_api import (
    Error as PlaywrightError,
    Route,
    TimeoutError as PlaywrightTimeout,
)

from src.browser.pool import BrowserPool
from src.core.config import Settings
from src.core.errors import RenderError

VENDOR_ROOT = Path(__file__).resolve().parent.parent / "vendor"
VENDOR_FOLDER = VENDOR_ROOT / "three"
PAGE_URL = "http://render.local/"
THREE_PATH = "/vendor/three.module.min.js"
MAX_CANVAS_SIDE = 2048

# scripts can come from the page itself and from the vendored file, nothing else; nothing can connect
_CONTENT_SECURITY_POLICY = (
    "default-src 'none'; "
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
    "style-src 'unsafe-inline'; "
    "img-src data: blob:; "
    "font-src data:; "
    "media-src data:; "
    "connect-src 'none'; "
    "worker-src 'none'; "
    "frame-src 'none'; "
    "object-src 'none'; "
    "form-action 'none'; "
    "base-uri 'none'"
)

# what a page may import: three, its addons (examples/jsm) and our realism kit. Nothing else is served.
_IMPORT_MAP = (
    '<script type="importmap">{"imports": {'
    f'"three": "{THREE_PATH}", '
    '"three/addons/": "/vendor/addons/", '
    '"realism": "/vendor/realism.js", '
    '"realism-materials": "/vendor/realism-materials.js"'
    "}}</script>"
)
_PAGE_RESET = "<style>html, body { margin: 0; overflow: hidden; }</style>"

# runs before the page's own scripts: the ready signal, a limit on the canvas, a drawing buffer that is kept
_INIT_SCRIPT = """
(() => {
  const max = %(max)d;
  window.__ready = false;
  window.done = () => { window.__ready = true; };
  window.__canvasTooBig = false;

  for (const name of ["width", "height"]) {
    const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, name);
    Object.defineProperty(HTMLCanvasElement.prototype, name, {
      get() { return original.get.call(this); },
      set(value) {
        if (Number(value) > max) { window.__canvasTooBig = true; value = max; }
        original.set.call(this, value);
      },
    });
  }
  if (window.OffscreenCanvas) {
    window.OffscreenCanvas = class extends OffscreenCanvas {
      constructor(w, h) {
        if (w > max || h > max) { window.__canvasTooBig = true; }
        super(Math.min(w, max), Math.min(h, max));
      }
    };
  }

  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") {
      options = Object.assign({}, options, { preserveDrawingBuffer: true });
    }
    return getContext.call(this, type, options);
  };
})();
""" % {"max": MAX_CANVAS_SIDE}

# a render waits behind at most this many others; more than that is "busy"
_MAX_WAITING = 2


def vendor_files() -> dict[str, bytes]:
    """Every file a page may load, by its path on the render address: the vendored three.js and its addons, and
    the realism kit. Read once; a page cannot ask for anything that is not in this list."""
    files = {THREE_PATH: (VENDOR_FOLDER / "three.module.min.js").read_bytes()}

    for path in (VENDOR_FOLDER / "addons").rglob("*.js"):
        files["/vendor/addons/" + path.relative_to(VENDOR_FOLDER / "addons").as_posix()] = path.read_bytes()

    for path in (VENDOR_ROOT / "realism").glob("*.js"):
        files["/vendor/" + path.name] = path.read_bytes()

    return files


class WebglRenderer:
    def __init__(
        self,
        settings: Settings,
        pool: BrowserPool,
    ):
        self.settings = settings
        self.pool = pool
        self._vendor = vendor_files()
        self._lock = asyncio.Lock()
        # renders in the room: one that draws and the ones that wait for it
        self._in_room = 0

    async def render(
        self,
        html: str,
        width: int,
        height: int,
        transparent: bool = False,
    ) -> bytes:
        """A PNG of the page after it called `done()` (or set `window.__ready = true`)."""
        # one at a time: a short queue, then the caller is told to come back later
        if self._in_room >= 1 + _MAX_WAITING:
            raise RenderError("the 3D renderer is busy: try again in a few seconds.", 503)

        self._in_room += 1
        try:
            async with self._lock:
                return await self._render(html, width, height, transparent)
        finally:
            self._in_room -= 1

    async def _render(
        self,
        html: str,
        width: int,
        height: int,
        transparent: bool,
    ) -> bytes:
        timeout_seconds = self.settings.webgl_timeout_seconds
        errors: list[str] = []

        # the import map and the page reset go inside <head> (or in front), before any script of the page
        head = _IMPORT_MAP + _PAGE_RESET
        if re.search(r"<head[^>]*>", html, flags=re.IGNORECASE):
            document = re.sub(r"(<head[^>]*>)", lambda match: match.group(1) + head, html, count=1, flags=re.IGNORECASE)
        elif re.match(r"\s*<!doctype[^>]*>", html, flags=re.IGNORECASE):
            document = re.sub(r"(<!doctype[^>]*>)", lambda match: match.group(1) + head, html, count=1, flags=re.IGNORECASE)
        else:
            document = "<!doctype html><meta charset=utf-8>" + head + html

        async def handle(route: Route) -> None:
            url = route.request.url
            if url == PAGE_URL and route.request.is_navigation_request():
                await route.fulfill(
                    body=document,
                    content_type="text/html; charset=utf-8",
                    headers={"Content-Security-Policy": _CONTENT_SECURITY_POLICY},
                )
            elif url.startswith(PAGE_URL.rstrip("/") + "/vendor/") and url[len(PAGE_URL) - 1 :] in self._vendor:
                await route.fulfill(
                    body=self._vendor[url[len(PAGE_URL) - 1 :]],
                    content_type="text/javascript",
                    headers={"Cache-Control": "no-store"},
                )
            elif url.startswith("data:"):
                await route.continue_()
            elif route.request.is_navigation_request():
                # "no content": the page stays where it is, and nothing was asked from anywhere
                await route.fulfill(status=204)
            else:
                await route.abort()

        try:
            # the pool adds its own, longer limit; this one is the hard one for the page
            async with asyncio.timeout(timeout_seconds):
                async with self.pool.context(
                    java_script_enabled=True,
                    viewport={"width": width, "height": height},
                    permissions=[],
                    bypass_csp=False,
                ) as context:
                    await context.add_init_script(_INIT_SCRIPT)
                    await context.route("**/*", handle)
                    await context.route_web_socket("**/*", lambda socket: socket.close())

                    page = await context.new_page()
                    # a window the page opens is closed at once
                    context.on("page", lambda other: asyncio.create_task(other.close()))
                    page.on("dialog", lambda dialog: asyncio.create_task(dialog.dismiss()))
                    failed = asyncio.Event()

                    def on_error(error) -> None:
                        errors.append(str(error))
                        failed.set()

                    page.on("pageerror", on_error)
                    page.on("crash", lambda _: errors.append("the page crashed (out of memory?)"))

                    # "commit": a page that starts another navigation while it loads must not stall the load wait
                    await page.goto(PAGE_URL, wait_until="commit")

                    # wait for done(); a script error gets a second more to finish anyway, then it is the answer
                    ready = asyncio.create_task(page.wait_for_function("window.__ready === true", polling=50))
                    broken = asyncio.create_task(failed.wait())
                    try:
                        await asyncio.wait({ready, broken}, return_when=asyncio.FIRST_COMPLETED)
                        if not ready.done():
                            await asyncio.wait({ready}, timeout=1)
                        if not ready.done():
                            raise RenderError(f"the 3D page has an error: {errors[0]}")
                        ready.result()
                    finally:
                        ready.cancel()
                        broken.cancel()

                    if await page.evaluate("window.__canvasTooBig"):
                        raise RenderError(f"a canvas is larger than {MAX_CANVAS_SIDE} px: use at most {MAX_CANVAS_SIDE}.")

                    return await page.screenshot(
                        type="png",
                        omit_background=transparent,
                        clip={
                            "x": 0,
                            "y": 0,
                            "width": width,
                            "height": height,
                        },
                    )
        except (TimeoutError, PlaywrightTimeout):
            reason = f" The page said: {errors[0]}" if errors else " It never called done()."
            raise RenderError(f"the 3D page took too long ({timeout_seconds} s).{reason}", 504) from None
        except PlaywrightError as exc:
            message = errors[0] if errors else str(exc).splitlines()[0]
            raise RenderError(f"the 3D page failed: {message}") from None
