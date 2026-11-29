# Meter Mark route studio

Astro studio with two tools: `GPX2Route3D` (browser-only GPX-to-3D route workflow) and `backgroundRemoval` (Python/rembg API). New tools can be added to the left tool rail and to the backend routers.

## Project structure

```text
.
├── public/                 # style.css, script.js, tool-panel.js
├── src/pages/index.astro   # studio page
├── backend/                # uv-managed FastAPI tools API
├── shared/PLAN.md          # implementation plan
└── package.json
```

## Setup

```sh
npm install
cd backend && uv sync && cd ..
```

For a pip-based backend install, use `python -m pip install -r backend/requirements.txt` instead of `uv sync`.

## Development

Run both servers with one command:

```sh
npm run dev:all   # Astro on http://localhost:4321, FastAPI on http://127.0.0.1:8000
```

Or run them in separate terminals:

```sh
npm run backend   # FastAPI on http://127.0.0.1:8000
npm run dev       # Astro on http://localhost:4321, proxies /api
```

Press Ctrl-C to stop both servers started by `npm run dev:all`. Open http://localhost:4321. The first background removal downloads the U2Net model (~176 MB) to `~/.u2net`.

## Tests and build

```sh
uv run --directory backend pytest -q
npm run build
```

## Benchmark

Compare local rembg models on generated images with exact masks:

```sh
uv run --directory backend python benchmarks/run.py
```

`metrics.csv`, `report.md`, and `contact-sheet.png` are written to `benchmark-output/`. Use `--models ...` to select models or `--images DIR --masks DIR` to supply your own data. The first run downloads each selected model.

The `/api` proxy is a dev-server feature. For production, serve `dist/` behind a reverse proxy that forwards `/api` to the Python backend.

See https://docs.astro.build for Astro documentation.
