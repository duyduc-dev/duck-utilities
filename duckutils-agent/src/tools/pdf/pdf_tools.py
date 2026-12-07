"""PDF tools for translation agent."""
import asyncio
import os
import re
import shutil
import tempfile
import time
from collections import Counter
from pathlib import Path
from typing import Any, Awaitable, Callable, Literal

import boto3
import fitz  # PyMuPDF

from src.core.config import get_settings
from src.core.logging import get_logger
from src.prompts.pdf_translation import GLOSSARY_PROMPT, SYSTEM_PROMPT, USER_PROMPT
from src.services.file_content_service import FileContentService
from src.tools.pdf import layout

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
    """Extract the paragraphs to translate, with their position and style."""
    with fitz.open(local_pdf_path) as doc:
        pages = [
            {"page_num": number + 1, **layout.extract_page(page)}
            for number, page in enumerate(doc)
        ]
    layout.keep_authors(pages)
    layout.drop_references(pages)
    return {"pages": pages, "total_pages": len(pages)}


_LANGUAGES = {
    "auto": "the language of the text", "de": "German", "en": "English", "es": "Spanish", "fr": "French",
    "ja": "Japanese", "ko": "Korean", "vi": "Vietnamese", "zh": "Chinese",
}


def _language_name(code: str) -> str:
    return _LANGUAGES.get(code.lower(), code)


_FIRST_LETTER = re.compile(r"^((?:<[^>]+>|\W)*)(\w)")


def _keep_capital(source: str, translation: str) -> str:
    """A paragraph that starts with a capital keeps one, whatever the glossary's spelling."""
    first = _FIRST_LETTER.match(source)
    if not first or not first[2].isupper():
        return translation
    return _FIRST_LETTER.sub(lambda m: m[1] + m[2].upper(), translation, count=1)


async def _translate_lines(
    texts: list[str],
    source_language: str,
    target_language: str,
    provider,
    model: str,
    glossary: dict[str, str] | None = None,
) -> list[str]:
    """Translate some paragraphs with a single LLM call. Returns one string per paragraph."""
    from src.llm.types import ChatCompletionRequest, ChatMessage

    languages = {
        "source_language": _language_name(source_language),
        "target_language": _language_name(target_language),
    }
    system = SYSTEM_PROMPT.format(**languages)
    if glossary:
        system += GLOSSARY_PROMPT.format(terms="\n".join(f"- {a} => {b}" for a, b in glossary.items()))
    translated: dict[int, str] = {}
    pending = list(range(len(texts)))
    for _ in range(2):  # the second round repeats only the paragraphs that came back wrong
        numbered = "\n".join(f"[[{n + 1}]] {texts[i]}" for n, i in enumerate(pending))
        request = ChatCompletionRequest(
            model=model,
            messages=[
                ChatMessage(role="system", content=system),
                ChatMessage(role="user", content=USER_PROMPT.format(paragraphs=numbered, **languages)),
            ],
            temperature=0.3,
            max_tokens=8000,
        )
        response = await provider.chat_completion(request)
        reply = response.choices[0]["message"]["content"] if response.choices else ""
        pieces = re.split(r"\[\[(\d+)\]\]", reply or "")
        # Matched by number, so a missing paragraph never moves the others
        found = {int(number): " ".join(text.split()) for number, text in zip(pieces[1::2], pieces[2::2])}

        wrong = []
        for n, i in enumerate(pending):
            text = _keep_capital(texts[i], found.get(n + 1, ""))
            if text:
                translated[i] = text
            if not text or _looks_wrong(texts[i], text):
                wrong.append(i)
        pending = wrong
        if not pending:
            break

    if not translated:
        raise RuntimeError("The model did not return any translation in the expected format")
    if pending:
        logger.warning("translation_problem_paragraphs", sent=len(texts), problems=len(pending))
    return [translated.get(i, "") for i in range(len(texts))]


_CJK = re.compile("[぀-ヿ一-鿿]")


def _looks_wrong(source: str, translation: str) -> bool:
    """For Vietnamese and English: stray Chinese characters, or a long paragraph left as it was."""
    if _CJK.search(translation) and not _CJK.search(source):
        return True
    return len(source.split()) > 8 and translation == " ".join(source.split())


def _batches(texts: list[str], max_chars: int) -> list[list[str]]:
    batches, size = [], 0
    for text in texts:
        if not batches or size + len(text) > max_chars:
            batches.append([])
            size = 0
        batches[-1].append(text)
        size += len(text)
    return batches


def _repeated_terms(pages: list[dict], limit: int = 20) -> list[str]:
    """Terms the author emphasized that come back through the document."""
    texts = [block["text"] for page in pages for block in page["text_blocks"]]
    plain = re.sub(r"</?[bi]>", "", " ".join(texts)).lower()
    counts: dict[str, int] = {}
    for phrase in re.findall(r"<[bi]>(.*?)</[bi]>", " ".join(texts)):
        term = phrase.strip(" .,:;()").lower()
        if 2 <= len(term.split()) <= 4 and term not in counts:
            counts[term] = len(re.findall(rf"(?<!\w){re.escape(term)}(?!\w)", plain))
    return sorted((t for t, n in counts.items() if n >= 3), key=lambda t: -counts[t])[:limit]


async def _build_glossary(pages, source_language, target_language, provider, model) -> dict[str, str]:
    """Translate repeated terms once, so every batch words them the same way."""
    terms = _repeated_terms(pages)
    if not terms:
        return {}
    try:
        translations = await _translate_lines(terms, source_language, target_language, provider, model)
    except Exception as exc:  # the glossary only improves wording: never fail the run for it
        logger.warning("glossary_failed", error=type(exc).__name__)
        return {}
    return {term: re.sub(r"</?[bi]>", "", text) for term, text in zip(terms, translations) if text}


async def _translate_repeated(pages, source_language, target_language, provider, model, glossary) -> dict[str, str]:
    """Translate text found on several pages (running headers) once, so it is the same everywhere."""
    counts = Counter(text for page in pages for text in {b["text"] for b in page["text_blocks"]} if text.strip())
    texts = [text for text, n in counts.items() if n >= 3]
    if not texts:
        return {}
    try:
        translations = await _translate_lines(texts, source_language, target_language, provider, model, glossary)
    except Exception as exc:  # they are then translated page by page
        logger.warning("repeated_text_failed", error=type(exc).__name__)
        return {}
    return {text: translation for text, translation in zip(texts, translations) if translation}


async def translate_content(
    extracted_content: dict[str, Any],
    source_language: str,
    target_language: str,
    settings,
    on_page: Callable[..., Awaitable[None]] | None = None,
    done_pages: dict[int, list[str]] | None = None,  # already translated: page -> line by line
) -> dict[str, Any]:
    """Translate pages in batches of paragraphs, at most `pdf_translation_concurrency` requests at a time."""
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

    glossary: dict[str, str] = {}
    repeated: dict[str, str] = {}

    async def translate(page):
        texts = [block["text"] for block in page["text_blocks"]
                 if block["text"].strip() and block["text"] not in repeated]
        reused = (done_pages or {}).get(page["page_num"])
        if reused is not None:
            texts = []  # nothing to send
        started = None

        async def translate_batch(batch):
            nonlocal started
            async with limit:
                if started is None:  # the first batch of this page
                    started = time.monotonic()
                    await report(page, "running")
                return await _translate_lines(
                    batch, source_language, target_language, provider, settings.default_model, glossary
                )

        batches = [asyncio.create_task(translate_batch(batch))
                   for batch in _batches(texts, settings.pdf_translation_batch_chars)]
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

        def translation(text):
            if not text.strip():
                return ""
            if reused is None and text in repeated:
                return repeated[text]
            return next(translations)

        translated = {**page, "text_blocks": [
            {**block, "translated_text": translation(block["text"])} for block in page["text_blocks"]
        ]}
        elapsed_ms = int((time.monotonic() - started) * 1000) if started else 0
        await report(page, "completed", page=translated, elapsed_ms=elapsed_ms)
        return translated

    tasks: list = []
    try:
        pending = [p for p in extracted_content["pages"] if p["page_num"] not in (done_pages or {})]
        if pending:
            glossary.update(await _build_glossary(
                extracted_content["pages"], source_language, target_language, provider, settings.default_model
            ))
            repeated.update(await _translate_repeated(
                extracted_content["pages"], source_language, target_language, provider,
                settings.default_model, glossary
            ))
        tasks = [asyncio.create_task(translate(page)) for page in extracted_content["pages"]]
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
    """Write the translations into a copy of the original, leaving everything else as it is."""
    temp_dir = Path(tempfile.gettempdir()) / "pdf_translation"
    temp_dir.mkdir(parents=True, exist_ok=True)
    # A new folder per run, so two runs cannot overwrite each other's output
    output_path = Path(tempfile.mkdtemp(dir=temp_dir)) / f"translated_{Path(local_pdf_path).name}"

    with fitz.open(local_pdf_path) as doc:
        shrunk = sum(
            layout.write_page(doc[index], page["text_blocks"])
            for index, page in enumerate(translated_content["pages"])
        )
        doc.subset_fonts()  # keep only the characters used, or the file gets very large
        doc.save(str(output_path), garbage=4, deflate=True)
    logger.info("pdf_rebuilt", paragraphs_with_smaller_font=shrunk)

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