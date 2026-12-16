"""HTTP calls to the backend. Every request carries INTERNAL_API_KEY as X-API-Key."""

import json
from urllib.parse import quote
from uuid import UUID

import httpx

from src.core.config import Settings
from src.core.events import WebhookEventType

_WEBHOOK_TIMEOUT_SECONDS = 10
_ARTIFACT_TIMEOUT_SECONDS = 20
_SEARCH_TIMEOUT_SECONDS = 20
_FLAGS_TIMEOUT_SECONDS = 3


class BackendClient:
    """Call from outside: download_file, upload_file, create_artifact, get_artifact, update_artifact, search_conversations, send_webhook."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport  # for tests

    async def download_file(self, bucket: str, file_path: str) -> dict:
        """The stored object; its `content` is base64. `bucket` is a name or an id."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=self._settings.file_storage_timeout_seconds,
        ) as client:
            bucket_id = await self._bucket_id(client, bucket)
            response = await client.get(self._download_route(bucket_id, file_path))
            return self._data(response)

    async def upload_file(
        self,
        content: bytes,
        *,
        bucket: str,
        name: str,
        content_type: str,
    ) -> str:
        """Save a file and return its download URL."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=self._settings.file_storage_timeout_seconds,
        ) as client:
            bucket_id = await self._bucket_id(client, bucket)
            details = {
                "bucketId": bucket_id,
                "path": name,
                "originalFilename": name,
                "contentType": content_type,
                "sizeBytes": len(content),
            }
            response = await client.post(
                "/api/v1/storage/objects",
                files={
                    "request": (None, json.dumps(details), "application/json"),
                    "file": (name, content, content_type),
                },
            )
            self._data(response)

        base_url = self._settings.file_storage_api_url.rstrip("/")
        return base_url + self._download_route(bucket_id, name)

    async def create_artifact(
        self,
        run_id: str,
        *,
        artifact_type: str,
        title: str,
        content_text: str,
    ) -> dict:
        """Make an artifact for the reply `run_id`. The backend takes the user from that reply."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=_ARTIFACT_TIMEOUT_SECONDS,
            run_id=run_id,
        ) as client:
            response = await client.post(
                "/api/v1/internal/artifacts",
                json={
                    "type": artifact_type,
                    "title": title,
                    "contentText": content_text,
                },
            )
            return self._artifact_data(response)

    async def get_artifact(self, run_id: str, artifact_id: str) -> dict:
        """Read an artifact of the conversation of the reply `run_id`."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=_ARTIFACT_TIMEOUT_SECONDS,
            run_id=run_id,
        ) as client:
            response = await client.get(f"/api/v1/internal/artifacts/{quote(artifact_id, safe='')}")
            return self._artifact_data(response)

    async def update_artifact(
        self,
        run_id: str,
        artifact_id: str,
        *,
        content_text: str,
        based_on_version: int,
    ) -> dict:
        """Write new text for an artifact. The backend refuses it when the version moved on."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=_ARTIFACT_TIMEOUT_SECONDS,
            run_id=run_id,
        ) as client:
            response = await client.put(
                f"/api/v1/internal/artifacts/{quote(artifact_id, safe='')}",
                json={
                    "contentText": content_text,
                    "basedOnVersion": based_on_version,
                },
            )
            return self._artifact_data(response)

    async def search_conversations(self, run_id: str, query: str, *, limit: int = 5) -> list[dict]:
        """Past chats of the owner of the reply `run_id` that match `query`."""
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=_SEARCH_TIMEOUT_SECONDS,
            run_id=run_id,
        ) as client:
            response = await client.get(
                "/api/v1/internal/conversations/search",
                params={"q": query, "limit": limit},
            )
            self._check(response)
            return response.json().get("data") or []

    async def get_feature_flags(self, user_id: str | None = None) -> dict[str, bool]:
        """The feature flags the backend keeps in its database, by key, as they are for `user_id`.

        Without a user id the answer is the one for a user who is in no list.
        """
        async with self._client(
            base_url=self._settings.file_storage_api_url,
            timeout=_FLAGS_TIMEOUT_SECONDS,
        ) as client:
            params = {"userId": user_id} if user_id else {}
            response = await client.get("/api/v1/internal/feature-flags", params=params)
            return self._data(response)["flags"]

    async def send_webhook(self, event_type: WebhookEventType, payload: dict) -> None:
        """Tell the backend that something changed. Raises when it was not accepted."""
        event = {
            "type": event_type,
            "payload": payload,
        }
        async with self._client(timeout=_WEBHOOK_TIMEOUT_SECONDS) as client:
            response = await client.post(self._settings.run_webhook_url, json=event)
            self._check(response)

    def _client(
        self,
        *,
        timeout: float,
        base_url: str = "",
        run_id: str | None = None,
    ) -> httpx.AsyncClient:
        headers = {}
        if self._settings.internal_api_key:
            headers["X-API-Key"] = self._settings.internal_api_key
        if run_id:
            headers["X-Run-Id"] = run_id
        return httpx.AsyncClient(
            base_url=base_url,
            headers=headers,
            timeout=timeout,
            transport=self._transport,
        )

    @staticmethod
    def _download_route(bucket_id: str, file_path: str) -> str:
        return f"/api/v1/storage/buckets/{bucket_id}/objects/{quote(file_path, safe='')}/download"

    async def _bucket_id(self, client: httpx.AsyncClient, bucket: str) -> str:
        try:
            return str(UUID(bucket))
        except ValueError:
            response = await client.get(f"/api/v1/storage/buckets/name/{quote(bucket, safe='')}")
            return self._data(response)["id"]

    @staticmethod
    def _check(response: httpx.Response) -> None:
        if response.status_code in (401, 403):
            raise PermissionError("Backend refused the request: check INTERNAL_API_KEY")
        response.raise_for_status()

    @staticmethod
    def _artifact_data(response: httpx.Response) -> dict:
        """Unwrap an artifact answer. A refusal says why, so the model can be told."""
        if response.status_code == 401:
            raise PermissionError("Backend refused the request: check INTERNAL_API_KEY")

        if response.status_code >= 400:
            try:
                message = response.json().get("message") or ""
            except ValueError:
                message = ""
            raise ValueError(message or f"the backend answered HTTP {response.status_code}")

        data = response.json().get("data")
        if not data:
            raise ValueError("the backend returned no artifact")

        return data

    def _data(self, response: httpx.Response) -> dict:
        """Check a backend answer and unwrap its {status, message, data} envelope."""
        self._check(response)
        data = response.json().get("data")
        if not data:
            raise ValueError(f"Backend returned no data for {response.request.url.path}")
        return data
