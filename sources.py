"""Locate operator-provided read-only sources independently of the UI server."""

import os
import json
from pathlib import Path


def source_root():
    file = Path(__file__).with_name("sources.local.json")
    if "STUDIO_SOURCE" in os.environ:
        return Path(os.environ["STUDIO_SOURCE"]).expanduser().resolve()
    if file.is_file():
        return Path(json.loads(file.read_text())["source"]).expanduser().resolve()
    return Path(__file__).resolve().parent / "sources"
