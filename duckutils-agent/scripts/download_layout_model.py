"""Download the layout detection model of PDF translation (about 130 MB).

From duckutils-agent:

    uv run python scripts/download_layout_model.py

PP-DocLayout_plus-L by PaddlePaddle, Apache-2.0:
https://huggingface.co/PaddlePaddle/PP-DocLayout_plus-L_onnx
"""

import hashlib
import sys
import urllib.request
from pathlib import Path

# A fixed version of the repository, so the file and its checksum do not change
URL = (
    "https://huggingface.co/PaddlePaddle/PP-DocLayout_plus-L_onnx/resolve/"
    "feb74619326f634e0e883218598096a3733ad9f7/inference.onnx"
)
SHA256 = "77afb2caa74dd13240d087d2eced91d7fcd2caebd16006a0a66162fc8707ff0e"
# The default of PDF_TRANSLATION_LAYOUT_MODEL_PATH
TARGET = Path(__file__).resolve().parent.parent / "ml-models/pp-doclayout-plus-l/inference.onnx"


def checksum(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def download(url: str = URL, target: Path = TARGET, expected: str = SHA256) -> None:
    if target.is_file() and checksum(target) == expected:
        print(f"Already there: {target}")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")  # the agent never sees a half-written model
    print(f"Downloading to {target} ...")
    try:
        urllib.request.urlretrieve(url, partial)
        if checksum(partial) != expected:
            sys.exit("The downloaded file does not match its checksum; nothing was installed.")
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    print("Done.")


if __name__ == "__main__":
    download()
