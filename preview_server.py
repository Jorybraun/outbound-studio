"""Serve the example-only Studio preview on loopback, without starting a worker."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from sys import argv
from urllib.parse import urlsplit


class Preview(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(403)
            return
        if urlsplit(self.path).path in ("/", "/preview"):
            self.send_response(302)
            self.send_header("Location", "/preview.html")
            self.end_headers()
            return
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        )
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    root = Path(__file__).resolve().parent / "out"
    if not (root / "preview.html").is_file():
        raise SystemExit("Build the UI before starting the preview.")
    port = int(argv[1]) if len(argv) > 1 else 4179
    with ThreadingHTTPServer(
        ("127.0.0.1", port), partial(Preview, directory=str(root))
    ) as server:
        print(f"Loop preview http://127.0.0.1:{port}/preview.html", flush=True)
        server.serve_forever()
