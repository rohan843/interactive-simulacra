"""Seed the empty local DuckDB with small, deterministic UI test data."""

import hashlib
import json
from datetime import datetime, timedelta
from pathlib import Path

import duckdb


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = Path(__file__).with_name("simulation.duckdb")
STATE_PATH = Path(__file__).with_name("demo-initial-state.json")
MAP_PATH = ROOT / "map-ui" / "map-assets" / "the_ville_jan7-2.json"
RUNS = (
    (0, "Demo: original timeline"),
    (1, "Demo: branch from run 0"),
    (2, "Demo: independent timeline"),
)
SNAPSHOT_COUNT = 15
INTERVAL = timedelta(hours=3)
BRANCH_PARENT = (1, 0, 5)
TABLES = (
    "simulation_runs",
    "snapshots",
    "run_branches",
    "snapshot_agent_states",
    "text_data_table",
    "notes",
    "snapshot_note_states",
)

# Different physical notes can share the same immutable text.
NOTE_TEXTS = {
    1001: "Do breathing exercises early morning twice a week.",
    1002: "Shop will open at 11am.",
    1003: "Demo note: meet at the park.",
    1101: "Demo branch note: meet at the cafe.",
    2001: "Do breathing exercises early morning twice a week.",
    2002: "Shop will open at 11am.",
    2003: "Demo note: meet at the park.",
}


def build_text_rows():
    ids_by_text = {}
    rows_by_id = {}
    for text in NOTE_TEXTS.values():
        if text in ids_by_text:
            continue
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
        suffix = 0
        while True:
            text_id = f"{digest}_{suffix}"
            existing = rows_by_id.get(text_id)
            if existing is None:
                rows_by_id[text_id] = text
                ids_by_text[text] = text_id
                break
            if existing == text:
                ids_by_text[text] = text_id
                break
            suffix += 1
    return ids_by_text, sorted(rows_by_id.items())


def world_note(note_id, x, y):
    return note_id, None, x, y


def private_note(note_id, agent_name):
    return note_id, agent_name, None, None


def placements_for(run_id, sequence):
    placements = [private_note(1001 if run_id != 2 else 2001, "latoya williams")]

    if run_id == 0:
        if sequence == 0:
            placements.append(world_note(1002, 77, 44))
        elif sequence <= 2:
            placements.append(world_note(1002, 77, 44))
        elif sequence <= 5:
            placements.append(private_note(1002, "giorgio rossi"))
        if 4 <= sequence <= 8:
            placements.append(world_note(1003, 28 + sequence % 3, 46))
        elif sequence >= 9:
            placements.append(private_note(1003, "rajiv patel"))
    elif run_id == 1:
        if sequence == 0:
            placements.extend((
                private_note(1002, "giorgio rossi"),
                world_note(1003, 29, 46),
                private_note(1101, "isabella rodriguez"),
            ))
        elif sequence <= 2:
            placements.append(private_note(1002, "giorgio rossi"))
            placements.append(private_note(1003, "rajiv patel"))
            placements.append(private_note(1101, "isabella rodriguez"))
        elif sequence <= 5:
            placements.append(world_note(1003, 29, 46))
            placements.append(world_note(1101, 78, 22))
        elif sequence <= 8:
            placements.append(private_note(1101, "arthur burton"))
    else:
        if sequence <= 2:
            placements.append(world_note(2002, 77, 44))
        elif sequence <= 4:
            placements.append(private_note(2002, "giorgio rossi"))
        if 4 <= sequence <= 8:
            placements.append(world_note(2003, 84, 48))
        elif sequence >= 9:
            placements.append(private_note(2003, "ayesha khan"))
    return placements


def main():
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    map_data = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    base_time = datetime.fromisoformat(state["sys_time"])
    width, height = map_data["width"], map_data["height"]
    agents = {
        name: value
        for name, value in state.items()
        if name not in ("sys_time", "notes_list")
    }
    if len(agents) != 25 or (width, height) != (140, 100):
        raise ValueError("Unexpected source state or map dimensions")
    if base_time != datetime(2026, 2, 13, 6):
        raise ValueError("Expected the sample state to start Feb 13 at 06:00")

    connection = duckdb.connect(str(DB_PATH))
    try:
        for table in TABLES:
            count = connection.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
            if count:
                raise RuntimeError(
                    f"Refusing to seed non-empty table {table!r} ({count} rows)"
                )

        times = {}
        snapshot_rows = []
        for run_id, _ in RUNS:
            start = base_time + INTERVAL * BRANCH_PARENT[2] if run_id == 1 else base_time
            for sequence in range(SNAPSHOT_COUNT):
                timestamp = start + INTERVAL * sequence
                times[(run_id, sequence)] = timestamp
                snapshot_rows.append((run_id, sequence, timestamp))

        ordered_agents = sorted(agents)
        agent_states = {}
        agent_rows = []
        for run_id, _ in RUNS:
            for sequence in range(SNAPSHOT_COUNT):
                if run_id == 0 and sequence == 0:
                    states = {
                        name: {
                            "tile": (value["tile"]["x"], value["tile"]["y"]),
                            "emoji": value["emoji"],
                            "action_desc": value["action_desc"],
                        }
                        for name, value in agents.items()
                    }
                elif run_id == 1 and sequence == 0:
                    states = {
                        name: dict(value)
                        for name, value in agent_states[(0, BRANCH_PARENT[2])].items()
                    }
                    isabella = states["isabella rodriguez"]
                    isabella["tile"] = (
                        (isabella["tile"][0] + 1) % width,
                        isabella["tile"][1],
                    )
                    isabella["emoji"] = "💌"
                    isabella["action_desc"] = "Demo branch starts with a changed state"
                elif run_id == 2 and sequence == 0:
                    states = {
                        name: {
                            "tile": (value["tile"]["x"], value["tile"]["y"]),
                            "emoji": value["emoji"],
                            "action_desc": "Independent demo run begins",
                        }
                        for name, value in agents.items()
                    }
                else:
                    start_states = (
                        agent_states[(0, BRANCH_PARENT[2])]
                        if run_id == 1
                        else {
                            name: {
                                "tile": (value["tile"]["x"], value["tile"]["y"]),
                                "emoji": value["emoji"],
                                "action_desc": value["action_desc"],
                            }
                            for name, value in agents.items()
                        }
                    )
                    states = {}
                    for index, name in enumerate(ordered_agents):
                        start_x, start_y = start_states[name]["tile"]
                        x = (start_x + sequence * 3 + index) % width
                        y = (start_y + sequence * 2 + index) % height
                        timestamp = times[(run_id, sequence)]
                        action = (
                            "Valentine's Day demo snapshot "
                            f"{sequence:02d}"
                            if timestamp.date() == datetime(2026, 2, 14).date()
                            else f"Demo activity {sequence:02d}"
                        )
                        emojis = ("🚶", "📚", "☕", "😴", "📝")
                        states[name] = {
                            "tile": (x, y),
                            "emoji": emojis[(index + sequence + run_id) % len(emojis)],
                            "action_desc": action,
                        }

                agent_states[(run_id, sequence)] = states
                for name in ordered_agents:
                    value = states[name]
                    x, y = value["tile"]
                    if not (0 <= x < width and 0 <= y < height):
                        raise ValueError(f"Generated out-of-map tile for {name}")
                    agent_rows.append(
                        (run_id, sequence, name, x, y,
                         value["emoji"], value["action_desc"])
                    )

        note_state_rows = []
        for run_id, _ in RUNS:
            for sequence in range(SNAPSHOT_COUNT):
                placements = placements_for(run_id, sequence)
                note_ids = [placement[0] for placement in placements]
                if len(note_ids) != len(set(note_ids)):
                    raise ValueError(f"Duplicate note in snapshot {(run_id, sequence)}")
                for note_id, agent_name, tile_x, tile_y in placements:
                    if tile_x is not None and not (
                        0 <= tile_x < width and 0 <= tile_y < height
                    ):
                        raise ValueError(f"Generated out-of-map note {note_id}")
                    note_state_rows.append(
                        (run_id, sequence, note_id, agent_name, tile_x, tile_y)
                    )

        text_ids, text_rows = build_text_rows()
        note_rows = [
            (note_id, text_ids[text])
            for note_id, text in sorted(NOTE_TEXTS.items())
        ]

        connection.execute("BEGIN TRANSACTION")
        try:
            connection.executemany("INSERT INTO simulation_runs VALUES (?, ?)", RUNS)
            connection.executemany(
                "INSERT INTO snapshots VALUES (?, ?, ?)", snapshot_rows
            )
            connection.execute(
                "INSERT INTO run_branches VALUES (?, ?, ?)", BRANCH_PARENT
            )
            connection.executemany(
                "INSERT INTO snapshot_agent_states VALUES (?, ?, ?, ?, ?, ?, ?)",
                agent_rows,
            )
            connection.executemany("INSERT INTO text_data_table VALUES (?, ?)", text_rows)
            connection.executemany("INSERT INTO notes VALUES (?, ?)", note_rows)
            connection.executemany(
                "INSERT INTO snapshot_note_states VALUES (?, ?, ?, ?, ?, ?)",
                note_state_rows,
            )
            connection.execute("COMMIT")
        except Exception:
            connection.execute("ROLLBACK")
            raise

        print(f"Seeded {DB_PATH} with DuckDB {duckdb.__version__}")
        print(
            f"{len(RUNS)} runs, {len(snapshot_rows)} snapshots, "
            f"{len(agent_rows)} agent states, {len(note_rows)} notes, "
            f"{len(text_rows)} shared text strings, "
            f"{len(note_state_rows)} note placements"
        )
        print(
            "Run 1 branches from run 0 snapshot 5; "
            f"Valentine's Day is {times[(0, 8)]:%Y-%m-%d}."
        )
        for run_id, _ in RUNS:
            print(
                f"Run {run_id}: {times[(run_id, 0)]:%Y-%m-%d %H:%M} "
                f"to {times[(run_id, SNAPSHOT_COUNT - 1)]:%Y-%m-%d %H:%M}"
            )
    finally:
        connection.close()


if __name__ == "__main__":
    main()
