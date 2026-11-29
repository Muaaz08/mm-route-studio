import re
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.services.background_removal import (
    ImageTooLargeError,
    InvalidImageError,
    remove_background,
)

router = APIRouter(prefix="/api", tags=["background-removal"])
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


def download_name(filename: str | None) -> str:
    stem = Path(filename or "image").stem
    clean = re.sub(r"[^A-Za-z0-9_-]+", "-", stem).strip("-")
    return f"{clean or 'image'}-no-bg.png"


@router.post("/remove-background")
async def remove_background_endpoint(file: UploadFile = File(...)) -> Response:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 20 MB or smaller.")
    if not data:
        raise HTTPException(status_code=400, detail="Choose an image file.")
    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Choose an image file.")
    try:
        result = await run_in_threadpool(remove_background, data)
    except ImageTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except InvalidImageError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Background removal failed.") from exc
    return Response(
        content=result,
        media_type="image/png",
        headers={"Content-Disposition": f'attachment; filename="{download_name(file.filename)}"'},
    )
