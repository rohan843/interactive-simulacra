"""Serve the map UI and read-only simulation APIs on localhost."""

import json
import re
import sys
import traceback
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

import duckdb

import data


ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "simulation-db" / "simulation.duckdb"
UI_DIRECTORY = ROOT / "map-ui"
MAX_ID = 2**63 - 1


class RequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, connection: duckdb.DuckDBPyConnection, **kwargs):
        self.db_connection = connection
        super().__init__(*args, directory=str(UI_DIRECTORY), **kwargs)

    def json_response(self, status: int, payload: object) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path == "/api" or path.startswith("/api/"):
            try:
                self.handle_api(path)
            except (duckdb.Error, ValueError, KeyError):
                traceback.print_exc(file=sys.stderr)
                self.json_response(500, {"error": "Failed to read simulation data"})
        elif path in ("/", "/map-ui"):
            self.send_response(302)
            self.send_header("Location", "/map-ui/")
            self.end_headers()
        elif path.startswith("/map-ui/"):
            self.path = self.path[len("/map-ui"):]
            super().do_GET()
        else:
            self.send_error(404, "Not found")

    def handle_api(self, path: str) -> None:
        if path == "/api/runs":
            self.json_response(200, data.list_runs(self.db_connection))
            return

        match = re.fullmatch(r"/api/runs/([0-9]+)/snapshots(?:/([0-9]+)/state)?", path)
        if match is None or any(
            len(value) > 19 or int(value) > MAX_ID
            for value in match.groups() if value is not None
        ):
            self.json_response(404, {"error": "Not found"})
            return

        run_id = int(match.group(1))
        sequence = match.group(2)
        if sequence is None:
            result = data.list_snapshots(self.db_connection, run_id)
        else:
            result = data.get_snapshot_state(self.db_connection, run_id, int(sequence))
        if result is None:
            self.json_response(404, {"error": "Run or snapshot not found"})
        else:
            self.json_response(200, result)

    def do_HEAD(self) -> None:
        path = urlsplit(self.path).path
        if path in ("/", "/map-ui"):
            self.send_response(302)
            self.send_header("Location", "/map-ui/")
            self.end_headers()
        elif path.startswith("/map-ui/"):
            self.path = self.path[len("/map-ui"):]
            super().do_HEAD()
        else:
            self.send_error(404, "Not found")


def main() -> None:
    with duckdb.connect(str(DATABASE), read_only=True) as connection:
        handler = partial(RequestHandler, connection=connection)
        with HTTPServer(("127.0.0.1", 8765), handler) as server:
            print("Serving http://127.0.0.1:8765/map-ui/", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
