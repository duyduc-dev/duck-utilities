"""Gets the PDF to translate and saves the result."""

import shutil
from pathlib import Path

from src.core.config import Settings
from src.services.file_content_service import FileContentService
from src.services.pdf_translation.temp_folder import new_folder


class PdfFileService:
    """Reads and writes PDFs: a folder in local mode, the backend in api mode."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.files = FileContentService(settings)

    async def download(
        self,
        source_bucket: str | None = None,
        source_path: str | None = None,
        local_path: str | None = None,
    ) -> dict[str, str]:
        """
        Get a local PDF path. FILE_STORAGE_MODE selects the source:
        - local: local_path (or source_path) inside FILE_STORAGE_ROOT_PATH
        - api: source_bucket + source_path, downloaded from the backend
        """
        if self.settings.file_storage_mode == "local":
            requested = local_path or source_path
            if not requested:
                raise ValueError("local_path or source_path is required in local mode")
            path = self.files.local_path(requested)
            if not path.is_file():
                raise FileNotFoundError(f"Local file not found: {requested}")
            return {"local_path": str(path)}

        if not source_path:
            raise ValueError("source_bucket and source_path are required in api mode")
        content = await self.files.read_bytes(source_path, bucket=source_bucket)
        local_file = new_folder() / Path(source_path).name
        local_file.write_bytes(content)
        return {"local_path": str(local_file)}

    async def upload(
        self,
        local_pdf_path: str,
        target_bucket: str,
        target_path: str,
        run_id: str,
        content_type: str = "application/pdf",
    ) -> dict[str, str]:
        """Save a result file: to the storage folder in local mode, else through the backend.

        Returns where it was saved: the backend takes no folders, so there it gets another name.
        """
        if self.settings.file_storage_mode == "local":
            target = self.files.local_path(f"{target_bucket}/{target_path}")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(local_pdf_path, target)
            return {
                "target_path": target_path,
                "download_url": str(target),
            }

        name = f"{run_id}_{Path(target_path).name}"  # unique, so runs do not collide
        url = await self.files.upload(
            Path(local_pdf_path).read_bytes(),
            bucket=target_bucket,
            name=name,
            content_type=content_type,
        )
        return {
            "target_path": name,
            "download_url": url,
        }
