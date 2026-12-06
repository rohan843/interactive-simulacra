# System architecture

The target system is a viewer for **recorded simulation output**, not a
controller or real-time monitor for the simulation. The server, populated
DuckDB database and API described below are **planned**, not implemented. The
database DDL is available in [schema.sql](./simulation-db/schema.sql). An empty
local database has been initialized at `simulation-db/simulation.duckdb`; it is
Git-ignored and is not included in clones. Today the browser loads
[ui-state.json](./map-ui/ui-state.json) as a static snapshot; editing it requires
a page reload.

The local database was created using DuckDB 2.0.1 in the project virtual
environment. From the project folder, install that version if needed and inspect
the database read-only with:

```powershell
.\.venv\Scripts\python.exe -m pip install duckdb==2.0.1
.\.venv\Scripts\python.exe -c "import duckdb; c = duckdb.connect(r'simulation-db\simulation.duckdb', read_only=True); print(c.execute('SHOW TABLES').fetchall()); c.close()"
```

## 1. Planned system overview

```mermaid
flowchart LR
    Simulation["Separate simulation<br/>produces recorded output"]
    DB[("DuckDB recording<br/>runs, snapshots, state, text")]
    Server["Python server<br/>data access + REST API"]
    Assets["UI files and map assets"]
    Browser["Browser UI<br/>HTML, CSS, JS, Phaser"]

    Simulation -->|"writes completed recording"| DB
    DB -->|"server queries recorded data"| Server
    Assets -->|"served over HTTP"| Server
    Browser -->|"HTTP requests"| Server
    Server -->|"UI, assets and JSON responses"| Browser
```

- The simulation runs separately; the viewer neither controls nor monitors it.
  The intended workflow reads completed recordings, not a database being
  written concurrently by another process.
- The server opens DuckDB locally, queries it and serves only requested data
  to the browser. The browser does not download the whole database.
- The existing UI, map and art assets are served over HTTP. The server
  reconstructs the existing UI-state JSON shape for a selected snapshot.
  Exact endpoints and playback behavior are not yet specified.
- DuckDB handles persistent text compression transparently. Compression and
  read performance should be measured with representative output later.
- Streaming or incremental delivery for large recordings can be considered
  later; it is not a requirement for viewing a live simulation.

## 2. Database schema

The diagram describes the entities and relationships defined in
[schema.sql](./simulation-db/schema.sql). `PK` marks primary-key columns and
`FK` marks foreign-key columns. It uses logical type names; the SQL file defines
the exact DuckDB types. A populated database and migrations remain to be built.

```mermaid
erDiagram
    SIMULATION_RUNS {
        integer run_id PK
        string run_name
    }
    SNAPSHOTS {
        integer run_id PK, FK
        integer snapshot_sequence PK
        timestamp sys_time
    }
    RUN_BRANCHES {
        integer child_run_id PK, FK
        integer parent_run_id FK
        integer parent_snapshot_sequence FK
    }
    SNAPSHOT_AGENT_STATES {
        integer run_id PK, FK
        integer snapshot_sequence PK, FK
        string agent_name PK
        integer tile_x
        integer tile_y
        string emoji
        string action_desc
    }
    SNAPSHOT_NOTE_STATES {
        integer run_id PK, FK
        integer snapshot_sequence PK, FK
        id note_id PK, FK
        string agent_name FK "nullable"
        integer tile_x "nullable"
        integer tile_y "nullable"
    }
    NOTES {
        id note_id PK
        string text_string_id FK
    }
    TEXT_DATA_TABLE {
        string text_string_id PK
        string text_string
    }

    SIMULATION_RUNS ||--o{ SNAPSHOTS : contains
    SIMULATION_RUNS ||--o| RUN_BRANCHES : "child run"
    SNAPSHOTS ||--o{ RUN_BRANCHES : "parent snapshot"
    SNAPSHOTS ||--o{ SNAPSHOT_AGENT_STATES : records
    SNAPSHOTS ||--o{ SNAPSHOT_NOTE_STATES : records
    SNAPSHOT_AGENT_STATES o|--o{ SNAPSHOT_NOTE_STATES : "holds when placed with agent"
    NOTES ||--o{ SNAPSHOT_NOTE_STATES : "placed in"
    TEXT_DATA_TABLE ||--o{ NOTES : "text for"
```

### Keys and references

| Table | Primary key | Foreign keys |
| --- | --- | --- |
| `simulation_runs` | `run_id` | None |
| `snapshots` | `(run_id, snapshot_sequence)` | `run_id` references `simulation_runs(run_id)` |
| `run_branches` | `child_run_id` | `child_run_id` references `simulation_runs(run_id)`; `(parent_run_id, parent_snapshot_sequence)` references `snapshots(run_id, snapshot_sequence)` |
| `snapshot_agent_states` | `(run_id, snapshot_sequence, agent_name)` | `(run_id, snapshot_sequence)` references `snapshots` |
| `snapshot_note_states` | `(run_id, snapshot_sequence, note_id)` | `(run_id, snapshot_sequence)` references `snapshots`; `note_id` references `notes`; `(run_id, snapshot_sequence, agent_name)` references `snapshot_agent_states` when held by an agent |
| `notes` | `note_id` | `text_string_id` references `text_data_table(text_string_id)` |
| `text_data_table` | `text_string_id` | None |

All columns are required except `agent_name`, `tile_x` and `tile_y` in
`snapshot_note_states`, as marked in the diagram; agent-state coordinates
are required. The branch table has no nullable parent fields.

### Invariants and semantics

- Run IDs are system-wide unique numeric IDs, allocated incrementally starting
  at 0. Allocation and imports must preserve the ordering rule below.
- Each run is its own timeline; viewing a run shows only its snapshots. An
  original run has no `run_branches` row; a branched run has one row recording
  its parent snapshot. The `child_run_id` primary key permits at most one
  parent per run. A branch's starting snapshot is its own complete state, may
  differ from the parent, and does not implicitly copy or display parent
  snapshots.
- A `run_branches` check constraint requires `parent_run_id < child_run_id`.
  Following parent links therefore always moves to a smaller ID, preventing
  self-parenting and ancestry cycles. Both parent columns are non-null and
  together reference an existing snapshot.
- Insert the parent run and snapshot and the child run before the branch row.
  The creation workflow must keep those writes consistent on failure and
  ensure an intended branch is not left looking like an original run. Test
  the complete workflow against the chosen DuckDB version.
- A snapshot is identified by `(run_id, snapshot_sequence)`. Sequences are
  zero-based and define playback order within a run. `sys_time` is recorded per
  snapshot; intervals may vary and are not derived from the sequence. Time is
  Unix-like, with one global simulation timezone: 6 AM corresponds to sunrise
  in February. No specific real-world timezone or location is required.
  `sys_time` uses DuckDB `TIMESTAMP` without a timezone; its epoch mapping,
  and whether sequence gaps or repeated times are permitted, are not yet decided.
- Every snapshot represents its own complete state, even when immutable text is
  shared. Changes or branching must not alter earlier snapshot states. Atomic
  snapshot writes and completeness validation are needed; a primary key alone
  does not establish that all expected state rows exist.
- Agent names identify agents and must be distinct and stable. The existing
  UI-state JSON uses lowercase names; the exact normalization rule remains to
  be specified. Each agent-state row records the UI fields for one snapshot.
  Coordinates are non-negative; validation against map bounds is deferred to
  ingestion.
- A note ID identifies a physical note across snapshots and branches. A note's
  text is immutable, including after a transfer. Distinct notes may share the
  same text. A note may exist in `notes` without appearing in a snapshot.
- The placement primary key permits **at most one** placement of a note in a
  snapshot. A check constraint must enforce exactly one placement form:
  `agent_name` is non-null and both coordinates are null, **or** `agent_name`
  is null and both coordinates are non-null and non-negative. The agent foreign
  key ensures a holder is present in that snapshot. Note lifecycle rules and
  which notes must appear in each snapshot remain undecided.
- Text is shared by reference through `text_string_id`, a string ID generated
  from a hash plus a suffix such as `_0` or `_1`. To look up or insert text,
  calculate its hash and compare the actual text against the candidate IDs
  for that hash: reuse a matching ID, or allocate an unused suffix on a
  collision. The ingestion workflow must enforce this and use a stable hash
  algorithm and encoding; these are not enforced by the DDL. DuckDB compression
  is internal; no application decompression is needed.
- The current JSON uses ordered arrays for private and world notes. The schema
  has no note-order column. The server will sort notes by `text_string_id`,
  then `note_id` to break ties. The current UI gives the earlier array entry
  priority, so this order will determine the winner when world notes overlap.
  Physical note IDs allow distinct notes with identical content, including at
  the same tile.
- Database constraints enforce keys, references, placement shape and the
  parent-ID ordering check. Rules such as immutable note text, complete
  snapshots and sequence policy require appropriate write-path validation or
  additional enforcement.

The branch table avoids the circular table-definition dependency between runs
and snapshots. A minimal test with DuckDB 2.0.1 confirmed that both branch
foreign keys can be created and that a missing parent snapshot is rejected.
The schema DDL is implemented; the complete ingestion workflow remains to be
implemented and tested.
The simulation is expected to follow the parent-ID ordering rule; the database
check guards against violations. A one-time ingestion workflow will be designed
later.

### UI-state projection

For a selected snapshot, the server combines its `sys_time`, agent states,
note placements, notes and text into the current JSON shape: lowercase
agent-name keys containing `tile`, `emoji`, `action_desc` and `pvt_notes`, plus
`sys_time` and `notes_list`. World entries contain `tile` and `content`.
The current UI does not consume note IDs; how IDs and ordering are exposed in
future APIs is not yet specified.

## 3. Current UI code flow, entry points and listeners

The following diagrams document the existing [map-ui](./map-ui) implementation,
not the planned server or database. Node labels use real functions in
[viewer.js](./map-ui/viewer.js). **Entry points** are highlighted in translucent
dark magenta.

```mermaid
flowchart TD
    %% ---------- Startup ----------
    subgraph Boot["Startup (Phaser lifecycle)"]
        Page["Page loads index.html"]:::entry --> Game["new Phaser.Game(config)"]:::entry
        Game --> Preload["preload()"]:::entry
        Preload --> Assets["Queue tilesets, agent sheets,<br/>speech-bubble, world-note,<br/>map, metadata, ui-state"]
        Preload --> LoadError["loaderror listener"]:::entry
        LoadError --> ShowError["showError()"]
        Assets --> Create["create()"]:::entry
    end

    %% ---------- Scene build ----------
    subgraph Build["Scene build inside create()"]
        Create --> Validate["updateSimulationTime()<br/>isAgentEntry() / isValidTile()"]
        Validate -->|invalid JSON| ShowError
        Validate --> Layers["getMapLayerData()<br/>tilemap.createLayer()"]
        Layers --> Overlay["createOverlayOption()"]
        Layers --> Visibility["updateLayerVisibility()"]
        Validate --> NoteSprites["Note markers → mapTargets"]
        Validate --> AgentSprites["Agent sprite + bubble + emoji<br/>→ mapTargets, then sort"]
        Create --> Tree["createLocationTree()<br/>createLocationBranch()"]
        Create --> AgentList["createAgentList()<br/>createAgentAction()"]
        Create --> NotesList["createNotesList()<br/>createAgentAction()"]
        Create --> Fit["fitMap() → setZoom()"]
        Create --> Controls["enableControls()"]
        Create --> Status["setStatus()"]
    end

    %% ---------- Canvas input ----------
    subgraph Canvas["Canvas input (Phaser listeners)"]
        Create --> Down["pointerdown listener"]:::entry
        Create --> Move["pointermove listener"]:::entry
        Create --> Up["pointerup listener"]:::entry
        Create --> Out["gameout listener"]:::entry
        Create --> Wheel["wheel listener"]:::entry

        Down --> GetTarget["getMapTarget()<br/>agents first, then notes"]
        Move --> Pan["Pan camera<br/>cancelCameraAnimation()"]
        Move --> HoverInfo["updateHoverInfo()<br/>resetHoverInfo()"]
        Move --> MapHover["updateMapHover()"]
        Up --> HoverInfo
        Up --> MapHover
        Up -->|"click, not drag"| ClickTarget{"Target type?"}
        ClickTarget -->|agent| AgentDialog["showAgentDetails()"]
        ClickTarget -->|note| NoteDialog["showWorldNote()"]
        MapHover --> GetTarget
        MapHover --> Tooltip["positionAgentTooltip()<br/>clearHoveredAgent()"]
        Out --> Tooltip
        Wheel --> Zoom["setZoom()"]
    end

    %% ---------- DOM listeners ----------
    subgraph Dom["DOM listeners wired by enableControls()"]
        Controls --> ZoomBtns["Zoom in / out click listeners"]:::entry
        Controls --> FitBtn["Fit-map click listener"]:::entry
        Controls --> PaneBtns["Pane toggle click listeners"]:::entry
        Controls --> Resizers["enablePaneResizing()<br/>pointer + keyboard listeners"]:::entry
        Controls --> PopoverBtn["Location popover listeners"]:::entry
        Controls --> SearchPlaces["Places search input listener"]:::entry
        Controls --> Tabs["Places / Agents tab listeners"]:::entry
        Controls --> DialogBtns["Dialog open / close listeners"]:::entry
        Controls --> Keys["Document keydown listeners<br/>Escape, /"]:::entry

        ZoomBtns --> Zoom
        FitBtn --> FitAnim["fitMap(true)"]
        PaneBtns --> Collapse["setPaneCollapsed()"]
        PopoverBtn --> Popover["setLocationPanelOpen()"]
        SearchPlaces --> Filter["filterLocationTree()"]
        DialogBtns --> OpenNotes["notes dialog showModal()"]
    end

    %% ---------- Generated-list listeners ----------
    subgraph Lists["Listeners on generated items"]
        Tree --> TreeClick["Tree item click listeners"]:::entry
        AgentList --> AgentGo["Agent go-to click listener"]:::entry
        AgentList --> AgentInfo["Agent profile click listener"]:::entry
        AgentList --> AgentSearch["Agents search input listener"]:::entry
        NotesList --> NoteGo["Note go-to click listener"]:::entry
        Overlay --> OverlayChange["Checkbox change listener"]:::entry

        TreeClick --> Select["selectLocation()"]
        Select --> ToBounds["navigateToBounds()"]
        AgentGo --> ToAgent["navigateToAgent()"]
        NoteGo --> ToAgent
        AgentInfo --> AgentDialog
        OverlayChange --> Visibility
    end

    %% ---------- Camera ----------
    subgraph Cam["Camera movement"]
        ToBounds --> Animate["animateCameraTo()<br/>requestAnimationFrame steps"]
        ToAgent --> Animate
        FitAnim --> Animate
        ToAgent -.narrow map.-> Collapse
        Animate --> Cancel["cancelCameraAnimation()"]
        Zoom --> Cancel
    end

    classDef entry fill:#70205fb3,stroke:#a64d93,color:#ffffff,stroke-width:2px;
```

### How to read it

- **Startup** runs once: `new Phaser.Game(config)` → `preload()` → `create()`.
  A failed load or an invalid `ui-state.json` ends in `showError()`.
- **Scene build** turns the JSON into tile layers, sprites, note markers and the
  HTML lists. `mapTargets` (agents sorted by name, then notes by index) is the
  single list used for hover and click hit-testing.
- **Canvas input** is Phaser's pointer events. A press that barely moves and ends on
  the same target is a click; otherwise it pans the camera.
- **DOM listeners** are registered in `enableControls()` (static controls) and
  inside the `create*` functions (generated rows, tree items, checkboxes).
- **All navigation** (places, agents, notes, Fit) ends in `animateCameraTo()`;
  wheel, zoom buttons and dragging call `cancelCameraAnimation()` so the user's
  input always wins over a running transition.

## 4. Current UI click and hover resolution

```mermaid
flowchart LR
    Pointer["Pointer position<br/>(screen)"]:::entry --> World["mapCamera.getWorldPoint()"]
    World --> Find["getMapTarget():<br/>first target whose bounds contain the point"]
    Find --> Order["mapTargets order:<br/>1. agents, A-Z by name<br/>2. notes, by index"]
    Find --> Hit{"Target found?"}
    Hit -->|agent| AgentHover["Bottom bar: AGENT + name,<br/>profile, action<br/>Tooltip: action"]
    Hit -->|note| NoteHover["Bottom bar: NOTE + content<br/>Tooltip: Note"]
    Hit -->|none| Clear["clearHoveredAgent():<br/>AGENT, no profile"]
    AgentHover -->|click| Profile["showAgentDetails()"]
    NoteHover -->|click| Flash["showWorldNote():<br/>scroll + flash entry"]

    classDef entry fill:#70205fb3,stroke:#a64d93,color:#ffffff,stroke-width:2px;
```

An agent's hit area is its sprite plus its speech bubble; a note's is its 32×32
tile. Because agents sort first, an overlapping agent always wins over a note, and
among agents the alphabetically first name wins.
