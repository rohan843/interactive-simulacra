import http.client
import json
import sys
import tempfile
import threading
import unittest
from functools import partial
from http.server import HTTPServer
from pathlib import Path
from unittest.mock import patch

import duckdb


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ui-server"))
import server


class ViewerServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.connection = duckdb.connect(":memory:")
        cls.connection.execute((ROOT / "simulation-db" / "schema.sql").read_text())
        cls.connection.execute(
            "INSERT INTO simulation_runs VALUES (0, 'original'), (1, 'branch'), (2, 'empty')"
        )
        cls.connection.execute(
            """
            INSERT INTO snapshots VALUES
                (0, 1, '2026-02-13 09:00:00'),
                (0, 0, '2026-02-13 06:00:00'),
                (1, 0, '2026-02-14 06:00:00')
            """
        )
        cls.connection.execute("INSERT INTO run_branches VALUES (1, 0, 1)")
        cls.connection.execute(
            """
            INSERT INTO snapshot_agent_states VALUES
                (0, 0, 'alice', 1, 2, '🙂', 'walking'),
                (0, 0, 'bob', 3, 4, '', 'idle')
            """
        )
        cls.connection.execute(
            "INSERT INTO text_data_table VALUES ('b_0', 'second'), ('a_0', 'first')"
        )
        cls.connection.execute(
            "INSERT INTO notes VALUES (1, 'b_0'), (2, 'a_0'), (3, 'a_0'), (4, 'b_0'), (5, 'a_0')"
        )
        cls.connection.execute(
            """
            INSERT INTO snapshot_note_states VALUES
                (0, 0, 1, 'alice', NULL, NULL),
                (0, 0, 2, 'alice', NULL, NULL),
                (0, 0, 5, NULL, 10, 11),
                (0, 0, 4, NULL, 8, 9),
                (0, 0, 3, NULL, 6, 7)
            """
        )
        cls.httpd = HTTPServer(
            ("127.0.0.1", 0), partial(server.RequestHandler, connection=cls.connection)
        )
        cls.thread = threading.Thread(target=cls.httpd.serve_forever)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.thread.join()
        cls.httpd.server_close()
        cls.connection.close()

    def request(self, path, method="GET"):
        connection = http.client.HTTPConnection("127.0.0.1", self.httpd.server_port)
        try:
            connection.request(method, path)
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_runs_and_snapshots(self):
        status, _, body = self.request("/api/runs")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [
            {"run_id": 0, "run_name": "original", "parent_snapshot": None},
            {"run_id": 1, "run_name": "branch",
             "parent_snapshot": {"run_id": 0, "snapshot_sequence": 1}},
            {"run_id": 2, "run_name": "empty", "parent_snapshot": None},
        ])
        status, _, body = self.request("/api/runs/0/snapshots")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [
            {"snapshot_sequence": 0, "sys_time": "2026-02-13T06:00:00"},
            {"snapshot_sequence": 1, "sys_time": "2026-02-13T09:00:00"},
        ])
        self.assertEqual(json.loads(self.request("/api/runs/2/snapshots")[2]), [])

    def test_state_projection_and_notes(self):
        status, _, body = self.request("/api/runs/0/snapshots/0/state")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {
            "alice": {"tile": {"x": 1, "y": 2}, "emoji": "🙂",
                      "action_desc": "walking", "pvt_notes": ["first", "second"]},
            "bob": {"tile": {"x": 3, "y": 4}, "emoji": "",
                    "action_desc": "idle", "pvt_notes": []},
            "sys_time": "2026-02-13T06:00:00",
            "notes_list": [
                {"tile": {"x": 6, "y": 7}, "content": "first"},
                {"tile": {"x": 10, "y": 11}, "content": "first"},
                {"tile": {"x": 8, "y": 9}, "content": "second"},
            ],
        })
        self.assertEqual(json.loads(self.request("/api/runs/1/snapshots/0/state")[2]),
                         {"sys_time": "2026-02-14T06:00:00", "notes_list": []})

    def test_missing_and_invalid_ids(self):
        for path in ("/api/runs/9/snapshots", "/api/runs/0/snapshots/9/state",
                     "/api/runs/2/snapshots/0/state", "/api/runs/-1/snapshots",
                     "/api/runs/9223372036854775808/snapshots",
                     "/api/runs/" + "9" * 100 + "/snapshots", "/api/unknown"):
            with self.subTest(path=path):
                status, _, body = self.request(path)
                self.assertEqual(status, 404)
                self.assertIn("error", json.loads(body))

    def test_static_paths(self):
        status, headers, _ = self.request("/")
        self.assertEqual((status, headers["Location"]), (302, "/map-ui/"))
        status, headers, _ = self.request("/map-ui")
        self.assertEqual((status, headers["Location"]), (302, "/map-ui/"))
        for path in ("/map-ui/", "/map-ui/viewer.js",
                     "/map-ui/map-assets/location-metadata.json"):
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 200)
        for path in ("/simulation-db/simulation.duckdb",
                     "/map-ui/%2e%2e/simulation-db/simulation.duckdb",
                     "/api/runs"):
            with self.subTest(path=path):
                self.assertEqual(self.request(path, "HEAD")[0], 404)
        self.assertEqual(self.request("/map-ui/%2e%2e/simulation-db/simulation.duckdb")[0], 404)
        self.assertEqual(self.request("/map-ui/ui-state.json")[0], 404)

    def test_missing_database_does_not_get_created(self):
        with tempfile.TemporaryDirectory() as directory:
            missing = Path(directory) / "missing.duckdb"
            with patch.object(server, "DATABASE", missing):
                with self.assertRaises(duckdb.IOException):
                    server.main()
            self.assertFalse(missing.exists())


if __name__ == "__main__":
    unittest.main()
