"""Runs go on without a listener, and their record tells steps and pages."""

import asyncio
import json
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx
import pytest

from src.agents.pdf_translation.models import PdfTranslationPayload
from src.api.schemas import ChatRequest, RunRecord
from src.clients.backend_client import BackendClient
from src.core.events import WebhookEventType
from src.models import JobStatus
from src.repositories.run_repository import StoredRun
from src.services import chat_service
from src.services.run_record_service import RunRecordService

NOW = datetime(2026, 1, 1, tzinfo=timezone.utc)
PAYLOAD = {
    "local_path": "a.pdf",
    "target_language": "vi",
    "target_bucket": "o",
    "target_path": "a.pdf",
}


def settings(**overrides):
    values = {
        "tool_timeout_seconds": 1,
        "internal_api_key": "secret",
        "run_webhook_url": "",
        "run_webhook_heartbeat_seconds": 60,
    }
    return SimpleNamespace(**{**values, **overrides})


class Recorder:
    def __init__(self):
        self.finished = []

    async def finish(self, status, result=None, error=None):
        self.finished.append((status, error))


class Graph:
    def __init__(self, fail=False):
        self.release, self.fail = asyncio.Event(), fail

    async def ainvoke(self, state, config):
        self.emit = config["configurable"]["emit"]
        await self.release.wait()
        if self.fail:
            raise RuntimeError("model is down")

    async def aget_state(self, config):
        return SimpleNamespace(values={"results": {}})


def run_service(monkeypatch, scenario, fail=False):
    recorder = Recorder()

    async def start(*args):
        return recorder

    monkeypatch.setattr(chat_service.JobRecorder, "start", start)

    async def main():
        graph = Graph(fail)
        service = chat_service.ChatService(graph, settings())
        request = ChatRequest(
            thread_id="t1",
            workflow="pdf_translation",
            payload=PAYLOAD,
        )
        ctx = await service.start("alice", request)
        await scenario(service, graph, ctx)

    asyncio.run(main())
    return recorder


def test_closing_the_stream_does_not_stop_the_run(monkeypatch):
    async def scenario(service, graph, ctx):
        stream = service.sse(ctx)
        assert "run_started" in await anext(stream)
        await stream.aclose()
        graph.release.set()
        await ctx.task

    assert run_service(monkeypatch, scenario).finished == [(JobStatus.COMPLETED, None)]


def test_cancel_stops_the_run_only_for_its_owner(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0)  # let the task start
        assert not await service.cancel("bob", "t1")
        assert await service.cancel("alice", "t1")
        assert not await service.cancel("alice", "t1")

    assert run_service(monkeypatch, scenario).finished == [(JobStatus.CANCELLED, None)]


def test_a_failure_is_recorded_without_a_listener(monkeypatch):
    async def scenario(service, graph, ctx):
        graph.release.set()
        await ctx.task

    assert run_service(monkeypatch, scenario, fail=True).finished == [
        (JobStatus.FAILED, "model is down")
    ]


def stored(status, steps, pages=None):
    def row(**fields):
        return SimpleNamespace(
            updated_at=NOW,
            **fields,
        )

    job = row(
        id=uuid.uuid4(),
        thread_id="t1",
        job_type="pdf_translation",
        status=status,
        error=None,
        result=None,
        created_at=NOW,
    )
    rows = [row(job_type=f"pdf_translation.{name}", status=state) for name, state in steps]
    translation = SimpleNamespace(total_pages=18) if pages is not None else None
    return StoredRun(job, rows, translation, pages or {})


def test_record_while_translating():
    run = stored(
        JobStatus.RUNNING,
        [
            ("download_pdf", JobStatus.COMPLETED),
            ("extract_pdf_content", JobStatus.COMPLETED),
            ("translate_content", JobStatus.RUNNING),
        ],
        pages={
            "completed": 6,
            "pending": 12,
        },
    )
    record = RunRecord(**RunRecordService._record(run))
    assert record.status == "running" and record.page_count == 18
    assert record.progress.model_dump() == {
        "total": 18,
        "completed": 6,
        "failed": 0,
    }
    assert [s.status for s in record.steps] == [
        "completed",
        "completed",
        "running",
        "waiting",
        "waiting",
    ]


def test_run_left_running_by_a_dead_process_is_reported_failed():
    run = stored(JobStatus.RUNNING, [("download_pdf", JobStatus.RUNNING)])
    record = RunRecordService._record(run, interrupted=True)
    assert record["status"] == "failed" and record["steps"][0]["status"] == "failed"
    assert record["progress"] is None and record["page_count"] is None


@pytest.mark.parametrize("retry_of", ["a1b2c3d4", "0b0f6f0e-1c0f-4a8e-9a55-2f6f3a1d9c11"])
def test_retry_of_takes_a_thread_id(retry_of):
    assert (
        PdfTranslationPayload(
            **PAYLOAD,
            retry_of=retry_of,
        ).retry_of
        == retry_of
    )


class Database:
    """Holds one run. `during_read` is what happens while a query is on its way."""

    def __init__(self, run=None):
        self.run, self.during_read = run, None

    async def latest(self, thread_id, user_id):
        happens, self.during_read = self.during_read, None
        if happens:
            return await happens()
        return self.run


def service_with(database):
    return chat_service.ChatService(Graph(), settings(), RunRecordService(database))


def test_a_run_that_starts_during_a_read_is_not_reported_as_stopped():
    run = stored(JobStatus.RUNNING, [])
    database = Database()
    service = service_with(database)

    async def starts():
        service._runs["t1"] = SimpleNamespace(run_id=str(run.job.id))
        database.run = run
        return run

    database.during_read = starts
    record = asyncio.run(service.get_run("alice", "t1"))
    assert record["status"] == "running" and record["error"] is None


def test_a_run_that_ends_during_a_read_is_not_reported_as_stopped():
    before, after = stored(JobStatus.RUNNING, []), stored(JobStatus.COMPLETED, [])
    after.job.id = before.job.id
    database = Database(after)
    service = service_with(database)
    service._runs["t1"] = SimpleNamespace(run_id=str(before.job.id))

    async def ends():  # the query saw the old row, then the run finished
        del service._runs["t1"]
        return before

    database.during_read = ends
    assert asyncio.run(service.get_run("alice", "t1"))["status"] == "completed"


def test_a_run_nobody_is_running_is_still_reported_as_stopped():
    service = service_with(Database(stored(JobStatus.RUNNING, [])))
    assert asyncio.run(service.get_run("alice", "t1"))["status"] == "failed"


WEBHOOK_URL = "http://backend/api/v1/internal/webhooks"


def run_reported(monkeypatch, scenario, *, answer=200, heartbeat=60):
    """Run `scenario` with a webhook; returns the requests the backend got and the recorder."""
    recorder = Recorder()
    requests = []

    async def start(*args):
        return recorder

    def receive(request):
        requests.append(request)
        return httpx.Response(answer)

    monkeypatch.setattr(chat_service.JobRecorder, "start", start)
    monkeypatch.setattr(chat_service, "_WEBHOOK_GROUPING_SECONDS", 0.01)
    monkeypatch.setattr(chat_service, "_WEBHOOK_RETRY_SECONDS", 0.01)

    async def main():
        class Records:
            async def get(self, user_id, thread_id, active_run_id):
                status = recorder.finished[0][0].value if recorder.finished else "running"
                return {
                    "thread_id": thread_id,
                    "run_id": ctx.run_id,
                    "status": status,
                }

        graph = Graph()
        config = settings(
            run_webhook_url=WEBHOOK_URL,
            run_webhook_heartbeat_seconds=heartbeat,
        )
        service = chat_service.ChatService(
            graph,
            config,
            Records(),
            BackendClient(config, httpx.MockTransport(receive)),
        )
        request = ChatRequest(
            thread_id="t1",
            workflow="pdf_translation",
            payload=PAYLOAD,
        )
        ctx = await service.start("alice", request)
        await scenario(service, graph, ctx)
        if service._reports:
            await asyncio.wait(service._reports, timeout=2)
        assert not service._reports

    asyncio.run(main())
    return requests, recorder


def statuses(requests):
    return [json.loads(request.content)["payload"]["status"] for request in requests]


def test_the_backend_gets_the_start_and_the_end(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0.05)
        graph.release.set()

    requests, _ = run_reported(monkeypatch, scenario)
    assert statuses(requests) == ["running", "completed"]
    assert str(requests[0].url) == WEBHOOK_URL
    assert requests[0].headers["X-API-Key"] == "secret"

    event = json.loads(requests[0].content)
    assert event["type"] == WebhookEventType.TRANSLATION_PDF_CHANGE_STATUS
    assert event["payload"]["thread_id"] == "t1"


def test_a_quiet_run_sends_a_heartbeat(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0.15)
        graph.release.set()

    requests, _ = run_reported(monkeypatch, scenario, heartbeat=0.03)
    assert statuses(requests).count("running") >= 3
    assert statuses(requests)[-1] == "completed"


def test_a_change_is_reported_without_waiting_for_the_heartbeat(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0.05)
        graph.emit("step_started", step_id="pdf_translation.download_pdf")
        await asyncio.sleep(0.05)
        graph.release.set()

    requests, _ = run_reported(monkeypatch, scenario)
    assert statuses(requests) == ["running", "running", "completed"]


def test_a_refused_webhook_retries_the_end_and_never_fails_the_run(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0.05)
        graph.release.set()

    requests, recorder = run_reported(monkeypatch, scenario, answer=401)
    assert statuses(requests) == ["running", "completed", "completed", "completed"]
    assert recorder.finished == [(JobStatus.COMPLETED, None)]


def test_shutdown_reports_the_cancelled_run(monkeypatch):
    async def scenario(service, graph, ctx):
        await asyncio.sleep(0.05)
        await service.shutdown()

    requests, _ = run_reported(monkeypatch, scenario)
    assert statuses(requests) == ["running", "cancelled"]


def test_without_a_url_nothing_is_sent(monkeypatch):
    async def scenario(service, graph, ctx):
        assert not service._reports
        graph.release.set()
        await ctx.task

    run_service(monkeypatch, scenario)
