"""Saving files through the backend storage API, with a fake backend."""

import asyncio
import json

import httpx
import pytest

from src.clients.backend_client import BackendClient
from src.core.config import Settings
from src.services.file_content_service import FileContentService

BUCKET_ID = "0b0f6f0e-1c0f-4a8e-9a55-2f6f3a1d9c11"


def _service(handler, **settings) -> FileContentService:
    config = Settings(
        _env_file=None,
        file_storage_mode="api",
        file_storage_api_url="http://backend",
        internal_api_key="secret",
        **settings,
    )
    return FileContentService(config, BackendClient(config, httpx.MockTransport(handler)))


def test_upload_sends_the_file_to_the_backend():
    requests = []

    def backend(request):
        requests.append(request)
        if request.url.path == "/api/v1/storage/buckets/name/docs":
            return httpx.Response(200, json={"data": {"id": BUCKET_ID}})
        return httpx.Response(200, json={"data": {"id": "object-id"}})

    url = asyncio.run(_service(backend).upload(b"%PDF-1.7", bucket="docs", name="run_a b.pdf"))

    upload = requests[-1]
    assert (upload.method, upload.url.path) == ("POST", "/api/v1/storage/objects")
    assert upload.headers["X-API-Key"] == "secret"
    body = upload.read()
    details = json.loads(body.split(b"application/json\r\n\r\n")[1].split(b"\r\n")[0])
    assert details == {
        "bucketId": BUCKET_ID,
        "path": "run_a b.pdf",
        "originalFilename": "run_a b.pdf",
        "contentType": "application/pdf",
        "sizeBytes": 8,
    }
    assert b"%PDF-1.7" in body
    assert (
        url == f"http://backend/api/v1/storage/buckets/{BUCKET_ID}/objects/run_a%20b.pdf/download"
    )


def test_upload_reports_a_refused_key():
    service = _service(lambda request: httpx.Response(403))

    with pytest.raises(PermissionError):
        asyncio.run(service.upload(b"%PDF", bucket=BUCKET_ID, name="a.pdf"))


def test_upload_refuses_a_file_over_the_limit():
    service = _service(lambda request: httpx.Response(500), file_storage_max_bytes=3)

    with pytest.raises(ValueError, match="limit"):
        asyncio.run(service.upload(b"%PDF", bucket=BUCKET_ID, name="a.pdf"))
