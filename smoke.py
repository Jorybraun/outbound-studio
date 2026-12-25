"""Isolated local browser fixture server, with no access to real accounts."""

import os
import tempfile
from pathlib import Path
from fixtures import make_fixture
import uvicorn

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        root = Path(d) / "example"
        make_fixture(root)
        os.environ.update(
            STUDIO_SOURCE=str(root),
            STUDIO_DB=str(root / "test.sqlite3"),
            STUDIO_PORT="4178",
        )
        uvicorn.run("server:app", host="127.0.0.1", port=4178, access_log=False)
