"""The realism kit: the vendored three.js addons, /vendor/realism.js and the five scene recipes of the image skill."""

import re
import time
from pathlib import Path

import pytest

from src.core.config import Settings
from src.core.errors import RenderError
from tests.test_image import decode_png
from tests.test_webgl import render

RECIPES_FOLDER = (
    Path(__file__).resolve().parents[2] / "duckutils-agent" / "src" / "skills" / "image" / "styles" / "realistic"
)
RECIPES = ("product-shot", "latte-window", "interior-corner", "fruit-still-life", "car-studio")

# a small scene that needs no network: a rounded box on a studio floor, 320x180
SMALL_SCENE = """<body><script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, roundedBox, renderRealistic } from 'realism';
const studio = makeStudio({ width: 320, height: 180, background: '#d8d3cb', floor: 'shadowcatcher', lights: 'softbox' });
const camera = makeCamera({ width: 320, height: 180, focalLength: 50, fNumber: 4, position: [0.6, 0.4, 1.2], target: [0, 0.08, 0] });
const box = new THREE.Mesh(roundedBox(0.2, 0.16, 0.2, 0.02), makeMaterial('ceramic', { color: '#cc4444' }));
box.position.y = 0.08;
studio.add(box);
await renderRealistic(studio.renderer, studio.scene, camera, { samples: 8, time_budget_ms: BUDGET });
</script></body>"""


def recipe_code(name: str) -> str:
    text = (RECIPES_FOLDER / f"{name}.md").read_text()

    return re.search(r"```webgl\n(.*?)```", text, flags=re.DOTALL).group(1)


def test_the_kit_renders_a_scene_with_a_floor_and_a_soft_shadow():
    png = render(SMALL_SCENE.replace("BUDGET", "6000"), width=320, height=180, settings=Settings(webgl_timeout_seconds=40))

    width, height, pixels = decode_png(png)

    assert (width, height) == (320, 180)
    # the object is red, the room is a light grey: both are in the picture
    assert any(r > 150 and g < 100 for r, g, b, a in pixels)
    assert any(abs(r - b) < 25 and r > 150 for r, g, b, a in pixels)


def test_the_accumulation_comes_back_inside_its_time_budget():
    started = time.monotonic()

    render(SMALL_SCENE.replace("BUDGET", "3000"), width=320, height=180, settings=Settings(webgl_timeout_seconds=40))

    # the budget is for the sampling; the page start and the last passes come on top
    assert time.monotonic() - started < 12


def test_an_addon_that_is_not_vendored_cannot_be_imported():
    page = "<script type=module>import 'three/addons/loaders/GLTFLoader.js'; window.done();</script>"

    with pytest.raises(RenderError):
        render(page, settings=Settings(webgl_timeout_seconds=4))


def test_the_vendored_addons_import():
    names = [
        "environments/RoomEnvironment.js",
        "postprocessing/EffectComposer.js",
        "postprocessing/RenderPass.js",
        "postprocessing/OutputPass.js",
        "postprocessing/GTAOPass.js",
        "postprocessing/SAOPass.js",
        "postprocessing/UnrealBloomPass.js",
        "postprocessing/BokehPass.js",
        "postprocessing/ShaderPass.js",
        "lights/RectAreaLightUniformsLib.js",
        "geometries/RoundedBoxGeometry.js",
    ]
    imports = "".join(f"await import('three/addons/{name}');" for name in names)
    page = f"<canvas id=c></canvas><script type=module>{imports} document.getElementById('c').getContext('2d'); window.done();</script>"

    assert render(page, width=64, height=64, settings=Settings(webgl_timeout_seconds=10)).startswith(b"\x89PNG")


@pytest.mark.parametrize("name", RECIPES)
def test_a_recipe_renders_a_picture_that_is_not_flat(name):
    png = render(recipe_code(name), width=1280, height=720, settings=Settings(webgl_timeout_seconds=60))

    width, height, pixels = decode_png(png)
    luminance = [(r * 299 + g * 587 + b * 114) // 1000 for r, g, b, a in pixels[:: 7]]
    mean = sum(luminance) / len(luminance)
    variance = sum((value - mean) ** 2 for value in luminance) / len(luminance)

    assert (width, height) == (1280, 720)
    # not mostly one colour, not black, not white
    assert variance > 150
    assert 15 < mean < 240
    # the corners are drawn (no white page margin)
    assert pixels[0][3] == 255 and pixels[-1][3] == 255
    assert pixels[0] != (255, 255, 255, 255)
