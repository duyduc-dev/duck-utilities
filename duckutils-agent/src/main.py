"""Main entry point for DuckUtils Agent"""
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.api.router import api_router
from src.core.config import get_settings
from src.core.exceptions import AppError
from src.core.logging import setup_logging
from src.db.session import close_db, init_db
from src.orchestrator.graph import build_orchestrator
from src.services.chat_service import ChatService
from src.agents.common.deps import AppDeps
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager"""
    setup_logging(settings.log_level)

    # Initialize database
    try:
        await init_db()
        print(f"Database initialized: {settings.database_url}")
    except Exception as e:
        print(f"Warning: Could not initialize database: {e}")

    # Create Postgres checkpointer
    async with AsyncPostgresSaver.from_conn_string(settings.database_url.replace("postgresql+asyncpg", "postgresql")) as checkpointer:
        await checkpointer.setup()

        # Build the LangGraph orchestrator with deps and checkpointer
        deps = AppDeps(settings=settings)
        graph = build_orchestrator(deps=deps, checkpointer=checkpointer)

        # Create chat service
        chat_service = ChatService(graph, settings)
        app.state.settings = settings
        app.state.chat_service = chat_service

        print(f"Service ready (env={settings.app_env})")
        try:
            yield
        finally:
            await chat_service.shutdown()
            await close_db()

    # Create chat service
    chat_service = ChatService(graph, settings)
    app.state.settings = settings
    app.state.chat_service = chat_service

    print(f"Service ready (env={settings.app_env})")
    try:
        yield
    finally:
        await chat_service.shutdown()
        await close_db()


def create_app() -> FastAPI:
    """Create FastAPI application"""
    app = FastAPI(
        title="DuckUtils Agent",
        description="Python AI Agent for DuckUtils",
        version="0.1.0",
        lifespan=lifespan,
    )

    # CORS
    origins = settings.cors_origins_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials="*" not in origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Exception handler
    @app.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": exc.code, "detail": exc.message, "details": exc.details},
        )

    # Include routers
    app.include_router(api_router, prefix=settings.api_prefix)

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
    )