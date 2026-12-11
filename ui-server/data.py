"""Read recorded runs and reconstruct UI snapshots from DuckDB."""

import duckdb


def list_runs(connection: duckdb.DuckDBPyConnection) -> list[dict]:
    rows = connection.execute(
        """
        SELECT r.run_id, r.run_name, b.parent_run_id, b.parent_snapshot_sequence
        FROM simulation_runs AS r
        LEFT JOIN run_branches AS b ON b.child_run_id = r.run_id
        ORDER BY r.run_id
        """
    ).fetchall()
    return [
        {
            "run_id": run_id,
            "run_name": run_name,
            "parent_snapshot": (
                {"run_id": parent_run, "snapshot_sequence": parent_sequence}
                if parent_run is not None
                else None
            ),
        }
        for run_id, run_name, parent_run, parent_sequence in rows
    ]


def list_snapshots(
    connection: duckdb.DuckDBPyConnection, run_id: int
) -> list[dict] | None:
    if connection.execute(
        "SELECT 1 FROM simulation_runs WHERE run_id = ?", [run_id]
    ).fetchone() is None:
        return None

    rows = connection.execute(
        """
        SELECT snapshot_sequence, sys_time FROM snapshots
        WHERE run_id = ? ORDER BY snapshot_sequence
        """,
        [run_id],
    ).fetchall()
    return [
        {"snapshot_sequence": sequence, "sys_time": timestamp.isoformat()}
        for sequence, timestamp in rows
    ]


def get_snapshot_state(
    connection: duckdb.DuckDBPyConnection, run_id: int, sequence: int
) -> dict | None:
    timestamp = connection.execute(
        "SELECT sys_time FROM snapshots WHERE run_id = ? AND snapshot_sequence = ?",
        [run_id, sequence],
    ).fetchone()
    if timestamp is None:
        return None

    agents = connection.execute(
        """
        SELECT agent_name, tile_x, tile_y, emoji, action_desc
        FROM snapshot_agent_states
        WHERE run_id = ? AND snapshot_sequence = ?
        ORDER BY agent_name
        """,
        [run_id, sequence],
    ).fetchall()
    state = {}
    for name, x, y, emoji, action in agents:
        if name in ("sys_time", "notes_list"):
            raise ValueError(f"Agent name conflicts with UI state key: {name}")
        state[name] = {
            "tile": {"x": x, "y": y},
            "emoji": emoji,
            "action_desc": action,
            "pvt_notes": [],
        }
    state["sys_time"] = timestamp[0].isoformat()
    state["notes_list"] = []

    notes = connection.execute(
        """
        SELECT p.agent_name, p.tile_x, p.tile_y, t.text_string
        FROM snapshot_note_states AS p
        JOIN notes AS n ON n.note_id = p.note_id
        JOIN text_data_table AS t ON t.text_string_id = n.text_string_id
        WHERE p.run_id = ? AND p.snapshot_sequence = ?
        ORDER BY t.text_string_id, p.note_id
        """,
        [run_id, sequence],
    ).fetchall()
    for agent_name, x, y, text in notes:
        if agent_name is None:
            state["notes_list"].append({"tile": {"x": x, "y": y}, "content": text})
        else:
            state[agent_name]["pvt_notes"].append(text)
    return state
