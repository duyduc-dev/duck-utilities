"""Main entry point for DuckAI Agent"""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from src.agents.common.deps import AppDeps
from src.api.router import api_router
from src.core.config import get_settings
from src.core.exceptions import AppError
from src.core.logging import get_logger, setup_logging
from src.db.checkpointer import open_checkpointer
from src.db.session import close_db
from src.llm import LLMFactory
from src.orchestrator.graph import build_orchestrator
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.chat_tools import ChatToolBuilder
from src.services.chat.claude_headless_chat_service import ClaudeHeadlessChatService
from src.services.chat.claude_mcp_server import ClaudeMcpServer
from src.services.chat.reply_service import ChatReplyService
from src.services.chat.run_service import ChatRunService
from src.services.chat_service import ChatService
from src.services.feature_flag_service import FeatureFlagService
from src.services.file_content_service import FileContentService

settings = get_settings()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager"""
    setup_logging(settings.log_level)

    # Postgres checkpointer on a pool; its tables are set up once, here
    async with open_checkpointer(settings.database_url_sync) as checkpointer:
        # Build the LangGraph orchestrator with deps and checkpointer
        llm = LLMFactory(
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.llm_client_max_retries,
        )
        # one for the chat agent, the model list and the MCP server: the run being answered is kept here
        claude = app.state.claude
        mcp_server = app.state.mcp_server
        deps = AppDeps(
            settings=settings,
            llm=llm,
            claude=claude,
        )
        graph = build_orchestrator(deps=deps, checkpointer=checkpointer)

        # Create chat service
        chat_service = ChatService(graph, settings)
        app.state.settings = settings
        app.state.chat_service = chat_service
        app.state.chat_run_service = ChatRunService(deps, settings)
        # no settings: it lists models and makes titles; the flags and the Claude agent are for the model list
        app.state.chat_reply_service = ChatReplyService(
            llm,
            flags=FeatureFlagService(settings),
            claude=claude,
        )

        logger.info("service_ready", env=settings.app_env)
        try:
            async with mcp_server.session_manager.run():
                yield
        finally:
            await chat_service.shutdown()
            await app.state.chat_run_service.shutdown()
            await llm.close_all()
            await close_db()


def create_app() -> FastAPI:
    """Create FastAPI application"""
    app = FastAPI(
        title="DuckAI Agent",
        description="Python AI Agent for DuckAI",
        version="0.1.0",
        lifespan=lifespan,
    )

    # the Claude agents reach the tools of the chat here; the token of each request is checked there
    claude = ClaudeHeadlessChatService(settings)
    tool_builder = ChatToolBuilder(
        settings,
        settings.chat_tool_names,
        ChatAttachmentReader(FileContentService(settings)),
    )
    app.state.claude = claude
    app.state.mcp_server = ClaudeMcpServer(settings, claude, tool_builder)
    app.mount("/mcp", app.state.mcp_server.app)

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
            content={
                "error": exc.code,
                "detail": exc.message,
                "details": exc.details,
            },
        )

    # Include routers
    app.include_router(api_router, prefix=settings.api_prefix)

    # Manual test page; not served in production
    if settings.app_env != "prod":

        @app.get("/demo", include_in_schema=False)
        async def demo():
            return FileResponse(Path(__file__).parent / "static" / "demo.html")

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "src.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
    )
