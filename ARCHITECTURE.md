# Map UI architecture

Design diagrams for [map-ui](./map-ui). Node labels use the real function names in
[viewer.js](./map-ui/viewer.js). **Entry points** (Phaser lifecycle callbacks and
event listeners) are highlighted in translucent dark magenta; everything else is
code that runs because an entry point called it.

## 1. Data and component overview

Static files are loaded once by Phaser in `preload()`. The UI is a snapshot:
changing `ui-state.json` requires a page reload.

```mermaid
flowchart LR
    subgraph Data["Static data (map-ui/)"]
        State["ui-state.json<br/>agents, sys_time, notes_list"]
        Tiled["map-assets/the_ville_jan7-2.json<br/>Tiled map: layers + tilesets"]
        Meta["map-assets/location-metadata.json<br/>sector / arena / object names + bounds"]
        Art["characters/, speech_bubble/,<br/>map-assets/notes/note.png, tileset PNGs"]
    end

    subgraph Page["Browser page"]
        HTML["index.html<br/>markup, dialogs"]
        CSS["style.css<br/>dark theme, layout"]
        JS["viewer.js<br/>all behavior"]
    end

    subgraph Phaser["Phaser scene (canvas)"]
        Layers["Tile layers<br/>visual + technical overlays"]
        Sprites["Agent sprites, speech bubbles,<br/>note markers"]
        Camera["Main camera<br/>pan / zoom"]
    end

    subgraph Panes["HTML panels around the canvas"]
        Left["Left pane<br/>Places tree + Agents list"]
        Right["Right pane<br/>Layer overlays"]
        Bar["Status bar<br/>tile, location, agent / note"]
        Dialogs["Dialogs<br/>agent profile, notes"]
        Header["Header<br/>sys_time + time-of-day art"]
    end

    State --> JS
    Tiled --> JS
    Meta --> JS
    Art --> JS
    HTML --> JS
    CSS -.styles.-> HTML
    JS --> Layers
    JS --> Sprites
    JS --> Camera
    JS --> Left
    JS --> Right
    JS --> Bar
    JS --> Dialogs
    JS --> Header
    Left -- "go to / select" --> Camera
    Dialogs -- "go to" --> Camera
```

## 2. Code flow, entry points and listeners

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

## 3. Click and hover resolution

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
