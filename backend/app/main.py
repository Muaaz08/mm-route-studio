from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import background_removal

app = FastAPI(title="Meter Mark tools API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4321", "http://127.0.0.1:4321"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
app.include_router(background_removal.router)


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
