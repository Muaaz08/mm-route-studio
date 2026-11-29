# Plan: Python tool backend + studio tool rail

## 1. Python backend (`backend/`, uv-managed)

- Add `backend/pyproject.toml` (Python >=3.11,<3.14; `fastapi`, `uvicorn[standard]`, `python-multipart`, `pillow`, `rembg`, explicit `onnxruntime`; dev: `pytest`, `httpx2`), generate `uv.lock`, pin Python 3.13 with `uv python pin`.
- Add `backend/app/main.py` with `GET /api/health` and `POST /api/remove-background`: multipart file validation via Pillow, size limit, structured JSON errors, lazy cached `rembg.new_session("u2net")`, `run_in_threadpool`, PNG `Response` with download filename. First run downloads U2Net (~176 MB) to `~/.u2net`.
- Organize `app/routers/` and `app/services/` so future tools can be added cleanly.
- Add `backend/tests/` with TestClient tests; monkeypatch rembg so no model download is needed.
- Add `"backend": "uv run --directory backend uvicorn app.main:app --reload --port 8001"` to `package.json`.
- Ignore `.venv/`, `__pycache__/`, `.pytest_cache/`; document startup in `README.md` and `AGENTS.md`.

## 2. Studio UI

- `src/pages/index.astro`: add a slim left tool rail with `GPX2Route3D` and `backgroundRemoval` buttons (icons by default, labels when expanded, `aria-expanded`/`aria-current`, optional `localStorage` persistence).
- Wrap the existing stage + sidebar in a `data-tool-view="GPX2Route3D"` container. Add a hidden `backgroundRemoval` view with image picker/drop zone, checkerboard preview, status, and Download PNG button. Switching tools swaps views without reload.
- `public/style.css`: rail/preview styles plus responsive behavior (rail overlays content below 860px).
- New `public/tool-panel.js`: upload via `FormData` to `/api/remove-background`, preview object URLs, download, errors, and rail/tool switching. Keep existing GPX logic untouched.

## 3. Integration and verification

- `astro.config.mjs`: `vite.server.proxy` maps `/api` to `http://127.0.0.1:8001` in dev. Production static builds would need an external reverse proxy (out of scope).
- Verify: `uv sync && uv run pytest`, start backend and `astro dev --background`, check `/api/health`, browser-test rail collapse/expand, tool switch, and transparent PNG download, then `npm run build`.
- Do not commit unless requested.
