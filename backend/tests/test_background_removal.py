from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image

import app.services.background_removal as service
from app.main import app
from app.routers import background_removal as router_module

client = TestClient(app)


def png_bytes(size: tuple[int, int] = (8, 8)) -> bytes:
    output = BytesIO()
    Image.new("RGBA", size, (220, 120, 40, 255)).save(output, format="PNG")
    return output.getvalue()


def test_health() -> None:
    for path in ("/health", "/api/health"):
        response = client.get(path)
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}


def test_remove_background(monkeypatch) -> None:
    monkeypatch.setattr(service, "_session", None)
    monkeypatch.setattr(service, "new_session", lambda name: object())

    def fake_remove(data, *, session, force_return_bytes):
        assert isinstance(data, bytes)
        assert session is not None
        assert force_return_bytes is True
        return png_bytes((4, 4))

    monkeypatch.setattr(service, "remove", fake_remove)
    response = client.post(
        "/api/remove-background",
        files={"file": ("my photo.png", png_bytes(), "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.headers["content-disposition"] == 'attachment; filename="my-photo-no-bg.png"'
    assert Image.open(BytesIO(response.content)).size == (4, 4)


def test_rejects_non_image(monkeypatch) -> None:
    monkeypatch.setattr(service, "_session", None)
    response = client.post(
        "/api/remove-background",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Choose an image file."


def test_rejects_large_upload(monkeypatch) -> None:
    monkeypatch.setattr(router_module, "MAX_UPLOAD_BYTES", 32)
    response = client.post(
        "/api/remove-background",
        files={"file": ("big.png", b"x" * 33, "image/png")},
    )
    assert response.status_code == 413
