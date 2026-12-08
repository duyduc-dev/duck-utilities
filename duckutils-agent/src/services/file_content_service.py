"""Read and save files in a local folder or through the backend storage API."""

import asyncio
import base64
import json
from pathlib import Path
from urllib.parse import quote
from uuid import UUID

import httpx

from src.core.config import Settings

APP_ROOT = Path(__file__).resolve().parents[2]


class FileContentService:
    """FILE_STORAGE_MODE picks where files live: `local` (testing and development) or `api`."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport  # for tests

    def local_path(self, file_path: str) -> Path:
        """Resolve a path and refuse anything outside FILE_STORAGE_ROOT_PATH."""
        root = Path(self._settings.file_storage_root_path).expanduser()
        if not root.is_absolute():
            root = APP_ROOT / root
        root = root.resolve()
        path = (root / file_path).resolve()  # an absolute file_path replaces root
        if not path.is_relative_to(root):
            raise ValueError(f"File must be inside FILE_STORAGE_ROOT_PATH ({root})")
        return path

    async def read_bytes(self, file_path: str, *, bucket: str | None = None) -> bytes:
        """Read a file. `bucket` (name or id) is required in api mode."""
        if not file_path:
            raise ValueError("file_path must not be empty")
        if self._settings.file_storage_mode == "local":
            content = await asyncio.to_thread(self._read_local, file_path)
        else:
            content = await self._read_api(file_path, bucket)
        self._check_size(len(content))
        return content

    def _check_size(self, size: int) -> None:
        limit = self._settings.file_storage_max_bytes
        if size > limit:
            raise ValueError(f"File exceeds the {limit}-byte limit")

    def _read_local(self, file_path: str) -> bytes:
        path = self.local_path(file_path)
        if not path.is_file():
            raise FileNotFoundError(f"Local file not found: {file_path}")
        self._check_size(path.stat().st_size)
        return path.read_bytes()

    async def _read_api(self, file_path: str, bucket: str | None) -> bytes:
        if not bucket:
            raise ValueError("source_bucket is required in api mode")
        # The backend route takes the path as one URL segment
        if "/" in file_path:
            raise ValueError("The backend download API does not support '/' in a file path yet")

        async with self._client() as client:
            bucket_id = await self._bucket_id(client, bucket)
            data = await self._get_data(client, self._download_route(bucket_id, file_path))

        # The backend sends the file bytes as base64
        return base64.b64decode(data["content"], validate=True)

    async def upload(self, content: bytes, *, bucket: str, name: str) -> str:
        """Save a PDF through the backend and return its download URL. `name` has no folders."""
        if "/" in name:
            raise ValueError("The backend download API does not support '/' in a file path yet")
        self._check_size(len(content))

        async with self._client() as client:
            bucket_id = await self._bucket_id(client, bucket)
            details = {
                "bucketId": bucket_id,
                "path": name,
                "originalFilename": name,
                "contentType": "application/pdf",
                "sizeBytes": len(content),
            }
            response = await client.post(
                "/api/v1/storage/objects",
                files={
                    "request": (None, json.dumps(details), "application/json"),
                    "file": (name, content, "application/pdf"),
                },
            )
            self._unwrap(response)

        base_url = self._settings.file_storage_api_url.rstrip("/")
        return base_url + self._download_route(bucket_id, name)

    def _client(self) -> httpx.AsyncClient:
        headers = {}
        if self._settings.internal_api_key:
            headers["X-API-Key"] = self._settings.internal_api_key
        return httpx.AsyncClient(
            base_url=self._settings.file_storage_api_url,
            headers=headers,
            timeout=self._settings.file_storage_timeout_seconds,
            transport=self._transport,
        )

    @staticmethod
    def _download_route(bucket_id: str, file_path: str) -> str:
        return f"/api/v1/storage/buckets/{bucket_id}/objects/{quote(file_path, safe='')}/download"

    async def _bucket_id(self, client: httpx.AsyncClient, bucket: str) -> str:
        try:
            return str(UUID(bucket))
        except ValueError:
            data = await self._get_data(
                client, f"/api/v1/storage/buckets/name/{quote(bucket, safe='')}"
            )
            return data["id"]

    async def _get_data(self, client: httpx.AsyncClient, url: str) -> dict:
        return self._unwrap(await client.get(url))

    def _unwrap(self, response: httpx.Response) -> dict:
        """Check a backend answer and unwrap its {status, message, data} envelope."""
        if response.status_code in (401, 403):
            raise PermissionError("Backend refused the request: check INTERNAL_API_KEY")
        response.raise_for_status()
        data = response.json().get("data")
        if not data:
            raise ValueError(f"Backend returned no data for {response.request.url.path}")
        return data
