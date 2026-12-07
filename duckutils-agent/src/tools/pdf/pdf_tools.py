"""PDF tools for translation agent."""
import asyncio
import os
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any, Awaitable, Callable, Literal

import boto3
import fitz  # PyMuPDF

from src.core.config import get_settings
from src.core.logging import get_logger
from src.services.file_content_service import FileContentService

logger = get_logger(__name__)


async def download_pdf(
    source_bucket: str | None = None,
    source_path: str | None = None,
    local_path: str | None = None,
    settings = None
) -> dict[str, str]:
    """
    Get a local PDF path. FILE_STORAGE_MODE selects the source:
    - local: local_path (or source_path) inside FILE_STORAGE_ROOT_PATH
    - api: source_bucket + source_path, downloaded from the backend
    """
    settings = settings or get_settings()
    files = FileContentService(settings)
    temp_dir = Path(tempfile.gettempdir()) / "pdf_translation"
    temp_dir.mkdir(parents=True, exist_ok=True)

    if settings.file_storage_mode == "local":
        requested = local_path or source_path
        if not requested:
            raise ValueError("local_path or source_path is required in local mode")
        path = files.local_path(requested)
        if not path.is_file():
            raise FileNotFoundError(f"Local file not found: {requested}")
        return {"local_path": str(path)}

    if not source_path:
        raise ValueError("source_bucket and source_path are required in api mode")
    content = await files.read_bytes(source_path, bucket=source_bucket)
    # A new folder per download, so two runs cannot overwrite each other's input
    local_file = Path(tempfile.mkdtemp(dir=temp_dir)) / Path(source_path).name
    local_file.write_bytes(content)
    return {"local_path": str(local_file)}


async def extract_pdf_content(local_pdf_path: str) -> dict[str, Any]:
    """Extract text and layout information from PDF using PyMuPDF."""
    doc = fitz.open(local_pdf_path)
    pages = []

    for page_num in range(len(doc)):
        page = doc[page_num]
        text = page.get_text("text")

        # Get page dimensions
        width, height = page.rect.width, page.rect.height

        # Get text blocks with positions using PyMuPDF
        text_blocks = []
        blocks = page.get_text("dict")["blocks"]
        for block in blocks:
            if "lines" in block:
                for line in block["lines"]:
                    line_text = ""
                    line_bbox = [float('inf'), float('inf'), float('-inf'), float('-inf')]
                    for span in line["spans"]:
                        line_text += span["text"]
                        line_bbox[0] = min(line_bbox[0], span["bbox"][0])
                        line_bbox[1] = min(line_bbox[1], span["bbox"][1])
                        line_bbox[2] = max(line_bbox[2], span["bbox"][2])
                        line_bbox[3] = max(line_bbox[3], span["bbox"][3])
                    if line_text.strip():
                        text_blocks.append({
                            "text": line_text.strip(),
                            "bbox": line_bbox,  # (x0, y0, x1, y1)
                            "font_size": line["spans"][0]["size"] if line["spans"] else 12,
                            "font": line["spans"][0]["font"] if line["spans"] else "Helvetica",
                            "color": line["spans"][0]["color"] if line["spans"] else 0,
                        })

        pages.append({
            "page_num": page_num + 1,
            "width": width,
            "height": height,
            "text": text,
            "text_blocks": text_blocks,
        })

    doc.close()

    return {"pages": pages, "total_pages": len(pages)}


async def _translate_lines(
    texts: list[str],
    source_language: str,
    target_language: str,
    provider,
    model: str,
) -> list[str]:
    """Translate some lines with a single LLM call. Returns exactly one string per line."""
    from src.llm.types import ChatCompletionRequest, ChatMessage

    prompt = f"""Translate the following text segments from {source_language} to {target_language}.
Preserve the meaning and tone. Return translations in order, separated by '|||SEPARATOR|||'.

Text segments:
{chr(10).join([f'{i+1}. {text}' for i, text in enumerate(texts)])}"""

    request = ChatCompletionRequest(
        model=model,
        messages=[
            ChatMessage(role="system", content="You are a professional translator. Return translations in order separated by '|||SEPARATOR|||'."),
            ChatMessage(role="user", content=prompt)
        ],
        temperature=0.3,
        max_tokens=8000,
    )

    response = await provider.chat_completion(request)
    translated_all = response.choices[0]["message"]["content"].strip() if response.choices else ""
    parts = [" ".join(part.split()) for part in translated_all.removesuffix("|||SEPARATOR|||").split("|||SEPARATOR|||")]
    if len(parts) != len(texts):
        logger.warning("translation_count_mismatch", sent=len(texts), received=len(parts))
    # Pad or cut, so a wrong count in one batch cannot shift the lines of the next ones
    return (parts + [""] * len(texts))[:len(texts)]


async def translate_content(
    extracted_content: dict[str, Any],
    source_language: str,
    target_language: str,
    settings,
    on_page: Callable[..., Awaitable[None]] | None = None,
    done_pages: dict[int, list[str]] | None = None,  # already translated: page -> line by line
) -> dict[str, Any]:
    """Translate pages in batches of lines, at most `pdf_translation_concurrency` requests at a time."""
    # Use the free_claude_code provider
    from src.llm.providers import PROVIDER_BUILDERS
    from src.llm.types import ModelConfig, ModelProvider

    config = ModelConfig(
        provider=ModelProvider.FREE_CLAUDE_CODE,
        model=settings.default_model,
        temperature=0.3,
        max_tokens=8000,
        timeout_seconds=settings.free_claude_code_timeout_seconds,
        max_retries=settings.free_claude_code_max_retries,
    )

    provider = PROVIDER_BUILDERS["free_claude_code"](config)
    limit = asyncio.Semaphore(settings.pdf_translation_concurrency)

    async def report(source_page, status, **details):
        if on_page:
            await on_page(source_page["page_num"], status, **details)

    async def translate(page):
        texts = [block["text"] for block in page["text_blocks"] if block["text"].strip()]
        reused = (done_pages or {}).get(page["page_num"])
        if reused is not None:
            texts = []  # nothing to send
        size = settings.pdf_translation_batch_lines
        started = None

        async def translate_batch(batch):
            nonlocal started
            async with limit:
                if started is None:  # the first batch of this page
                    started = time.monotonic()
                    await report(page, "running")
                return await _translate_lines(
                    batch, source_language, target_language, provider, settings.default_model
                )

        batches = [asyncio.create_task(translate_batch(texts[i:i + size])) for i in range(0, len(texts), size)]
        try:
            results = await asyncio.gather(*batches)
        except Exception as exc:
            await report(page, "failed", error=str(exc) or type(exc).__name__)
            raise
        finally:
            for task in batches:
                task.cancel()
            await asyncio.gather(*batches, return_exceptions=True)

        # Map translations back to blocks
        translations = iter(reused if reused is not None else [line for batch in results for line in batch])
        translated = {**page, "text_blocks": [
            {**block, "translated_text": next(translations) if block["text"].strip() else ""}
            for block in page["text_blocks"]
        ]}
        elapsed_ms = int((time.monotonic() - started) * 1000) if started else 0
        await report(page, "completed", page=translated, elapsed_ms=elapsed_ms)
        return translated

    tasks = [asyncio.create_task(translate(page)) for page in extracted_content["pages"]]
    try:
        # gather returns results in page order, whichever finishes first
        translated_pages = await asyncio.gather(*tasks)
    finally:
        # If one page failed, stop the others before closing the client
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await provider.close()

    return {"pages": translated_pages, "total_pages": len(translated_pages)}


async def rebuild_pdf(local_pdf_path: str, translated_content: dict[str, Any], target_language: str) -> dict[str, str]:
    """Rebuild PDF with translated text preserving layout using TextWriter for proper Unicode support."""
    doc = fitz.open(local_pdf_path)
    temp_dir = Path(tempfile.gettempdir()) / "pdf_translation"
    output_path = temp_dir / f"translated_{Path(local_pdf_path).name}"

    # Create a font that supports Unicode (use built-in helv which works with TextWriter)
    # TextWriter with Font object properly handles Unicode including Vietnamese diacritics
    unicode_font = fitz.Font("helv")

    for page_idx, page_data in enumerate(translated_content["pages"]):
        page = doc[page_idx]

        # Create TextWriter for this page
        tw = fitz.TextWriter(page.rect)

        for block in page_data["text_blocks"]:
            if "translated_text" in block and block["translated_text"]:
                # Get the original text position
                bbox = block["bbox"]
                fontsize = block.get("font_size", 12)

                # Calculate position (TextWriter uses baseline)
                x = bbox[0]
                y = bbox[1] + fontsize  # baseline position

                # Remove old text (redact)
                rect = fitz.Rect(bbox[0], bbox[1], bbox[2], bbox[3])
                page.add_redact_annot(rect, fill=(1, 1, 1))
                page.apply_redactions()

                # Insert new text using TextWriter (proper Unicode support)
                tw.append(
                    (x, y),
                    block["translated_text"],
                    fontsize=fontsize,
                    font=unicode_font,
                )

        # Write all text for this page with black color
        tw.write_text(page, color=(0, 0, 0))

    doc.save(str(output_path))
    doc.close()

    return {"output_path": str(output_path)}


async def upload_pdf(local_pdf_path: str, target_bucket: str, target_path: str, settings) -> dict[str, str]:
    """Save the translated PDF: to the storage folder in local mode, else to S3-compatible storage."""
    if settings.file_storage_mode == "local":
        target = FileContentService(settings).local_path(f"{target_bucket}/{target_path}")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(local_pdf_path, target)
        return {"download_url": str(target)}

    s3_client = boto3.client(
        's3',
        endpoint_url=settings.storage_endpoint,
        aws_access_key_id=settings.storage_access_key,
        aws_secret_access_key=settings.storage_secret_key,
        region_name=settings.storage_region,
    )

    s3_client.upload_file(local_pdf_path, target_bucket, target_path)

    # Generate presigned URL for download
    url = s3_client.generate_presigned_url(
        'get_object',
        Params={'Bucket': target_bucket, 'Key': target_path},
        ExpiresIn=3600
    )

    return {"download_url": url}