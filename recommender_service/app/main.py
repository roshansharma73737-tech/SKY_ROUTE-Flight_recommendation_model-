import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.db import check_db, engine
from app.ML.model_registry import registry
from app.routers import assistant, flights, prices, recommendations
from app.task import scheduler

logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("skyroute")


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_db()
    registry.load_all()
    if settings.scheduler_enabled:
        scheduler.start()
    log.info("SkyRoute recommender ready (%s)", settings.app_env)
    yield
    scheduler.shutdown()
    engine.dispose()


app = FastAPI(
    title="SkyRoute Recommender",
    version="1.0.0",
    description="Internal service: flight search, ranking, price and delay prediction, assistant. Called only by the Express backend.",
    lifespan=lifespan,
    # The interactive docs are for development only
    docs_url=None if settings.is_prod else "/docs",
    redoc_url=None,
    openapi_url=None if settings.is_prod else "/openapi.json",
)
app.add_middleware(GZipMiddleware, minimum_size=1000)

app.include_router(flights.router)
app.include_router(recommendations.router)
app.include_router(prices.router)
app.include_router(assistant.router)


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.get("/health/ready", tags=["health"])
def ready():
    try:
        check_db()
    except Exception:
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ready", "models": {name: info["loaded"] for name, info in registry.status().items()}}


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})