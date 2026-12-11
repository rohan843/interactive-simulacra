import importlib.util
import json
import unittest
from pathlib import Path

import duckdb


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "seed_follow_demo", ROOT / "simulation-db" / "seed_follow_demo.py"
)
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)


class FollowDemoTests(unittest.TestCase):
    def test_independent_run_has_one_moving_agent_and_walkable_route(self):
        state = json.loads(demo.STATE_PATH.read_text(encoding="utf-8"))
        map_data = json.loads(demo.MAP_PATH.read_text(encoding="utf-8"))
        with duckdb.connect(":memory:") as connection:
            connection.execute((ROOT / "simulation-db" / "schema.sql").read_text())
            connection.execute("INSERT INTO simulation_runs VALUES (0, 'existing')")
            run_id, count = demo.seed(connection, state, map_data)
            self.assertEqual((run_id, count), (1, 97))
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM run_branches").fetchone()[0], 0)
            times = connection.execute(
                "SELECT MIN(sys_time), MAX(sys_time) FROM snapshots WHERE run_id = ?", [run_id]
            ).fetchone()
            self.assertEqual((times[0].hour, times[1].hour), (6, 22))
            movers = connection.execute(
                """SELECT agent_name FROM snapshot_agent_states WHERE run_id = ?
                   GROUP BY agent_name HAVING COUNT(DISTINCT (tile_x, tile_y)) > 1""",
                [run_id],
            ).fetchall()
            self.assertEqual(movers, [(demo.AGENT,)])
            positions = connection.execute(
                """SELECT tile_x, tile_y FROM snapshot_agent_states
                   WHERE run_id = ? AND agent_name = ? ORDER BY snapshot_sequence""",
                [run_id, demo.AGENT],
            ).fetchall()
            self.assertTrue(all(point in positions for point in demo.WAYPOINTS))
            collision = next(layer["data"] for layer in map_data["layers"]
                             if layer["name"] == "Collisions")
            self.assertTrue(all(not collision[y * map_data["width"] + x] for x, y in positions))
            with self.assertRaisesRegex(ValueError, "already exists"):
                demo.seed(connection, state, map_data)
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM simulation_runs").fetchone()[0], 2)


if __name__ == "__main__":
    unittest.main()
