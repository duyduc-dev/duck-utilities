"""Draws a picture from code: an SVG or a self-contained HTML document becomes a PNG.

The code comes from a language model, so it is not trusted: scripts are off, nothing is fetched from the
network (pictures and fonts must be inside the code as data: addresses, or be fonts of the system), and the
job has a short time limit.
"""

import re
import xml.etree.ElementTree as ElementTree

from playwright.async_api import (
    Error as PlaywrightError,
    TimeoutError as PlaywrightTimeout,
)

from src.browser.pool import BrowserPool
from src.browser.request_guard import block_network
from src.core.config import Settings
from src.core.errors import RenderError
from src.services.webgl_renderer import WebglRenderer

_XML_DECLARATION = re.compile(r"^\s*<\?xml[^>]*\?>", flags=re.IGNORECASE)
_PAGE_RESET = "html, body { margin: 0; overflow: hidden; }"
_DOCTYPE = re.compile(r"<!(DOCTYPE|ENTITY)", flags=re.IGNORECASE)


class ImageService:
    def __init__(
        self,
        settings: Settings,
        pool: BrowserPool,
    ):
        self.settings = settings
        self.pool = pool
        self.webgl = WebglRenderer(settings, pool)

    async def draw(
        self,
        code: str,
        format: str,
        width: int,
        height: int,
        transparent: bool = False,
    ) -> bytes:
        """A PNG of the code, `width` x `height` pixels. Raises RenderError with a message the author can fix."""
        if format == "webgl":
            return await self.webgl.render(code, width, height, transparent)

        if format == "svg":
            # an SVG that does not parse would draw nothing: say why, so the author can correct it
            svg = _XML_DECLARATION.sub("", code).strip()
            if _DOCTYPE.search(svg):
                raise RenderError("SVG parse error: remove the DOCTYPE and ENTITY declarations.")

            try:
                root = ElementTree.fromstring(svg)
            except ElementTree.ParseError as exc:
                raise RenderError(f"SVG parse error: {exc}") from None

            if root.tag.rpartition("}")[2] != "svg":
                raise RenderError(f"the root element must be <svg>, not <{root.tag.rpartition('}')[2]}>.")

            page_style = f"{_PAGE_RESET} svg {{ display: block; width: {width}px; height: {height}px; }}"
            document = f"<!doctype html><meta charset=utf-8><style>{page_style}</style>{svg}"
        else:
            # no page margin and no scrollbars: the picture is the page. The author's own CSS comes after
            # this and may change it. The reset goes inside <head>, or after the doctype, or in front
            reset = f"<style>{_PAGE_RESET}</style>"
            if re.search(r"<head[^>]*>", code, flags=re.IGNORECASE):
                document = re.sub(r"(<head[^>]*>)", lambda match: match.group(1) + reset, code, count=1, flags=re.IGNORECASE)
            elif re.match(r"\s*<!doctype[^>]*>", code, flags=re.IGNORECASE):
                document = re.sub(r"(<!doctype[^>]*>)", lambda match: match.group(1) + reset, code, count=1, flags=re.IGNORECASE)
            else:
                document = reset + code

        try:
            async with self.pool.context(
                java_script_enabled=False,
                viewport={"width": width, "height": height},
            ) as context:
                await context.route("**/*", block_network)

                page = await context.new_page()
                await page.set_content(
                    document,
                    wait_until="load",
                    timeout=self.settings.image_timeout_seconds * 1000,
                )

                return await page.screenshot(
                    type="png",
                    omit_background=transparent,
                    clip={
                        "x": 0,
                        "y": 0,
                        "width": width,
                        "height": height,
                    },
                    timeout=self.settings.image_timeout_seconds * 1000,
                )
        except (TimeoutError, PlaywrightTimeout):
            raise RenderError("the picture took too long to draw (10 s): make the code simpler.", 504) from None
        except PlaywrightError as exc:
            raise RenderError(str(exc).splitlines()[0]) from None
