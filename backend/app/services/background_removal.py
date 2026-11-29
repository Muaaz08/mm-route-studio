from io import BytesIO
from threading import Lock
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError
from PIL.Image import DecompressionBombError
from rembg import new_session, remove

MODEL_NAME = "u2net"
MAX_PIXELS = 20_000_000

_session: Any = None
_session_lock = Lock()


class InvalidImageError(ValueError):
    pass


class ImageTooLargeError(ValueError):
    pass


def normalize_image(data: bytes) -> bytes:
    try:
        with Image.open(BytesIO(data)) as image:
            image.load()
            if image.width * image.height > MAX_PIXELS:
                raise ImageTooLargeError("Image is too large to process.")
            image = ImageOps.exif_transpose(image).convert("RGBA")
            output = BytesIO()
            image.save(output, format="PNG")
            return output.getvalue()
    except (UnidentifiedImageError, DecompressionBombError, OSError, ValueError) as exc:
        if isinstance(exc, ImageTooLargeError):
            raise
        raise InvalidImageError("Upload a valid PNG, JPEG, WebP or other image file.") from exc


def get_session() -> Any:
    global _session
    if _session is None:
        with _session_lock:
            if _session is None:
                _session = new_session(MODEL_NAME)
    return _session


def remove_background(data: bytes) -> bytes:
    result = remove(normalize_image(data), session=get_session(), force_return_bytes=True)
    if isinstance(result, bytes):
        return result
    output = BytesIO()
    result.save(output, format="PNG")
    return output.getvalue()
