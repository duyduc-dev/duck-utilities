"""The PDF of a document is printed by the browser service; the agent passes it on."""

import json

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.api.routes import documents


def client_with(monkeypatch, handler) -> TestClient:
    real = httpx.AsyncClient
    monkeypatch.setattr(
        documents.httpx,
        "AsyncClient",
        lambda **kwargs: real(**kwargs, transport=httpx.MockTransport(handler)),
    )
    app = FastAPI()
    app.include_router(documents.router)
    return TestClient(app)


def test_the_pdf_of_the_browser_service_is_returned(monkeypatch):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["body"] = json.loads(request.read())
        return httpx.Response(200, content=b"%PDF-1.7")

    response = client_with(monkeypatch, handler).post(
        "/documents/pdf",
        json={"html": "<p>Xin chào</p>"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content == b"%PDF-1.7"
    assert seen["path"] == "/api/v1/pdf"
    assert seen["body"] == {"html": "<p>Xin chào</p>"}


def test_the_reason_of_the_browser_service_is_given(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(504, json={"error": "the document took too long to print."})

    response = client_with(monkeypatch, handler).post("/documents/pdf", json={"html": "<p>x</p>"})

    assert response.status_code == 504
    assert response.json()["detail"] == "the document took too long to print."


def test_an_unreachable_browser_service_is_a_503(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    response = client_with(monkeypatch, handler).post("/documents/pdf", json={"html": "<p>x</p>"})

    assert response.status_code == 503
