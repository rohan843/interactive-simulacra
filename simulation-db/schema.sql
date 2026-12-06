-- Apply once to a new DuckDB database. IDs are supplied by the simulation.
BEGIN TRANSACTION;

CREATE TABLE simulation_runs (
    run_id BIGINT PRIMARY KEY CHECK (run_id >= 0),
    run_name VARCHAR NOT NULL
);

-- sys_time is a wall-clock timestamp in the single simulation timezone.
CREATE TABLE snapshots (
    run_id BIGINT NOT NULL,
    snapshot_sequence BIGINT NOT NULL CHECK (snapshot_sequence >= 0),
    sys_time TIMESTAMP NOT NULL,
    PRIMARY KEY (run_id, snapshot_sequence),
    FOREIGN KEY (run_id) REFERENCES simulation_runs (run_id)
);

CREATE TABLE run_branches (
    child_run_id BIGINT PRIMARY KEY,
    parent_run_id BIGINT NOT NULL,
    parent_snapshot_sequence BIGINT NOT NULL,
    FOREIGN KEY (child_run_id) REFERENCES simulation_runs (run_id),
    FOREIGN KEY (parent_run_id, parent_snapshot_sequence)
        REFERENCES snapshots (run_id, snapshot_sequence),
    CHECK (parent_run_id < child_run_id)
);

CREATE TABLE snapshot_agent_states (
    run_id BIGINT NOT NULL,
    snapshot_sequence BIGINT NOT NULL,
    agent_name VARCHAR NOT NULL,
    tile_x INTEGER NOT NULL CHECK (tile_x >= 0),
    tile_y INTEGER NOT NULL CHECK (tile_y >= 0),
    emoji VARCHAR NOT NULL,
    action_desc VARCHAR NOT NULL,
    PRIMARY KEY (run_id, snapshot_sequence, agent_name),
    FOREIGN KEY (run_id, snapshot_sequence)
        REFERENCES snapshots (run_id, snapshot_sequence)
);

-- Text IDs are generated as a hash plus a collision-disambiguating suffix.
CREATE TABLE text_data_table (
    text_string_id VARCHAR PRIMARY KEY,
    text_string VARCHAR NOT NULL
);

CREATE TABLE notes (
    note_id BIGINT PRIMARY KEY,
    text_string_id VARCHAR NOT NULL,
    FOREIGN KEY (text_string_id) REFERENCES text_data_table (text_string_id)
);

CREATE TABLE snapshot_note_states (
    run_id BIGINT NOT NULL,
    snapshot_sequence BIGINT NOT NULL,
    note_id BIGINT NOT NULL,
    agent_name VARCHAR,
    tile_x INTEGER,
    tile_y INTEGER,
    PRIMARY KEY (run_id, snapshot_sequence, note_id),
    FOREIGN KEY (run_id, snapshot_sequence)
        REFERENCES snapshots (run_id, snapshot_sequence),
    FOREIGN KEY (note_id) REFERENCES notes (note_id),
    FOREIGN KEY (run_id, snapshot_sequence, agent_name)
        REFERENCES snapshot_agent_states (run_id, snapshot_sequence, agent_name),
    CHECK (
        (agent_name IS NOT NULL AND tile_x IS NULL AND tile_y IS NULL)
        OR
        (agent_name IS NULL AND tile_x IS NOT NULL AND tile_y IS NOT NULL
            AND tile_x >= 0 AND tile_y >= 0)
    )
);

COMMIT;
