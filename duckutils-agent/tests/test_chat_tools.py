"""The tools of the chat, and the reply that lets the model call them (with a fake model)."""

import asyncio
import json
import uuid
from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessageChunk
from pydantic import SecretStr

from src.agents.common.deps import AppDeps
from src.core.config import Settings
from src.llm.catalog import ModelCatalog, ModelInfo
from src.services.chat import reply_service as reply_module
from src.services.chat import run_service as run_module
from src.services.chat.run_service import ChatRunService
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
        ("__import__('os').system('id')", "Error: only numbers and + - * / // % ** ( ) are allowed"),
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
    assert progress[1] == ("step_started", {"step_id": "pdf_translation.download_pdf", "label": "Download PDF"})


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


def make_service(monkeypatch, fake_model, supports_tools=True):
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
    return ChatRunService(AppDeps(settings=SETTINGS, llm=LLM()), SETTINGS)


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
            self.emit("step_started", step_id="pdf_translation.translate_content", label="Translate Content")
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
