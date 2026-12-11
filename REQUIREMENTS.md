# Requirements

Requirements for the **Generative Agents map UI** (*The Ville*), collected from the
design discussion so far. The UI is a viewer for the town simulation described in
*Generative Agents: Interactive Simulacra of Human Behavior*. It is implemented in
[map-ui](./map-ui); see [ARCHITECTURE.md](./ARCHITECTURE.md) for how the code is
organized.

Requirement IDs (for example `MAP-03`) are stable references. Each requirement is
marked as:

- ✅ implemented
- 🔜 planned / not implemented yet

## 1. Scope and principles

| ID | Requirement | Status |
| --- | --- | --- |
| GEN-01 | The simulation runs separately from the UI and stores its output; the UI only **displays** a saved state. | ✅ |
| GEN-02 | The UI needs no simulation logic. It receives only the minimal data needed for display (tile coordinates, an emoji, a short action description, notes, the system time). | ✅ |
| GEN-03 | The UI fetches each complete snapshot as JSON from the server API, rather than a static state file. | ✅ |
| GEN-04 | The UI uses HTML, CSS and JavaScript with Phaser 3.55.2 from a CDN and no build step. The Python server serves the page, assets and API over HTTP. | ✅ |
| GEN-05 | The first UI iteration is desktop-first. Responsiveness is secondary and basic. | ✅ |

## 2. UI requirements

### 2.1 Layout and visual theme

| ID | Requirement | Status |
| --- | --- | --- |
| LAY-01 | The page looks like a maps workbench: header on top, a left pane, the map in the middle, an overlay pane on the right, and a status bar at the bottom (like the bottom bar of VS Code). Most of the screen is the map; unused space is removed. | ✅ |
| LAY-02 | A single dark theme is used everywhere (panes, dialogs, tooltips, controls). New UI follows the existing colors and styling. | ✅ |
| LAY-03 | Visual polish: consistent spacing and alignment, no minor asymmetries, pleasing and uncluttered. | ✅ |
| LAY-04 | The left pane and the right pane are **collapsible** (left pane to the left, right pane to the right). | ✅ |
| LAY-05 | Both panes are **resizable** by dragging a handle (and with the keyboard), within sensible limits: left 190–360 px, right 220–420 px, and the map always keeps usable width. | ✅ |
| LAY-06 | The right pane **floats above** the map instead of sitting beside it, so opening it does not resize the map. | ✅ |
| LAY-07 | The right pane is **collapsed by default**. When collapsed it takes no space; only a small arrow tab remains. | ✅ |
| LAY-08 | The collapse arrow of the right pane has a slightly dark, translucent background in line with the theme. | ✅ |
| LAY-09 | The page itself never scrolls; panes and dialogs scroll internally. | ✅ |
| LAY-10 | On narrow windows, pane widths and the header tighten (basic responsive rules). Full responsiveness is deferred. | ✅ |

### 2.2 Map

| ID | Requirement | Status |
| --- | --- | --- |
| MAP-01 | The map is rendered from the Tiled JSON export (140 × 100 tiles of 32 px, 17 layers, 18 tilesets) with Phaser. Each tileset image is loaded under a key equal to the tileset name used in the map JSON. | ✅ |
| MAP-02 | Pixel art stays crisp at every zoom level (no smoothing). | ✅ |
| MAP-03 | The visible map is made of the visual layers (ground, decoration, walls, furniture, foreground), shown as in Tiled. | ✅ |
| MAP-04 | All other layers (sector, arena, collision and similar) are **technical overlays**. They are hidden by default and are enabled one by one with checkboxes in the right ("Layers") pane. | ✅ |
| MAP-05 | Technical overlays are drawn about 60% opaque so the map underneath remains visible. | ✅ |
| MAP-06 | The Layers pane shows only the overlay list and a short caption. There is no opacity badge and no explanatory note. | ✅ |
| MAP-07 | **Pan**: dragging the map pans it. The cursor is an open hand, and a closed hand while dragging. | ✅ |
| MAP-08 | **Zoom**: mouse wheel (10% per step) and zoom buttons (25% per click). Zoom is limited to 0.05×–8×. | ✅ |
| MAP-09 | **Map controls**: a small, vertical box at the bottom-right of the map with icon-only buttons (zoom in, zoom out, fit map) and tooltips. It sits left of the Layers pane when that pane is open. | ✅ |
| MAP-10 | **Fit map** frames the whole map in the view. The map is fitted on first load. | ✅ |
| MAP-11 | A second small box below the zoom controls has a note-icon button that opens the notes dialog (see 2.5). It is disabled until the scene has loaded. | ✅ |
| MAP-12 | **Smooth navigation**: whenever the UI moves the camera to an object, tile, place, agent or note, or fits the map, the pan and zoom change in a smooth animated transition (about 0.7 s, eased) instead of jumping. | ✅ |
| MAP-13 | Manual input (dragging, wheel, zoom buttons) cancels a running transition. With the operating system's "reduce motion" setting, navigation jumps instantly. | ✅ |
| MAP-14 | A hovered tile is resolved to its **sector, arena and object** using the technical layers and `location-metadata.json`. Positions outside the map clear the display. | ✅ |
| MAP-15 | Agents and notes are drawn above the map layers (notes below agents). | ✅ |

### 2.3 Navigation pane: places

| ID | Requirement | Status |
| --- | --- | --- |
| NAV-01 | The left pane has a **Places** section (the default) with a search box and a tree of **sector → arena → object**, built from `location-metadata.json`. | ✅ |
| NAV-02 | Selecting a sector, an arena or an object zooms the map to its bounds with about 4 tiles of padding, using the smooth transition (MAP-12). The chosen item is highlighted. | ✅ |
| NAV-03 | Search matches names case-insensitively. A matching parent shows its children; a matching child keeps its ancestors visible and opens them. A "no places match" message is shown when nothing matches. | ✅ |
| NAV-04 | Pressing `/` focuses the search box of the active section (unless a dialog is open or the user is already typing). | ✅ |
| NAV-05 | Navigating does not change the load-status text in the header. | ✅ |
| NAV-06 | The left pane has a switch between **Places** and **Agents** sections; the pane heading and description change with the section. | ✅ |

### 2.4 Agents

| ID | Requirement | Status |
| --- | --- | --- |
| AGT-01 | The simulation has 25 agents. Each is stored in the state JSON under its **lowercase name** (for example `"isabella rodriguez"`). | ✅ |
| AGT-02 | Each agent is drawn on the map as a **standing** sprite (the 32 × 32 front-facing standing frame of its sprite sheet), centered on its tile, slightly enlarged, above the map layers. | ✅ |
| AGT-03 | For this iteration there is no walking animation: the UI shows only the standing pose. | ✅ |
| AGT-04 | A **speech bubble** (from `speech_bubble/`) is drawn above every agent and contains the agent's emoji from the JSON. The emoji is centered in the bubble body. Agents have at most two emojis. | ✅ |
| AGT-05 | **Hovering** an agent shows a tooltip with its action description and fills the status bar (see 2.7). | ✅ |
| AGT-06 | **Clicking** an agent on the map opens its profile dialog (AGT-12). A press that moves more than about 5 px, or that ends on a different object, is a drag-to-pan and not a click. | ✅ |
| AGT-07 | An agent's mouse area is its sprite **plus** its speech bubble. | ✅ |
| AGT-08 | **Interaction priority**: agents always take priority over notes. When several agents overlap, the **alphabetically first** agent (by name) gets the interaction. This applies to hover and click. | ✅ |
| AGT-09 | The left pane's **Agents** section has a search box (case-insensitive) and one row per agent: profile picture, name, and two icon buttons. A "no agents match" message is shown when nothing matches. | ✅ |
| AGT-10 | The row's **go-to** button moves the map to the agent at a comfortable zoom: roughly 30 × 20 tiles visible around the agent and never zoomed in past 1.25×. The agent is centered in the part of the map not covered by the Layers pane. If almost no map is visible beside an open Layers pane, that pane is collapsed first. Navigation clears the Places highlight. | ✅ |
| AGT-11 | The row's **profile** button opens the profile dialog (AGT-12). | ✅ |
| AGT-12 | The **profile dialog** works like a Pokédex entry: centered modal that follows the site's theme, with a close button at the top right (also closed with Escape). It shows the name, profile picture (from `characters/profile/`), tile ("Tile X, Y"; no "zero-based" wording), emoji, current action description, and private notes. | ✅ |
| AGT-13 | The profile dialog handles many private notes by scrolling inside the dialog, and shows "No private notes." when there are none. | ✅ |
| AGT-14 | The initial demo snapshot has all agents sleeping except Latoya Williams, who is walking to Johnson Park with one private note ("Do breathing exercises early morning twice a week."). | ✅ |
| AGT-15 | Agent movement between snapshots should be tweened (about 300–600 ms) with the facing direction chosen from the displacement and a short walking cycle, returning to the standing frame on arrival. The state JSON carries positions only, not animation details. | 🔜 |
| AGT-16 | The Agents pane can follow one agent across snapshots. Manual camera pan or zoom, other camera navigation, changing runs, or the agent disappearing stops following. | ✅ |

### 2.5 Notes

| ID | Requirement | Status |
| --- | --- | --- |
| NOT-01 | **World notes** are notes lying around in the world. They come from `notes_list` in the state JSON; each has a tile and a string `content`. Sample note: "Shop will open at 11am." near the pharmacy. | ✅ |
| NOT-02 | Each world note is shown on the map as a **1 × 1 tile** marker taken from the `interiors_pt1` tileset and stored as `map-assets/notes/note.png`. | ✅ |
| NOT-03 | **Hovering** a note shows the tooltip "Note" and fills the status bar (see 2.7). | ✅ |
| NOT-04 | **Clicking** a note on the map opens the notes dialog, scrolls to that note, and (after scrolling) makes the entry flash briefly to draw attention. | ✅ |
| NOT-05 | A note's mouse area is its tile. Agents win over notes where areas overlap (AGT-08). Among notes, the earlier entry in `notes_list` wins. | ✅ |
| NOT-06 | The **notes dialog** is opened from the notes button on the map (MAP-11). It lists **world notes first**, then **private notes** grouped by agent, only for agents with at least one private note. | ✅ |
| NOT-07 | Every world note shows its content and a **go-to** button that navigates to its tile. Every private note shows its content and a go-to button that navigates to its agent. Navigation is the same as the left pane's agent go-to (AGT-10), and the dialog closes when it is used. | ✅ |
| NOT-08 | The notes dialog scrolls when there are many notes; each section shows an empty message when it has no notes. The dialog closes with its button or Escape. | ✅ |
| NOT-09 | The highlight flash respects the "reduce motion" setting (a static highlight instead of a fading glow). | ✅ |

### 2.6 Header and simulation time

| ID | Requirement | Status |
| --- | --- | --- |
| HDR-01 | The header shows the brand, the **simulation time** from `sys_time` in a readable format, and the load status with a live indicator (amber while loading, green when loaded). | ✅ |
| HDR-02 | The header background shows the **time of day** in a subtle, non-invasive way, in theme colors, alongside the time and other contents: **morning** a rising sun with hills, **afternoon** a high sun, **evening** a setting sun, **night** a moon and stars. It uses art, not a text label such as "MORNING". | ✅ |
| HDR-03 | Periods: morning 06:00–11:59, afternoon 12:00–16:59, evening 17:00–20:59, night 21:00–05:59. | ✅ |
| HDR-04 | The hills are subtle and **taper off smoothly** toward the left and right instead of ending abruptly. | ✅ |
| HDR-05 | Hovering the artwork shows a normal browser tooltip with the period name (for example "Morning"). | ✅ |
| HDR-06 | The artwork is decorative: hidden from assistive technology, never blocks pointer events, never reduces text readability. | ✅ |
| HDR-07 | The displayed time changes when a selected or played snapshot is rendered. | ✅ |

### 2.7 Status bar

| ID | Requirement | Status |
| --- | --- | --- |
| BAR-01 | Left to right: the hovered **tile** (shown separately, **one-based**, for example "78, 45"), the **location** summary, and the **agent/note** area. | ✅ |
| BAR-02 | The location summary shows "sector › arena › object" in a fixed-width area, ending in `...` when too long. The world name is not shown (it is always the Ville). | ✅ |
| BAR-03 | Clicking the location summary opens a small popover **above** the bar with a table of sector, arena and object; it can be closed again with its close button or by clicking the summary. | ✅ |
| BAR-04 | The agent area has a dedicated label. Hovering an **agent** shows the label `AGENT`, the agent's profile picture (aligned, not skewed), its name, and its action description (truncated with `...`). | ✅ |
| BAR-05 | Hovering a **note** shows the label `NOTE` and the note's content (truncated with `...`) instead. In all other cases the label is `AGENT` and the fields are empty. | ✅ |

### 2.8 Dialogs and interaction

| ID | Requirement | Status |
| --- | --- | --- |
| DLG-01 | Dialogs (agent profile, notes) are native modal `<dialog>` elements: centered, with a backdrop, focus moved to the close button, and Escape to close. | ✅ |
| DLG-02 | The hover tooltip for agents and notes follows the pointer, stays inside the visible map area (not under the Layers pane), flips above the pointer near the bottom edge, and never blocks mouse interaction. | ✅ |
| DLG-03 | Tile coordinates are shown as "Tile X, Y" everywhere, without "zero-based" wording. | ✅ |

### 2.9 Accessibility

| ID | Requirement | Status |
| --- | --- | --- |
| A11Y-01 | Icon-only buttons have `aria-label` and a tooltip; collapsible panes expose `aria-expanded`; the resize handles are keyboard operable (arrow keys, Home, End) and expose their value. | ✅ |
| A11Y-02 | Motion (camera transition, note flash) honors `prefers-reduced-motion`. | ✅ |

### 2.10 Planned UI features

| ID | Requirement | Status |
| --- | --- | --- |
| PLN-01 | Playback controls: play / pause, speed and seeking through stored snapshots; at 1× wait one second between loads regardless of simulation-time gaps. | ✅ |
| PLN-02 | A camera that can **follow a specific agent** across the time run. | 🔜 |
| PLN-03 | The UI refreshes snapshot state without a page reload. | ✅ |
| PLN-04 | Use a **UI frontend ⇄ server ⇄ simulation logs database** pattern. | ✅ |
| PLN-05 | Full responsive behavior beyond the current basic rules. | 🔜 |
| PLN-06 | The Python server serves the UI and assets over HTTP and supplies recorded snapshot data through an API. The simulation runs separately; the viewer is not a live simulation monitor or controller. | ✅ |
| PLN-07 | Store completed simulation recordings in server-side DuckDB. The server queries the database and makes requested data available, not the whole database. Production ingestion remains planned. | ✅ |
| PLN-08 | Start in a graphical run/snapshot DAG in the map canvas area, with parent runs linked to their fork snapshots. Choose a run to open its first snapshot or choose an individual snapshot; pan by dragging and zoom with the mouse wheel; switch between the DAG and city views. The player bar has icon playback controls, a long seek rail, speed selection and a run/snapshot selector. Opening the DAG hides the navigation and layers panes, pauses playback and disables playback and seeking. Pressing Play at the end of a run restarts playback from the first snapshot. | ✅ |

## 3. Data requirements

### 3.1 Snapshot API response

| ID | Requirement | Status |
| --- | --- | --- |
| DAT-01 | The response is one JSON object. **Agent entries** are keyed by the lowercase agent name; the two other top-level keys are `sys_time` and `notes_list`. | ✅ |
| DAT-02 | Each agent has `tile` (`{ "x": int, "y": int }`), `emoji` (string), `action_desc` (string, short), and `pvt_notes` (array of strings, possibly empty). | ✅ |
| DAT-03 | `sys_time` is a parseable timestamp string (ISO 8601, for example `"2026-02-13T06:00:00"`). The sample value is 13 Feb 2026, 6 AM. | ✅ |
| DAT-04 | `notes_list` is an array of `{ "tile": { "x", "y" }, "content": string }`. | ✅ |
| DAT-05 | Tile coordinates are **zero-based integers** with `x` growing right and `y` growing down, and must lie inside the map. The UI converts tiles to pixels; the status bar alone displays one-based numbers. | ✅ |
| DAT-06 | Agent positions come from the selected snapshot, including when playback starts partway through a run. | ✅ |
| DAT-07 | Invalid data (bad `sys_time`, bad tile, wrong types, bad `notes_list`) stops loading and shows an error in the recording controls. | ✅ |
| DAT-08 | API requests bypass the browser cache so the selected recording is fetched from the server. | ✅ |

### 3.2 Planned recorded-state data

The snapshot response requirements above apply to the server API. The schema and relationships are documented in
[ARCHITECTURE.md](./ARCHITECTURE.md); the DuckDB DDL is in
[schema.sql](./simulation-db/schema.sql).

| ID | Requirement | Status |
| --- | --- | --- |
| DAT-09 | Allocate system-wide unique numeric run IDs incrementally starting at 0. Preserve run-ID ordering during allocation and imports. | 🔜 |
| DAT-10 | Identify snapshots by run and zero-based sequence; store Unix-like simulation time on each snapshot without assuming a fixed interval. Use one global simulation timezone in which 6 AM corresponds to sunrise in February; no specific real-world timezone or location is required. Each snapshot resolves to its own complete state. | 🔜 |
| DAT-11 | Use distinct, stable agent names as identities and record each snapshot's agent UI state. | 🔜 |
| DAT-12 | Give each physical note an identity and immutable text. Each note has at most one placement per snapshot: an agent or a world tile, never both. | 🔜 |
| DAT-13 | Share identical note text by a string `text_string_id` generated from a hash and a collision-disambiguating suffix; compare text before reusing an ID. Rely on DuckDB's internal compression rather than application-level decompression. | 🔜 |
| DAT-14 | Reconstruct the existing UI-state JSON shape from the selected snapshot. Sort notes by `text_string_id`, then `note_id`; this order determines priority when world notes overlap. Note lifecycle completeness rules remain to be decided. | ✅ |
| DAT-15 | Record each branch in a separate `run_branches` table: the child run is the primary key and references a run; the non-null parent run and sequence together reference a snapshot. An original run has no branch row. | 🔜 |
| DAT-16 | Enforce `parent_run_id < child_run_id` with a database check for every branch, guarding against violations of the simulation's run-ID rule and preventing self-parenting and ancestry cycles. | 🔜 |
| DAT-17 | A branched run has its own potentially modified, complete starting state; its parent link is provenance and does not implicitly copy or display parent snapshots. Viewing a run shows only its snapshots. | 🔜 |
| DAT-18 | Insert the parent snapshot and child run before their branch record. Keep run creation consistent on failure so an intended branch is not left appearing to be an original run. | 🔜 |
| DAT-19 | Design the one-time simulation-output ingestion workflow later, including map-bounds validation. The timestamp epoch mapping remains to be decided. | 🔜 |
| DAT-20 | Provide DuckDB DDL for the recorded-state schema, using a timezone-free `TIMESTAMP` for simulation time and constraints for keys, references, non-negative coordinates, note placement and parent-run ordering. | ✅ |
| DAT-21 | Keep deterministic, clearly synthetic test data in the local Git-ignored DuckDB: three runs with 15 snapshots each at fixed three-hour intervals; one run branches from another and one is independent. Run 0 starts from the demo seed fixture on Feb 13, making Feb 14 (Valentine's Day) the second calendar day. | ✅ |

### 3.3 Map and asset files

| ID | Requirement | Status |
| --- | --- | --- |
| AST-01 | Assets live inside `map-ui`: `map-assets/` holds the Tiled `.tmx`, the exported JSON (`the_ville_jan7-2.json`), the tileset PNGs (`v1/`, `cute_rpg_word_VXAce/`, `blocks/`), `location-metadata.json`, and `notes/note.png`. | ✅ |
| AST-02 | A web app needs the map JSON and all tileset PNGs (not the `.tmx`). The JSON export must match the `.tmx`. | ✅ |
| AST-03 | `location-metadata.json` maps technical-layer tile ids to names (`sector`, `arena`, `object`) and provides the bounds used for navigation. | ✅ |
| AST-04 | Character sprite sheets are in `characters/`, profile pictures in `characters/profile/`, and the speech bubble in `speech_bubble/`. All 25 agents have a sheet and a profile picture. | ✅ |

## 4. Project and documentation requirements

| ID | Requirement | Status |
| --- | --- | --- |
| DOC-01 | The code in `map-ui` (`viewer.js`, `index.html`, `style.css`) is commented so a newcomer can follow it: purpose of each section and function, entry points, and non-obvious logic. | ✅ |
| DOC-02 | An architecture diagram with the real function names, and highlighted entry points and listeners, is kept in [ARCHITECTURE.md](./ARCHITECTURE.md). | ✅ |
| DOC-03 | This requirements document is kept up to date as requirements change. | ✅ |
| PRJ-01 | `map-ui` is tracked in git together with its assets. | ✅ |
