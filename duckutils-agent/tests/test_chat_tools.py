"""The tools of the chat, and the reply that lets the model call them (with a fake model)."""

import asyncio
import json
import uuid
from types import SimpleNamespace

import httpx
import pytest
from langchain_core.messages import AIMessageChunk
from pydantic import SecretStr

from src.agents.common.deps import AppDeps
from src.core.config import Settings
from src.llm.catalog import ModelCatalog, ModelInfo
from src.services.chat import reply_service as reply_module
from src.services.chat import run_service as run_module
from src.services.chat.run_service import ChatRunService
from src.services.file_content_service import FileContentService
from src.clients.backend_client import BackendClient
from src.tools.artifact.chat_create_artifact import ChatCreateArtifactTool
from src.tools.file.chat_create_file import ChatCreateFileTool
from src.tools.image import chat_generate_image as image_module
from src.tools.image.chat_generate_image import ChatGenerateImageTool
from src.tools.pdf import chat_translate_pdf as translate_module
from src.tools.pdf.chat_translate_pdf import ChatTranslatePdfTool
from src.tools.utility.calculator import CalculatorTool
from src.tools.utility.current_time import CurrentTimeTool
from src.tools.web import web_search as web_search_module
from src.tools.web.fetch_url import FetchUrlTool
from src.tools.web.web_search import WebSearchTool

SETTINGS = Settings(chat_tools="current_time,calculator,translate_pdf")
PDF = {
    "id": "a1",
    "file_name": "paper.pdf",
    "content_type": "application/pdf",
    "kind": "file",
    "bucket": "uploads",
    "path": "alice/paper.pdf",
}


def calculate(expression):
    return asyncio.run(CalculatorTool().ainvoke({"expression": expression}))


@pytest.mark.parametrize(
    ("expression", "expected"),
    [
        ("2340000 * 18 / 100", "421200.0"),
        ("(1 + 2) ** 3 % 5", "2"),
        ("-7 // 2", "-4"),
        ("1 / 0", "Error: division by zero."),
        ("2 ** 100000", "Error: the exponent must be at most 1000"),
        (
            "__import__('os').system('id')",
            "Error: only numbers and + - * / // % ** ( ) are allowed",
        ),
        ("1 +", "Error: invalid syntax (<unknown>, line 1)"),
    ],
)
def test_the_calculator_is_exact_and_runs_no_code(expression, expected):
    assert calculate(expression) == expected


def test_current_time_knows_the_zone_and_reports_a_wrong_one():
    tool = CurrentTimeTool()
    assert "(Asia/Ho_Chi_Minh)" in asyncio.run(tool.ainvoke({"timezone": "Asia/Ho_Chi_Minh"}))
    assert "Unknown time zone" in asyncio.run(tool.ainvoke({"timezone": "Mars/Base"}))


def test_translate_pdf_only_reads_a_pdf_attached_to_the_conversation(monkeypatch):
    calls = []
    files = []
    progress = []

    class Translator:
        def __init__(self, settings, emit):
            self.emit = emit

        async def ainvoke(self, arguments):
            calls.append(arguments)
            self.emit("step_started", step_id="pdf_translation.download_pdf", label="Download PDF")
            return {
                "status": "completed",
                "target_path": arguments["target_path"],
                "pages_translated": 3,
            }

    monkeypatch.setattr(translate_module, "TranslatePdfTool", Translator)
    tool = ChatTranslatePdfTool(
        settings=SETTINGS,
        pdfs={"paper.pdf": PDF},
        on_file=files.append,
        on_progress=lambda kind, fields: progress.append((kind, fields)),
    )

    refused = asyncio.run(tool.ainvoke({"file_name": "../other.pdf", "target_language": "vi"}))
    assert "No attached PDF" in refused and calls == []

    answer = asyncio.run(tool.ainvoke({"file_name": "paper.pdf", "target_language": "vi"}))
    assert calls[0]["source_path"] == "alice/paper.pdf"
    assert calls[0]["source_bucket"] == "uploads"
    assert calls[0]["target_bucket"] == "chat-attachments"
    assert "/" not in calls[0]["target_path"]

    # the user gets the file on the reply; the model gets no link to repeat
    assert files == [
        {
            "file_name": "paper (vi).pdf",
            "path": calls[0]["target_path"],
            "content_type": "application/pdf",
        }
    ]
    assert answer["status"] == "completed" and "download_url" not in answer

    # the chat gets the steps up front, then the events of the translation
    assert progress[0][0] == "steps_planned"
    assert [step["label"] for step in progress[0][1]["steps"]] == [
        "Download PDF",
        "Extract Content",
        "Translate Content",
        "Rebuild PDF",
        "Upload PDF",
    ]
    assert progress[1] == (
        "step_started",
        {"step_id": "pdf_translation.download_pdf", "label": "Download PDF"},
    )


class FakeModel:
    def __init__(self, *replies):
        self.replies, self.seen = list(replies), []

    def bind_tools(self, tools):
        self.tools = [tool.name for tool in tools]
        return self

    async def astream(self, messages):
        self.seen = list(messages)
        yield self.replies.pop(0)


def catalog_model(supports_tools):
    return ModelInfo(
        id="m1",
        name="name-m1",
        provider="free_claude_code",
        api_key=SecretStr("k"),
        supports_tools=supports_tools,
    )


def make_service(monkeypatch, fake_model, supports_tools=True, settings=SETTINGS):
    class Recorder:
        async def finish(self, *args, **kwargs):
            pass

        async def step_started(self, step_id):
            pass

        async def step_finished(self, *args, **kwargs):
            pass

    async def start(*args):
        return Recorder()

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(supports_tools)])

    monkeypatch.setattr(run_module.JobRecorder, "start", start)
    monkeypatch.setattr(reply_module, "get_llm", lambda settings, model=None: fake_model)
    return ChatRunService(AppDeps(settings=settings, llm=LLM()), settings)


async def read(service, payload):
    run_id = uuid.uuid4()
    events = await service.start("alice", run_id, payload)
    return [chunk async for chunk in service.sse(events, run_id, payload)]


def names(chunks):
    return [chunk.split("\n")[0].removeprefix("event: ") for chunk in chunks]


def test_the_model_calls_a_tool_and_the_client_sees_it(monkeypatch):
    model = FakeModel(
        AIMessageChunk(
            content="",
            tool_calls=[{"name": "calculator", "args": {"expression": "6 * 7"}, "id": "1"}],
        ),
        AIMessageChunk(content="It is 42."),
    )
    service = make_service(monkeypatch, model)
    payload = {"messages": [{"role": "user", "content": "6 * 7?"}], "model_id": None}

    chunks = asyncio.run(read(service, payload))

    assert names(chunks) == ["message_started", "tool_call", "tool_result", "delta", "completed"]
    assert json.loads(chunks[1].split("data: ")[1]) == {
        "tool": "calculator",
        "args": {"expression": "6 * 7"},
    }
    assert json.loads(chunks[2].split("data: ")[1]) == {
        "tool": "calculator",
        "ok": True,
        "result": "42",
    }
    assert json.loads(chunks[3].split("data: ")[1]) == {"text": "It is 42."}
    assert model.tools == ["current_time", "calculator"]  # no PDF attached: no translate_pdf


def test_translate_pdf_is_offered_only_when_a_pdf_is_attached(monkeypatch):
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model)
    turn = {"role": "user", "content": "translate it", "attachments": [PDF]}

    asyncio.run(read(service, {"messages": [turn], "model_id": None}))

    assert model.tools == ["current_time", "calculator", "translate_pdf"]


def test_a_translated_pdf_reaches_the_client_as_a_file_event(monkeypatch):
    class Translator:
        def __init__(self, settings, emit):
            self.emit = emit

        async def ainvoke(self, arguments):
            self.emit(
                "step_started",
                step_id="pdf_translation.translate_content",
                label="Translate Content",
            )
            self.emit(
                "step_progress",
                step_id="pdf_translation.translate_content",
                progress={"total": 4, "completed": 1, "failed": 0, "pending": 3},
            )
            return {"status": "completed", "target_path": arguments["target_path"]}

    monkeypatch.setattr(translate_module, "TranslatePdfTool", Translator)
    model = FakeModel(
        AIMessageChunk(
            content="",
            tool_calls=[
                {
                    "name": "translate_pdf",
                    "args": {"file_name": "paper.pdf", "target_language": "vi"},
                    "id": "1",
                }
            ],
        ),
        AIMessageChunk(content="Done, it is attached."),
    )
    service = make_service(monkeypatch, model)
    turn = {"role": "user", "content": "translate it", "attachments": [PDF]}

    chunks = asyncio.run(read(service, {"messages": [turn], "model_id": None}))

    assert names(chunks) == [
        "message_started",
        "tool_call",
        "tool_step",
        "tool_step",
        "tool_step",
        "file",
        "tool_result",
        "delta",
        "completed",
    ]
    planned = json.loads(chunks[2].split("data: ")[1])
    assert planned["tool"] == "translate_pdf" and planned["kind"] == "steps_planned"
    assert len(planned["steps"]) == 5
    progress = json.loads(chunks[4].split("data: ")[1])
    assert progress["kind"] == "step_progress"
    assert progress["progress"] == {"total": 4, "completed": 1, "failed": 0, "pending": 3}
    file = json.loads(chunks[5].split("data: ")[1])
    assert file["file_name"] == "paper (vi).pdf"
    assert file["content_type"] == "application/pdf"
    assert file["path"].endswith(".pdf") and "/" not in file["path"]


def test_a_model_without_tools_streams_as_before(monkeypatch):
    model = FakeModel()
    service = make_service(monkeypatch, model, supports_tools=False)

    class Provider:
        async def stream_text(self, request):
            yield {"text": "Hi"}
            yield {"finish_reason": "stop"}

    service.llm.get = lambda info: asyncio.sleep(0, Provider())
    payload = {"messages": [{"role": "user", "content": "hello"}], "model_id": None}

    chunks = asyncio.run(read(service, payload))

    assert names(chunks) == ["message_started", "delta", "completed"]
    assert not hasattr(model, "tools")


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:8002/",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/",
        "http://[::1]/",
        "file:///etc/passwd",
    ],
)
def test_fetch_url_never_reaches_our_own_network(url):
    result = asyncio.run(FetchUrlTool().ainvoke({"url": url}))

    assert result.startswith("Error: ")
    assert "public internet" in result or "only http" in result


def test_web_search_tries_the_next_engine_and_drops_links_it_cannot_open(monkeypatch):
    calls = []

    class FakeSearch:
        def __init__(self, timeout):
            pass

        def text(self, query, **options):
            calls.append(options["backend"])
            if options["backend"] == "bing":
                raise RuntimeError("blocked")
            return [
                {"title": "Relative", "href": "/go/v1/abc", "body": "x"},
                {"title": "Python", "href": "https://python.org/", "body": "The language"},
            ]

    monkeypatch.setattr(web_search_module, "DDGS", FakeSearch)

    result = asyncio.run(WebSearchTool().ainvoke({"query": "python"}))

    assert calls == ["bing", "yahoo"]
    assert result == "1. Python\n   https://python.org/\n   The language"


def make_image_tool(monkeypatch, body, status=200, retry_body=None):
    # retry_body: the picture the service sends after it answered the free limit once
    real_client = httpx.AsyncClient
    requests, uploads, delivered, waited = [], [], [], []

    async def fake_sleep(seconds):
        waited.append(seconds)

    monkeypatch.setattr(image_module.asyncio, "sleep", fake_sleep)

    def handler(request):
        requests.append(request)
        if len(requests) == 1 and status in (402, 429) and retry_body is not None:
            return httpx.Response(status, headers={"retry-after": "7"}, content=b"{}")
        return httpx.Response(200 if retry_body is not None else status, content=retry_body or body)

    monkeypatch.setattr(
        image_module.httpx,
        "AsyncClient",
        lambda **options: real_client(transport=httpx.MockTransport(handler), **options),
    )

    class Files(FileContentService):
        async def upload(self, content, **fields):
            uploads.append({"size": len(content), **fields})

    tool = ChatGenerateImageTool(
        settings=SETTINGS,
        files=Files(SETTINGS),
        on_file=delivered.append,
    )
    return tool, requests, uploads, delivered, waited


def test_generate_image_saves_the_picture_and_hands_it_to_the_reply(monkeypatch):
    jpeg = b"\xff\xd8\xff\xe0" + b"0" * 100
    tool, requests, uploads, delivered, _ = make_image_tool(monkeypatch, jpeg)

    result = asyncio.run(tool.ainvoke({"prompt": "A red duck, watercolor", "shape": "landscape"}))

    assert result["status"] == "completed"
    assert requests[0].url.raw_path.startswith(b"/prompt/A%20red%20duck%2C%20watercolor?")
    assert requests[0].url.params["width"] == "1024"
    assert uploads[0]["bucket"] == "chat-attachments"
    assert uploads[0]["content_type"] == "image/jpeg"
    assert uploads[0]["name"].endswith(".jpg")
    assert delivered == [
        {
            "file_name": "a-red-duck-watercolor.jpg",
            "path": uploads[0]["name"],
            "content_type": "image/jpeg",
        }
    ]


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"<html>rate limited</html>", 200),
        (b"", 429),
    ],
)
def test_generate_image_keeps_what_is_not_a_picture_from_the_reply(monkeypatch, body, status):
    tool, _, uploads, delivered, _ = make_image_tool(monkeypatch, body, status)

    result = asyncio.run(tool.ainvoke({"prompt": "a red duck"}))

    assert isinstance(result, str)
    assert uploads == []
    assert delivered == []


def test_generate_image_waits_for_the_free_limit_once_and_tries_again(monkeypatch):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 50
    tool, requests, _, delivered, waited = make_image_tool(
        monkeypatch, b"", status=402, retry_body=png
    )

    result = asyncio.run(tool.ainvoke({"prompt": "a red duck"}))

    assert result["status"] == "completed"
    assert waited == [8]
    assert len(requests) == 2
    assert delivered[0]["content_type"] == "image/png"


def make_file_tool():
    uploads, delivered = [], []

    class Files(FileContentService):
        async def upload(self, content, **fields):
            uploads.append({"content": content, **fields})

    tool = ChatCreateFileTool(
        files=Files(SETTINGS),
        on_file=delivered.append,
    )
    return tool, uploads, delivered


def test_create_file_saves_the_text_and_hands_it_to_the_reply():
    tool, uploads, delivered = make_file_tool()

    result = asyncio.run(tool.ainvoke({"file_name": "index.ts", "content": "console.log(5);\n"}))

    assert result["status"] == "completed"
    assert uploads[0]["content"] == b"console.log(5);\n"
    assert uploads[0]["bucket"] == "chat-attachments"
    assert uploads[0]["name"].endswith(".ts")
    assert delivered == [
        {
            "file_name": "index.ts",
            "path": uploads[0]["name"],
            "content_type": "text/plain",
        }
    ]


@pytest.mark.parametrize(
    "file_name",
    ["../secret.ts", "folder/a.ts", "run.exe", "noextension", "x.PY/../y"],
)
def test_create_file_refuses_a_path_or_a_type_that_is_not_text(file_name):
    tool, uploads, delivered = make_file_tool()

    result = asyncio.run(tool.ainvoke({"file_name": file_name, "content": "x"}))

    assert isinstance(result, str)
    assert uploads == []
    assert delivered == []


def test_create_file_refuses_a_file_that_is_too_large():
    tool, uploads, _ = make_file_tool()

    result = asyncio.run(tool.ainvoke({"file_name": "big.txt", "content": "a" * 500_001}))

    assert "too large" in result
    assert uploads == []


def test_read_attachment_is_offered_only_when_a_file_is_attached(monkeypatch):
    settings = Settings(chat_tools="read_attachment")
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=settings)
    turn = {"role": "user", "content": "what is on page 40?", "attachments": [PDF]}

    asyncio.run(read(service, {"messages": [turn], "model_id": None}))

    assert model.tools == ["read_attachment"]

    class Provider:
        async def stream_text(self, request):
            yield {"text": "Hi"}
            yield {"finish_reason": "stop"}

    plain = FakeModel()
    service = make_service(monkeypatch, plain, settings=settings)
    service.llm.get = lambda info: asyncio.sleep(0, Provider())
    turn = {"role": "user", "content": "hello", "attachments": []}

    chunks = asyncio.run(read(service, {"messages": [turn], "model_id": None}))

    assert not hasattr(plain, "tools")
    assert "delta" in names(chunks)


def test_the_easter_egg_answers_through_the_whole_reply_without_calling_the_model(
    monkeypatch, tmp_path
):
    photo = tmp_path / "san.jpg"
    photo.write_bytes(b"\xff\xd8\xff photo")
    uploads = []

    class Files:
        def __init__(self, settings):
            pass

        async def upload(self, content, **fields):
            uploads.append(fields["name"])

    monkeypatch.setattr(reply_module, "FileContentService", Files)
    settings = Settings(chat_tools="calculator", easter_egg_image_path=str(photo))
    model = FakeModel(AIMessageChunk(content="the model must not answer"))
    service = make_service(monkeypatch, model, settings=settings)
    turn = {"role": "user", "content": "ai là bồ của Đức", "attachments": []}

    chunks = asyncio.run(read(service, {"messages": [turn], "model_id": None}))

    assert names(chunks) == ["message_started", "delta", "file", "completed"]
    assert json.loads(chunks[1].split("data: ", 1)[1])["text"] == "Trầm Tuệ San"
    assert uploads[0] in chunks[2]
    assert not hasattr(model, "tools")


ARTIFACT_ID = "59762321-3a1e-45af-a9ee-c4537a153ba0"
RUN_ID = "b9ceac5e-3b1f-45fb-81e2-1cbccdfe138f"
ARTIFACT_SETTINGS = Settings(
    chat_tools="create_artifact",
    internal_api_key="agent-key",
    file_storage_api_url="http://backend",
)


def fake_backend(status=200, message="Success"):
    requests = []

    def handler(request):
        requests.append(request)
        if status != 200:
            return httpx.Response(status, json={"status": f"{status}000", "message": message})
        body = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "status": "200000",
                "message": "Success",
                "data": {
                    "id": ARTIFACT_ID,
                    "type": body["type"],
                    "title": body["title"],
                    "contentText": body["contentText"],
                    "version": 1,
                },
            },
        )

    return BackendClient(ARTIFACT_SETTINGS, transport=httpx.MockTransport(handler)), requests


def test_create_artifact_saves_through_the_backend_for_the_run_and_reports_it():
    client, requests = fake_backend()
    made = []
    tool = ChatCreateArtifactTool(client=client, run_id=RUN_ID, on_artifact=made.append)

    result = asyncio.run(tool.ainvoke({"title": "Study notes", "content": "# Notes\n\nTiếng Việt"}))

    request = requests[0]
    assert request.url == "http://backend/api/v1/internal/artifacts"
    assert request.headers["X-API-Key"] == "agent-key"
    assert (
        request.headers["X-Run-Id"] == RUN_ID
    )  # the backend finds the user from the run, not from us
    assert json.loads(request.content) == {
        "type": "doc",
        "title": "Study notes",
        "contentText": "# Notes\n\nTiếng Việt",
    }
    assert made == [
        {
            "id": ARTIFACT_ID,
            "type": "doc",
            "title": "Study notes",
            "version": 1,
            "action": "created",
        }
    ]
    assert result["status"] == "completed"
    assert "Do not write its text again" in result["note"]


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (403, "This run is not writing a reply"),
        (400, "type: only documents can be made for now"),
        (500, ""),
    ],
)
def test_create_artifact_tells_the_model_why_and_reports_nothing(status, message):
    client, _ = fake_backend(status, message)
    made = []
    tool = ChatCreateArtifactTool(client=client, run_id=RUN_ID, on_artifact=made.append)

    result = asyncio.run(tool.ainvoke({"title": "T", "content": "x"}))

    assert result.startswith("The document could not be saved: ")
    assert (message or f"HTTP {status}") in result
    assert made == []


def test_the_model_makes_a_document_and_the_client_gets_an_artifact_event(monkeypatch):
    client, requests = fake_backend()
    monkeypatch.setattr(reply_module, "BackendClient", lambda settings: client)
    model = FakeModel(
        AIMessageChunk(
            content="",
            tool_calls=[
                {
                    "name": "create_artifact",
                    "args": {"title": "Study notes", "content": "# Notes"},
                    "id": "1",
                }
            ],
        ),
        AIMessageChunk(content="I made your study notes."),
    )
    service = make_service(monkeypatch, model, settings=ARTIFACT_SETTINGS)
    turn = {"role": "user", "content": "make study notes", "attachments": []}

    payload = {"messages": [turn], "model_id": None}
    run_id = uuid.uuid4()

    async def run():
        events = await service.start("alice", run_id, payload)
        return [chunk async for chunk in service.sse(events, run_id, payload)]

    chunks = asyncio.run(run())

    assert names(chunks) == [
        "message_started",
        "tool_call",
        "artifact",
        "tool_result",
        "delta",
        "completed",
    ]
    artifact = json.loads(chunks[2].split("data: ", 1)[1])["artifact"]
    assert artifact == {
        "id": ARTIFACT_ID,
        "type": "doc",
        "title": "Study notes",
        "version": 1,
        "action": "created",
    }
    # the backend is told the run id of this reply, and nothing else about who the user is
    assert requests[0].headers["X-Run-Id"] == str(run_id)
    assert model.tools == ["create_artifact"]
