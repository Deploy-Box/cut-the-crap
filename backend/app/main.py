import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.routing import Route
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.config.database import close_pool, get_pool
from app.config.settings import get_settings
from app.middleware.error_handler import (
    AppError,
    app_error_handler,
    generic_error_handler,
)
from app.routes.auth import router as auth_router
from app.routes.billing import router as billing_router
from app.routes.chatgpt import router as chatgpt_router
from app.routes.feedback import router as feedback_router
from app.routes.folders import router as folders_router
from app.routes.meal_plan import router as meal_plan_router
from app.routes.recipes import router as recipes_router
from app.utils.logger import logger


# ── lifespan ─────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup / shutdown events."""
    settings = get_settings()
    logger.info("🚀 Server starting on port %s", settings.port)
    logger.info("📝 Environment: %s", settings.environment)

    # Eagerly create the DB pool so we fail fast if the DB is unreachable
    await get_pool()

    try:
        if mcp_app is not None:
            async with mcp_app.router.lifespan_context(mcp_app):
                yield
        else:
            yield
    finally:
        await close_pool()
        logger.info("Server shut down")


# ── app factory ──────────────────────────────────────────────────────

settings = get_settings()
mcp_app = None
if settings.mcp_enabled:
    from app.mcp_server import create_app as create_mcp_app

    mcp_app = create_mcp_app()

limiter = Limiter(key_func=get_remote_address, default_limits=[])

app = FastAPI(
    title="Cut The Crap API",
    version="1.0.0",
    description="Recipe extraction API – paste a URL, get back a clean recipe",
    lifespan=lifespan,
    redirect_slashes=False,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

if not settings.platform_managed_cors:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials="*" not in settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# Exception handlers
app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(Exception, generic_error_handler)


# ── request logging ──────────────────────────────────────────────────


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.time()
    response = await call_next(request)
    duration_ms = (time.time() - start) * 1000
    logger.info(
        "%s %s — %d (%.0fms)",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


@app.middleware("http")
async def restrict_functions_preview(request: Request, call_next):
    if settings.functions_preview_mode and (
        request.method != "GET" or request.url.path not in {"/api/health", "/api/v1/status"}
    ):
        return JSONResponse(
            status_code=503,
            content={"error": "API is not available during deployment verification"},
        )
    return await call_next(request)


# ── health check ─────────────────────────────────────────────────────


@app.get("/api/health")
async def health():
    try:
        pool = await get_pool()
        await pool.fetchval("SELECT 1")
        return {
            "status": "healthy",
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "database": "connected",
        }
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "status": "unhealthy",
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "error": "Database connection failed",
            },
        )


# ── status ───────────────────────────────────────────────────────────


@app.get("/.well-known/openai-apps-challenge", include_in_schema=False)
async def openai_apps_challenge():
    if not settings.openai_apps_challenge_token:
        raise HTTPException(status_code=404)
    return PlainTextResponse(
        settings.openai_apps_challenge_token,
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/v1/status")
async def status():
    return {
        "message": "Cut The Crap API is running",
        "version": "1.0.0",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


# ── routes ───────────────────────────────────────────────────────────

API_PREFIX = "/api/v1"
app.include_router(auth_router, prefix=API_PREFIX)
app.include_router(billing_router, prefix=API_PREFIX)
app.include_router(chatgpt_router, prefix=API_PREFIX)
app.include_router(feedback_router, prefix=API_PREFIX)
app.include_router(folders_router, prefix=API_PREFIX)
app.include_router(meal_plan_router, prefix=API_PREFIX)
app.include_router(recipes_router, prefix=API_PREFIX)

if mcp_app is not None:
    app.router.routes.extend([
        Route("/mcp", mcp_app, methods=["GET", "POST", "DELETE"]),
        Route("/.well-known/oauth-protected-resource/mcp", mcp_app, methods=["GET"]),
    ])


# ── 404 catch-all ────────────────────────────────────────────────────
# FastAPI already returns a 404 for unmatched routes, but we customise
# the body to match the original Node API shape.


@app.exception_handler(404)
async def not_found(request: Request, _exc):
    return JSONResponse(
        status_code=404,
        content={
            "error": "Not Found",
            "message": f"Route {request.method} {request.url.path} not found",
        },
    )
