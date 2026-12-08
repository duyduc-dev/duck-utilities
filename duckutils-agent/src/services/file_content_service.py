"""Read and save files in a local folder or in the backend storage."""

import asyncio
import base64
from pathlib import Path

from src.clients.backend_client import BackendClient
from src.core.config import Settings

APP_ROOT = Path(__file__).resolve().parents[2]


class FileContentService:
    """FILE_STORAGE_MODE picks where files live: `local` (testing and development) or `api`."""

    def __init__(self, settings: Settings, backend: BackendClient | None = None):
        self._settings = settings
        self._backend = backend or BackendClient(settings)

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
            if not bucket:
                raise ValueError("source_bucket is required in api mode")
            # The backend route takes the path as one URL segment
            if "/" in file_path:
                raise ValueError("The backend download API does not support '/' in a file path yet")

            data = await self._backend.download_file(bucket, file_path)

            # The backend sends the file bytes as base64
            content = base64.b64decode(data["content"], validate=True)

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

    async def upload(
        self,
        content: bytes,
        *,
        bucket: str,
        name: str,
        content_type: str = "application/pdf",
    ) -> str:
        """Save a file through the backend and return its download URL. `name` has no folders."""
        if "/" in name:
            raise ValueError("The backend download API does not support '/' in a file path yet")
        self._check_size(len(content))
        return await self._backend.upload_file(
            content,
            bucket=bucket,
            name=name,
            content_type=content_type,
        )
