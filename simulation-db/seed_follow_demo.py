"""Add an independent, collision-aware day-out recording to an existing database."""

import json
from collections import deque
from datetime import datetime, timedelta
from pathlib import Path

import duckdb


ROOT = Path(__file__).resolve().parents[1]
DATABASE = Path(__file__).with_name("simulation.duckdb")
STATE_PATH = Path(__file__).with_name("demo-initial-state.json")
MAP_PATH = ROOT / "map-ui" / "map-assets" / "the_ville_jan7-2.json"
RUN_NAME = "Demo: Latoya's day out"
AGENT = "latoya williams"
WAYPOINTS = ((77, 22), (28, 46), (29, 25))  # Cafe, park, co-living space.
LEG_STEPS = (36, 24, 36)


def shortest_path(start, end, width, height, blocked):
    queue = deque([start])
    previous = {start: None}
    while queue:
        x, y = queue.popleft()
        if (x, y) == end:
            path = []
            point = (x, y)
            while point is not None:
                path.append(point)
                point = previous[point]
            return list(reversed(path))
        for point in ((x + 1, y), (x, y + 1), (x - 1, y), (x, y - 1)):
            px, py = point
            if (0 <= px < width and 0 <= py < height and
                    point not in blocked and point not in previous):
                previous[point] = (x, y)
                queue.append(point)
    raise ValueError(f"No walkable route from {start} to {end}")


def build_demo(state, map_data):
    agents = {name: value for name, value in state.items()
              if name not in ("sys_time", "notes_list")}
    if AGENT not in agents:
        raise ValueError(f"Missing demo agent: {AGENT}")
    width, height = map_data["width"], map_data["height"]
    collisions = next(layer["data"] for layer in map_data["layers"]
                      if layer["name"] == "Collisions")
    if len(collisions) != width * height:
        raise ValueError("Invalid collision layer dimensions")
    blocked = {(i % width, i // width) for i, tile in enumerate(collisions) if tile}
    blocked.update((agent["tile"]["x"], agent["tile"]["y"])
                   for name, agent in agents.items() if name != AGENT)
    start = (agents[AGENT]["tile"]["x"], agents[AGENT]["tile"]["y"])
    if start in blocked or any(point in blocked for point in WAYPOINTS):
        raise ValueError("A demo route endpoint is blocked")

    positions = [start]
    for destination, steps in zip(WAYPOINTS, LEG_STEPS):
        path = shortest_path(positions[-1], destination, width, height, blocked)
        positions.extend(path[i * (len(path) - 1) // steps]
                         for i in range(1, steps + 1))

    start_time = datetime.fromisoformat(state["sys_time"])
    snapshots = []
    agent_states = []
    for sequence, position in enumerate(positions):
        snapshots.append((sequence, start_time + timedelta(minutes=10 * sequence)))
        action = ("Walking to Hobbs Cafe" if sequence <= 36 else
                  "Walking to Johnson Park" if sequence <= 60 else
                  "Walking home")
        for name, agent in agents.items():
            x, y = position if name == AGENT else (agent["tile"]["x"], agent["tile"]["y"])
            agent_states.append((sequence, name, x, y,
                                 "🚶" if name == AGENT else agent["emoji"],
                                 action if name == AGENT else "Staying in place"))
    return snapshots, agent_states


def seed(connection, state, map_data):
    snapshots, agent_states = build_demo(state, map_data)
    connection.execute("BEGIN TRANSACTION")
    try:
        if connection.execute(
            "SELECT 1 FROM simulation_runs WHERE run_name = ?", [RUN_NAME]
        ).fetchone():
            raise ValueError(f"Run already exists: {RUN_NAME}")
        run_id = connection.execute(
            "SELECT COALESCE(MAX(run_id), -1) + 1 FROM simulation_runs"
        ).fetchone()[0]
        connection.execute("INSERT INTO simulation_runs VALUES (?, ?)", [run_id, RUN_NAME])
        connection.executemany("INSERT INTO snapshots VALUES (?, ?, ?)",
                               [(run_id, *row) for row in snapshots])
        connection.executemany("INSERT INTO snapshot_agent_states VALUES (?, ?, ?, ?, ?, ?, ?)",
                               [(run_id, *row) for row in agent_states])
        connection.execute("COMMIT")
    except Exception:
        connection.execute("ROLLBACK")
        raise
    return run_id, len(snapshots)


def main():
    if not DATABASE.is_file():
        raise FileNotFoundError(f"Database not found: {DATABASE}")
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    map_data = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    with duckdb.connect(str(DATABASE)) as connection:
        run_id, count = seed(connection, state, map_data)
    print(f"Added independent run {run_id}: {RUN_NAME} ({count} snapshots).")


if __name__ == "__main__":
    main()
