"""
SigerGreen Logistics: Server REST API & Aplikasi Web Bandar Lampung
"""

import json
import mimetypes
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from backend.config import DEFAULT_PORT, FRONTEND_DIR
from backend.db import init_db
from backend.handlers import APIError, handle_api_request

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class SigerGreenHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        sys.stderr.write(f"[SigerGreen] {self.address_string()} - {format % args}\n")

    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            raise APIError(400, "Format JSON tidak valid.")

    def _dispatch_api(self, method: str) -> None:
        try:
            body = self._read_json_body() if method in ("POST", "PUT", "PATCH") else None
            headers = {k: v for k, v in self.headers.items()}
            status, payload = handle_api_request(method, self.path, headers, body)
            self._send_json(status, payload)
        except APIError as exc:
            self._send_json(exc.status, {"error": exc.message})
        except Exception as exc:
            self._send_json(500, {"error": f"Kesalahan server: {exc}"})

    def _serve_static(self) -> None:
        parsed_path = urlparse(self.path).path
        rel = parsed_path.lstrip("/") or "index.html"
        safe_path = os.path.normpath(os.path.join(FRONTEND_DIR, rel))
        if not safe_path.startswith(os.path.normpath(FRONTEND_DIR)):
            self._send_json(403, {"error": "Akses ditolak."})
            return
        if os.path.isdir(safe_path) or not os.path.exists(safe_path):
            safe_path = os.path.join(FRONTEND_DIR, "index.html")
        mime, _ = mimetypes.guess_type(safe_path)
        mime = mime or "application/octet-stream"
        if mime.startswith("text/") or mime == "application/javascript":
            mime = f"{mime}; charset=utf-8"
        with open(safe_path, "rb") as f:
            content = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        if urlparse(self.path).path.startswith("/api/"):
            self._dispatch_api("GET")
        else:
            self._serve_static()

    def do_POST(self) -> None:
        self._dispatch_api("POST")

    def do_PUT(self) -> None:
        self._dispatch_api("PUT")

    def do_DELETE(self) -> None:
        self._dispatch_api("DELETE")


def create_server(host: str = "127.0.0.1", port: int = DEFAULT_PORT) -> ThreadingHTTPServer:
    init_db()
    return ThreadingHTTPServer((host, port), SigerGreenHandler)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT
    host = os.environ.get("HOST", "127.0.0.1")
    server = create_server(host, port)
    print(f"SigerGreen Logistics berjalan di http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
        server.server_close()
