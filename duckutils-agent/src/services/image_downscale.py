"""Makes a picture small enough to send to a model, again and again, at a fair cost in tokens.

A model reads at most about 1568 pixels on the long side, and a picture costs tokens by its size
in pixels, so a larger one only costs more. The original is never touched: this makes a copy for
the request.
"""

import io

from PIL import Image, ImageOps

MAX_SIDE = 1568
MAX_BYTES = 400 * 1024
_JPEG_QUALITIES = (85, 75, 65)
_SHRINK_STEP = 0.85
_MIN_SIDE = 400
_PHOTO_COLORS = 65_536  # more distinct colours than this: a photo, not a screenshot


def shrink_image(data: bytes, media_type: str) -> tuple[bytes, str]:
    """The picture as (bytes, media type) to send: the same when it is already small.

    The long side is at most MAX_SIDE and the size about MAX_BYTES; it is never made larger. A
    screenshot stays PNG so its text stays sharp, a photo becomes JPEG. Raises ValueError when
    `data` is not an image.
    """
    try:
        picture = Image.open(io.BytesIO(data))
        picture.load()
    except Exception as exc:  # Pillow raises many kinds for a file that is not an image
        raise ValueError("not a valid image") from exc

    is_small = max(picture.size) <= MAX_SIDE and len(data) <= MAX_BYTES
    is_still = not getattr(picture, "is_animated", False)
    if is_small and is_still:
        return data, media_type

    # the first frame of an animation; the camera's rotation applied before the pixels are cut
    picture = ImageOps.exif_transpose(picture)
    scale = min(1.0, MAX_SIDE / max(picture.size))
    if scale < 1.0:
        picture = picture.resize(
            (max(1, round(picture.width * scale)), max(1, round(picture.height * scale))),
            Image.LANCZOS,
        )

    is_photo = picture.convert("RGB").getcolors(maxcolors=_PHOTO_COLORS) is None
    while True:
        encoded = _encode(picture, is_photo)
        if len(encoded[0]) <= MAX_BYTES or max(picture.size) <= _MIN_SIDE:
            return encoded
        picture = picture.resize(
            (round(picture.width * _SHRINK_STEP), round(picture.height * _SHRINK_STEP)),
            Image.LANCZOS,
        )


def _encode(picture: Image.Image, is_photo: bool) -> tuple[bytes, str]:
    """The smallest of the encodings that keep it sharp enough: PNG for a screenshot, JPEG for a photo."""
    if not is_photo:
        # a screenshot has few colours: 256 of them keep its text as sharp, in fewer bytes
        rgb = _save(picture, "PNG", optimize=True)
        palette = _save(picture.convert("RGB").quantize(colors=256), "PNG", optimize=True)
        png = min(rgb, palette, key=len)
        if len(png) <= MAX_BYTES:
            return png, "image/png"

    flat = _on_white(picture)
    jpeg = b""
    for quality in _JPEG_QUALITIES:
        jpeg = _save(flat, "JPEG", quality=quality, optimize=True)
        if len(jpeg) <= MAX_BYTES:
            break
    return jpeg, "image/jpeg"


def _on_white(picture: Image.Image) -> Image.Image:
    """JPEG has no transparency: a transparent picture goes on a white page."""
    if picture.mode in ("RGBA", "LA", "P"):
        rgba = picture.convert("RGBA")
        page = Image.new("RGB", rgba.size, "white")
        page.paste(rgba, mask=rgba.getchannel("A"))
        return page
    return picture.convert("RGB")


def _save(picture: Image.Image, format_: str, **options) -> bytes:
    buffer = io.BytesIO()
    picture.save(buffer, format_, **options)
    return buffer.getvalue()
