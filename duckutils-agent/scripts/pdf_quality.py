"""Translate fixed PDFs with the configured model and keep counts to compare between runs.

The text of the PDFs is sent to the model. From duckutils-agent:

    uv run python scripts/pdf_quality.py run baseline upload/2301.02819v4.pdf
    uv run python scripts/pdf_quality.py run names upload/2301.02819v4.pdf --names
    uv run python scripts/pdf_quality.py compare baseline names

Each run is saved in quality/<label>/: report.json and the translated PDFs.
"""

import argparse
import asyncio
import json
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.core.config import get_settings  # noqa: E402
from src.services.pdf_translation.document_service import PdfDocumentService  # noqa: E402
from src.services.pdf_translation.translation.text_rules import TextRules  # noqa: E402
from src.services.pdf_translation.translation_service import PdfTranslationService  # noqa: E402

RESULTS = ROOT / "quality"


async def measure(
    path: Path,
    folder: Path,
    service: PdfTranslationService,
    source: str,
    target: str,
) -> dict:
    documents = PdfDocumentService(service.settings)
    content = await documents.extract(str(path), source)
    provider = service.create_provider()
    requests = 0
    ask = provider.chat_completion

    async def counted(request):
        nonlocal requests
        requests += 1
        return await ask(request)

    provider.chat_completion = counted
    translator = service.create_translator(provider, source, target)
    started = time.monotonic()
    try:
        pages = await translator.translate_pages(content["pages"])
    finally:
        await provider.close()
    seconds = round(time.monotonic() - started)
    built = await documents.rebuild(str(path), {"pages": pages})
    shutil.copyfile(built["output_path"], folder / path.name)
    return {
        **TextRules.quality(pages, translator.lines.glossary),
        "smaller_font": built["shrunk"],
        "requests": requests,
        "seconds": seconds,
    }


async def run(args) -> None:
    settings = get_settings().model_copy(
        update={
            "pdf_translation_name_record": args.names,
            "pdf_translation_memory": args.memory,
            "pdf_translation_relations": args.relations,
            "pdf_translation_ocr": args.ocr,
            "pdf_translation_layout_model_path": args.layout_model,
        }
    )
    folder = RESULTS / args.label
    folder.mkdir(parents=True, exist_ok=True)
    report = {}
    for path in map(Path, args.pdfs):
        report[path.name] = await measure(
            path,
            folder,
            PdfTranslationService(settings),
            args.source,
            args.target,
        )
        print(path.name, report[path.name])
        (folder / "report.json").write_text(json.dumps(report, indent=2))


def compare(args) -> None:
    first, second = (
        json.loads((RESULTS / label / "report.json").read_text())
        for label in (args.first, args.second)
    )
    for name in sorted(first.keys() & second.keys()):
        print(f"\n{name}\n{'':20}{args.first:>12}{args.second:>12}")
        for key, value in first[name].items():
            print(f"{key:20}{value:>12}{second[name].get(key, '-'):>12}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(required=True)
    running = commands.add_parser("run", help="translate and measure")
    running.add_argument("label")
    running.add_argument("pdfs", nargs="+")
    running.add_argument("--source", default="en")
    running.add_argument("--target", default="vi")
    running.add_argument("--names", action="store_true", help="proper noun record")
    running.add_argument("--memory", action="store_true", help="translation memory, in order")
    running.add_argument(
        "--relations", action="store_true", help="headings and referenced captions"
    )
    running.add_argument("--ocr", action="store_true", help="read scanned pages")
    running.add_argument("--layout-model", default="", help="path of the layout detection model")
    running.set_defaults(action=lambda args: asyncio.run(run(args)))
    comparing = commands.add_parser("compare", help="two saved runs side by side")
    comparing.add_argument("first")
    comparing.add_argument("second")
    comparing.set_defaults(action=compare)
    args = parser.parse_args()
    args.action(args)


if __name__ == "__main__":
    main()
