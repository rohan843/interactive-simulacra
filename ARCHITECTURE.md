# System architecture

The target system is a viewer for **recorded simulation output**, not a
controller or real-time monitor for the simulation. The server, DuckDB database
and API described below are **planned**, not implemented. Today the browser
loads [ui-state.json](./map-ui/ui-state.json) as a static snapshot; editing it
requires a page reload.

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

## 2. Proposed database schema

The diagram describes logical entities and relationships, not an implemented
schema. `PK` marks primary-key columns and `FK` marks foreign-key columns.
Types, exact DDL and migrations remain to be designed.

```mermaid
erDiagram
    SIMULATION_RUNS {
        id run_id PK
        string run_name
        id parent_run_id FK "nullable"
        integer parent_snapshot_sequence FK "nullable"
    }
    SNAPSHOTS {
        id run_id PK, FK
        integer snapshot_sequence PK
        timestamp sys_time
    }
    SNAPSHOT_AGENT_STATES {
        id run_id PK, FK
        integer snapshot_sequence PK, FK
        string agent_name PK
        integer tile_x
        integer tile_y
        string emoji
        string action_desc
    }
    SNAPSHOT_NOTE_STATES {
        id run_id PK, FK
        integer snapshot_sequence PK, FK
        id note_id PK, FK
        string agent_name FK "nullable"
        integer tile_x "nullable"
        integer tile_y "nullable"
    }
    NOTES {
        id note_id PK
        hash note_text_hash FK
    }
    TEXT_DATA_TABLE {
        hash text_hash PK
        string text_string
    }

    SIMULATION_RUNS ||--o{ SNAPSHOTS : contains
    SNAPSHOTS o|--o{ SIMULATION_RUNS : "parent of branch"
    SNAPSHOTS ||--o{ SNAPSHOT_AGENT_STATES : records
    SNAPSHOTS ||--o{ SNAPSHOT_NOTE_STATES : records
    SNAPSHOT_AGENT_STATES o|--o{ SNAPSHOT_NOTE_STATES : "holds when placed with agent"
    NOTES ||--o{ SNAPSHOT_NOTE_STATES : "placed in"
    TEXT_DATA_TABLE ||--o{ NOTES : "text for"
```

### Keys and references

| Table | Primary key | Foreign keys |
| --- | --- | --- |
| `simulation_runs` | `run_id` | `(parent_run_id, parent_snapshot_sequence)` references `snapshots(run_id, snapshot_sequence)` when present |
| `snapshots` | `(run_id, snapshot_sequence)` | `run_id` references `simulation_runs(run_id)` |
| `snapshot_agent_states` | `(run_id, snapshot_sequence, agent_name)` | `(run_id, snapshot_sequence)` references `snapshots` |
| `snapshot_note_states` | `(run_id, snapshot_sequence, note_id)` | `(run_id, snapshot_sequence)` references `snapshots`; `note_id` references `notes`; `(run_id, snapshot_sequence, agent_name)` references `snapshot_agent_states` when held by an agent |
| `notes` | `note_id` | `note_text_hash` references `text_data_table(text_hash)` |
| `text_data_table` | `text_hash` | None |

All columns are required except `parent_run_id`, `parent_snapshot_sequence`,
`agent_name`, `tile_x` and `tile_y` as marked in the diagram. The last three
are nullable only in `snapshot_note_states`; agent-state coordinates are
required.

### Invariants and semantics

- `run_id` is system-wide unique. Each run is its own timeline; viewing a run
  shows only its snapshots. Both parent fields are null for an original run or
  together reference a snapshot from which a new run was derived. A branch's
  starting state is its own state and may differ from its parent. Insert the
  parent run and snapshot before a child run.
- A snapshot is identified by `(run_id, snapshot_sequence)`. Sequences are
  zero-based and define playback order within a run. `sys_time` is recorded per
  snapshot; intervals may vary and are not derived from the sequence. Timestamp
  timezone interpretation and whether sequence gaps or repeated times are
  permitted are not yet decided.
- Every snapshot represents its own complete state, even when immutable text is
  shared. Changes or branching must not alter earlier snapshot states. Atomic
  snapshot writes and completeness validation are needed; a primary key alone
  does not establish that all expected state rows exist.
- Agent names identify agents and must be distinct and stable. The existing
  UI-state JSON uses lowercase names; the exact normalization rule remains to
  be specified. Each agent-state row records the UI fields for one snapshot.
- A note ID identifies a physical note across snapshots and branches. A note's
  text is immutable, including after a transfer. Distinct notes may share the
  same text. A note may exist in `notes` without appearing in a snapshot.
- The placement primary key permits **at most one** placement of a note in a
  snapshot. A check constraint must enforce exactly one placement form:
  `agent_name` is non-null and both coordinates are null, **or** `agent_name`
  is null and both coordinates are non-null. The agent foreign key ensures a
  holder is present in that snapshot. Note lifecycle rules and which notes must
  appear in each snapshot remain undecided.
- Text is stored once per hash and shared by reference. Define a stable hash
  algorithm and encoding before implementation, and check that existing text
  matches on a hash collision. DuckDB compression is internal; no application
  decompression is needed.
- The current JSON uses ordered arrays for private and world notes. The schema
  has no note-order column. A deterministic output order and the UI behavior
  when world notes overlap remain to be decided; the current UI gives the
  earlier array entry priority. Physical note IDs allow distinct notes with
  identical content, including at the same tile.
- Database constraints enforce keys, references and placement shape. Rules
  such as immutable note text, complete snapshots, sequence policy and branch
  ancestry require appropriate write-path validation or additional enforcement.

The run/snapshot references form a **circular dependency**. They express the
intended integrity rules, not a verified DuckDB DDL: DuckDB does not support
adding foreign keys with `ALTER TABLE` in all versions. Before implementation,
verify the chosen DuckDB version and resolve table creation and enforcement
(for example, validate one direction in the write path if necessary). Insertion
order alone does not solve schema creation.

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
