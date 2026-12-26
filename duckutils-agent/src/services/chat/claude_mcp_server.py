"""The tools of the chat, served to a Claude agent over MCP (streamable HTTP, mounted at /mcp).

A Claude agent has none of the chat's tools by itself. This server gives it the same ones,
made by the same builder as for the normal model. A call is for the conversation named in the
token of the request, and only while a message of that conversation is being answered: the call then
uses that run's emit, documents, memory and browser, so files, documents and browser requests reach
the user as they do for the normal model.
"""

from mcp import types
from mcp.server.lowlevel import Server
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.types import Receive, Scope, Send

from src.agents.common.progress import get_emit
from src.agents.common.tool_loop import call_tool, is_private
from src.core.config import Settings
from src.core.events import EventType
from src.core.logging import get_logger
from src.services.chat.chat_tools import MCP_SERVER_NAME, ChatToolBuilder
from src.services.chat.claude_headless_chat_service import ClaudeHeadlessChatService
from src.services.chat.mcp_token import conversation_of

logger = get_logger(__name__)

_BEARER = "bearer "
_DEFAULT_TOOL_TIMEOUT_SECONDS = 30
_RESULT_PREVIEW = 500
_NO_RUN_MESSAGE = (
    "No chat message is being answered for this conversation, so no tool can run now. "
    "Use tools only while you answer a message of the user."
)
_NOT_IN_RUN_MESSAGE = "This tool is not available for this message (for example: no document is open, or no PDF is attached)."


class ClaudeMcpServer:
    """Call from outside: `app` (the ASGI app to mount) and `session_manager` (run it in the lifespan)."""

    def __init__(
        self,
        settings: Settings,
        claude: ClaudeHeadlessChatService,
        builder: ChatToolBuilder,
    ):
        self._settings = settings
        self._claude = claude
        self._builder = builder

        self._server = Server(MCP_SERVER_NAME)
        self._server.list_tools()(self._list_tools)
        self._server.call_tool(validate_input=True)(self._call_tool)

        # each request stands alone: the token names the conversation, no session is kept
        self.session_manager = StreamableHTTPSessionManager(
            app=self._server,
            json_response=True,
            stateless=True,
        )

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        """The ASGI app: refuses a request whose token is not valid, hands the rest to MCP."""
        if scope["type"] != "http" or self._conversation_id(Request(scope)) is None:
            await PlainTextResponse("invalid token", status_code=401)(scope, receive, send)
            return

        await self.session_manager.handle_request(scope, receive, send)

    def _conversation_id(self, request: Request) -> str | None:
        header = request.headers.get("authorization", "")
        if not header.lower().startswith(_BEARER):
            return None

        return conversation_of(self._settings.herdr_mcp_secret, header[len(_BEARER) :].strip())

    async def _list_tools(self) -> list[types.Tool]:
        return [
            types.Tool(
                name=tool.name,
                description=tool.description,
                inputSchema=tool.args_schema.model_json_schema(),
            )
            for tool in self._builder.catalogue()
        ]

    async def _call_tool(self, name: str, arguments: dict) -> types.CallToolResult:
        request = self._server.request_context.request
        conversation_id = self._conversation_id(request) if request is not None else None
        run = self._claude.active_run(conversation_id) if conversation_id else None
        if run is None:
            return self._error(_NO_RUN_MESSAGE)

        tool = next((tool for tool in run.built.tools if tool.name == name), None)
        if tool is None:
            return self._error(_NOT_IN_RUN_MESSAGE)

        if name.startswith("browser_"):
            run.browser_calls += 1

        # the same events as the loop of the normal model, so the user sees the tool at work
        config = run.built.config
        emit = get_emit(config)
        shows_events = not is_private(tool)
        if shows_events:
            emit(EventType.TOOL_CALL, step_id=run.step_id, tool=name, args=arguments)

        timeout = float(
            (config.get("configurable") or {}).get("tool_timeout", _DEFAULT_TOOL_TIMEOUT_SECONDS)
        )
        output, ok, images = await call_tool(tool, name, arguments, timeout)
        if shows_events:
            emit(
                EventType.TOOL_RESULT,
                step_id=run.step_id,
                tool=name,
                ok=ok,
                result=output[:_RESULT_PREVIEW],
            )

        # a tool that asks the user ends the reply: the answer comes with the next message
        if ok and (tool.metadata or {}).get("ends_turn"):
            run.ended_turn = True

        content: list[types.TextContent | types.ImageContent] = [
            types.TextContent(type="text", text=output)
        ]
        content += [
            types.ImageContent(type="image", data=image["data"], mimeType=image["media_type"])
            for image in images
        ]

        return types.CallToolResult(content=content, isError=not ok)

    @staticmethod
    def _error(message: str) -> types.CallToolResult:
        return types.CallToolResult(
            content=[types.TextContent(type="text", text=message)], isError=True
        )
