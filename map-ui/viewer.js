/*
 * The Ville map workbench: a Phaser 3 viewer for the Generative Agents town.
 *
 * Reading guide (top to bottom):
 *   1. Constants      - asset URLs, agent names, tileset list.
 *   2. DOM references - elements from index.html that this script drives.
 *   3. Shared state   - module-level variables used by the event handlers.
 *   4. Phaser setup   - config, preload() and create(); create() builds the
 *                       whole scene once and registers the pointer/wheel input.
 *   5. Map targets    - hit-testing and hover for agents and world notes.
 *   6. Agents/notes   - sidebar list, notes dialog and profile dialog.
 *   7. Locations      - sector > arena > object tree, search and navigation.
 *   8. Hover info     - tile -> sector/arena/object lookup for the status bar.
 *   9. Controls       - buttons, shortcuts, pane resizing and collapsing.
 *  10. Camera         - fit, animated navigation and zoom.
 *
 * Entry points: `new Phaser.Game(config)` below starts everything; Phaser then
 * calls preload() and create(). After that, all behavior is driven by event
 * listeners (Phaser input events and DOM events registered in create() and
 * enableControls()).
 *
 * Coordinates: JSON/Tiled positions are zero-based tile indices. Multiply by
 * the tile size (32 px) for world pixels. The status bar shows one-based tiles.
 */

// The Tiled map provides layers and tilesets; location metadata adds names and
// bounds for navigation. UI state supplies the agents' current tile positions.
const MAP_URL = "map-assets/the_ville_jan7-2.json";
const LOCATION_METADATA_URL = "map-assets/location-metadata.json";
const ASSET_ROOT = "map-assets/";
// These names determine which character PNGs Phaser preloads.
const AGENT_NAMES = [
  "latoya williams",
  "rajiv patel",
  "abigail chen",
  "francisco lopez",
  "hailey johnson",
  "arthur burton",
  "ryan park",
  "isabella rodriguez",
  "giorgio rossi",
  "carlos gomez",
  "klaus mueller",
  "maria lopez",
  "ayesha khan",
  "wolfgang schulz",
  "mei lin",
  "john lin",
  "eddy lin",
  "tom moreno",
  "jane moreno",
  "tamara taylor",
  "carmen ortiz",
  "sam moore",
  "jennifer moore",
  "yuriko yamamoto",
  "adam smith"
];
// Each key must match a tileset name in the Tiled map; paths are relative to ASSET_ROOT.
const TILESETS = [
  ["CuteRPG_Field_B", "cute_rpg_word_VXAce/tilesets/CuteRPG_Field_B.png"],
  ["CuteRPG_Field_C", "cute_rpg_word_VXAce/tilesets/CuteRPG_Field_C.png"],
  ["CuteRPG_Harbor_C", "cute_rpg_word_VXAce/tilesets/CuteRPG_Harbor_C.png"],
  ["Room_Builder_32x32", "v1/Room_Builder_32x32.png"],
  ["CuteRPG_Village_B", "cute_rpg_word_VXAce/tilesets/CuteRPG_Village_B.png"],
  ["CuteRPG_Forest_B", "cute_rpg_word_VXAce/tilesets/CuteRPG_Forest_B.png"],
  ["CuteRPG_Desert_C", "cute_rpg_word_VXAce/tilesets/CuteRPG_Desert_C.png"],
  ["CuteRPG_Mountains_B", "cute_rpg_word_VXAce/tilesets/CuteRPG_Mountains_B.png"],
  ["CuteRPG_Desert_B", "cute_rpg_word_VXAce/tilesets/CuteRPG_Desert_B.png"],
  ["CuteRPG_Forest_C", "cute_rpg_word_VXAce/tilesets/CuteRPG_Forest_C.png"],
  ["interiors_pt1", "v1/interiors_pt1.png"],
  ["interiors_pt2", "v1/interiors_pt2.png"],
  ["interiors_pt3", "v1/interiors_pt3.png"],
  ["interiors_pt4", "v1/interiors_pt4.png"],
  ["interiors_pt5", "v1/interiors_pt5.png"],
  ["blocks", "blocks/blocks_1.png"],
  ["blocks_2", "blocks/blocks_2.png"],
  ["blocks_3", "blocks/blocks_3.png"]
];

// References to the surrounding HTML controls, outside Phaser's canvas.
const statusElement = document.getElementById("status");
const statusIndicator = document.querySelector(".live-indicator");
const appHeader = document.querySelector(".app-header");
const headerLandscape = document.querySelector(".header-landscape");
const simulationTime = document.getElementById("simulation-time");
const gameContainer = document.getElementById("game-container");
const overlayOptions = document.getElementById("overlay-options");
const locationTree = document.getElementById("location-tree");
const locationSearch = document.getElementById("location-search");
const locationEmpty = document.getElementById("location-empty");
const workbench = document.querySelector(".workbench");
const locationsSidebar = document.querySelector(".location-sidebar");
const layersSidebar = document.querySelector(".layers-sidebar");
const locationsToggle = document.getElementById("locations-toggle");
const layersToggle = document.getElementById("layers-toggle");
const locationsResizer = document.getElementById("locations-resizer");
const layersResizer = document.getElementById("layers-resizer");
const locationToggle = document.getElementById("location-toggle");
const locationPanel = document.getElementById("map-hover-info");
const locationClose = document.getElementById("location-close");
const locationSummary = document.getElementById("location-summary");
const hoverAgentName = document.getElementById("hover-agent-name");
const hoverLabel = document.getElementById("hover-label");
const hoverAgentProfile = document.getElementById("hover-agent-profile");
const hoverAgentDescription = document.getElementById("hover-agent-description");
const agentTooltip = document.getElementById("agent-tooltip");
const agentList = document.getElementById("agent-list");
const agentSearch = document.getElementById("agent-search");
const agentEmpty = document.getElementById("agent-empty");
const agentDialog = document.getElementById("agent-dialog");
const agentDialogClose = document.getElementById("agent-dialog-close");
const notesOpen = document.getElementById("notes-open");
const notesDialog = document.getElementById("notes-dialog");
const notesDialogClose = document.getElementById("notes-dialog-close");
const dagControls = document.getElementById("dag-controls");
const dagViewToggle = document.getElementById("dag-view-toggle");
const dagViewLabel = document.getElementById("dag-view-label");
const runDag = document.getElementById("run-dag");
const runDagScroll = document.getElementById("run-dag-scroll");
const runDagSvg = document.getElementById("run-dag-svg");
const recordingMessage = document.getElementById("recording-message");
const playbackMessage = document.getElementById("playback-message");
const playPauseButton = document.getElementById("play-pause");
const playbackSeek = document.getElementById("playback-seek");
const playbackPosition = document.getElementById("playback-position");
const playbackRunLabel = document.getElementById("playback-run-label");
const playbackCurrentTime = document.getElementById("playback-current-time");
const playbackEndTime = document.getElementById("playback-end-time");
const playbackSpeed = document.getElementById("playback-speed");
// Layers listed here are drawn as the visible map. Every other layer (sector,
// arena, collision and similar data layers) is a technical overlay that starts
// hidden and can be toggled from the Layers pane. The trailing space in
// "Interior Furniture L2 " matches the layer name in the Tiled file.
const VISUAL_LAYER_NAMES = new Set([
  "Bottom Ground",
  "Exterior Ground",
  "Exterior Decoration L1",
  "Exterior Decoration L2",
  "Interior Ground",
  "Wall",
  "Interior Furniture L1",
  "Interior Furniture L2 ",
  "Foreground L1",
  "Foreground L2"
]);

// Shared scene and UI state used by the event handlers below.
let mapCamera;               // Phaser main camera; pan = scrollX/Y, zoom = zoom
let tilemap;                 // Phaser tilemap built from the Tiled JSON
let locationMetadata;        // names/bounds for sectors, arenas and objects
let locationLayers;          // raw tile grids of the sector/arena/object layers
let renderedLayers = [];     // { layer, layerData, isTechnical, overlayCheckbox }
let locationEntries = [];    // location tree nodes, kept for search filtering
let selectedLocation;        // tree element currently highlighted, if any
let isDragging = false;      // true between pointerdown and pointerup on the map
let dragPosition;            // last pointer position seen while dragging
let pointerDownPosition;     // where the press started (to tell click from drag)
let pointerDownTarget;       // agent/note under the pointer at press time
let pointerMoved;            // true once the pointer moved more than the click slop
let mapTargets = [];         // clickable agents and notes, sorted by priority
let hoveredTarget = null;    // target currently shown in the status bar/tooltip
let cameraAnimation = null;  // requestAnimationFrame id of a running transition
let followedAgent = null;
let followedTile = null;
let lastHoveredTile = null;  // "x,y" of the last tile looked up, to skip repeats
let loadFailed = false;      // set by the loader so create() can bail out
let sceneReady = false;
let mapScene;
let snapshotObjects = [];
let openAgentName = null;
let recordingRuns = [];
let snapshotsByRun = new Map();
let playbackSnapshots = [];
let playbackRunId = null;
let currentSnapshotIndex = -1;
let dagDrag = null;
let dagZoom = 1;
let suppressDagClick = false;
let frameVersion = 0;
let frameController = null;
let playTimer = null;
let playing = false;
let starting = false;

// Phaser calls preload before create. RESIZE tracks the available canvas area;
// pixelArt and antialias keep the tile artwork crisp when zoomed.
const config = {
  type: Phaser.AUTO,
  parent: "game-container",
  width: 1200,
  height: 800,
  backgroundColor: "#202a35",
  pixelArt: true,
  antialias: false,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: {
    preload,
    create
  }
};

// ENTRY POINT: constructing the game boots Phaser, which runs preload() and
// then create().
const game = new Phaser.Game(config);
initializeRecordingControls();

// "arthur burton" -> "Arthur_Burton"; used for character and profile PNG names.
function agentFilename(name) {
  return name.split(" ").map((word) =>
    word[0].toUpperCase() + word.slice(1)
  ).join("_");
}

// Snapshot state mixes agent objects with the top-level `sys_time` and
// `notes_list` keys, so agents are recognized by their shape.
function isAgentEntry(name, value) {
  return name !== "sys_time" && name !== "notes_list" &&
    value && typeof value === "object" && value.tile &&
    typeof value.emoji === "string" && typeof value.action_desc === "string";
}

// ENTRY POINT (Phaser lifecycle): queue all files before creating the scene;
// any failed load prevents setup.
function preload() {
  this.load.on("loaderror", (file) => {
    loadFailed = true;
    showError(`Could not load ${file.key}: ${file.src}`);
  });

  TILESETS.forEach(([key, path]) => {
    this.load.image(key, `${ASSET_ROOT}${path}`);
  });
  // Convert "arthur burton" to Arthur_Burton.png. Each sheet is a grid of
  // 32×32 frames; the state file uses the same lowercase name as the key.
  AGENT_NAMES.forEach((name) => {
    const filename = agentFilename(name);
    this.load.spritesheet(`agent:${name}`, `characters/${filename}.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
  });
  this.load.image("speech-bubble", "speech_bubble/v3.png");
  this.load.image("world-note", `${ASSET_ROOT}notes/note.png`);
  this.load.tilemapTiledJSON("ville-map", MAP_URL);
  this.load.json("location-metadata", LOCATION_METADATA_URL);
}

// ENTRY POINT (Phaser lifecycle): build the map once; snapshots are loaded
// separately after the user selects a recording.
function create() {
  if (loadFailed) {
    return;
  }

  tilemap = this.make.tilemap({ key: "ville-map" });
  mapScene = this;
  locationMetadata = this.cache.json.get("location-metadata");
  // Keep the underlying technical layer data for location lookup, even when
  // the corresponding overlay is not visible.
  locationLayers = {
    sector: getMapLayerData("Sector Blocks"),
    arena: getMapLayerData("Arena Blocks"),
    object: getMapLayerData("Object Interaction Blocks")
  };

  // Connect the map's tileset definitions to the images loaded by key.
  const tilesets = tilemap.tilesets.map((tileset) => {
    const imageTileset = tilemap.addTilesetImage(tileset.name, tileset.name);
    if (!imageTileset) {
      throw new Error(`Could not connect tileset image "${tileset.name}"`);
    }
    return imageTileset;
  });

  // Create layers in map order. Technical layers start hidden and receive
  // translucent checkboxes; visual layers retain their Tiled visibility.
  renderedLayers = tilemap.layers.map((layerData) => {
    const layer = tilemap.createLayer(layerData.name, tilesets, 0, 0);
    if (!layer) {
      throw new Error(`Could not create map layer "${layerData.name}"`);
    }
    const isTechnical = !VISUAL_LAYER_NAMES.has(layerData.name);
    layer.setAlpha(isTechnical ? 0.6 : (layerData.opacity ?? 1));
    return {
      layer,
      layerData,
      isTechnical,
      overlayCheckbox: isTechnical ? createOverlayOption(layerData.name) : null
    };
  });
  updateLayerVisibility();

  // Build the map controls once; notes are enabled after a snapshot is loaded.
  mapCamera = this.cameras.main;
  createLocationTree();
  createAgentList({});
  fitMap();
  enableControls();
  setStatus("Map loaded · choose a run or snapshot");
  sceneReady = true;

  // Pointer listeners on the canvas (ENTRY POINTS for map interaction).
  // Dragging pans the camera; dividing screen movement by zoom converts it
  // into world-space movement so dragging feels consistent at any zoom.
  // pointerdown records the press; pointerup decides whether it was a click.
  this.input.on("pointerdown", (pointer) => {
    isDragging = true;
    gameContainer.classList.add("is-dragging");
    dragPosition = { x: pointer.x, y: pointer.y };
    pointerDownPosition = { x: pointer.x, y: pointer.y };
    pointerDownTarget = getMapTarget(pointer);
    pointerMoved = false;
  });

  this.input.on("pointerup", (pointer) => {
    // It is a click (not a pan) only if the pointer barely moved and is still
    // over the same agent/note it was pressed on.
    const target = getMapTarget(pointer);
    const clickTarget = isDragging && !pointerMoved && target === pointerDownTarget ? target : null;
    isDragging = false;
    gameContainer.classList.remove("is-dragging");
    updateHoverInfo(pointer);
    updateMapHover(pointer);
    if (clickTarget) {
      clearHoveredAgent();
      if (clickTarget.type === "agent") {
        showAgentDetails(clickTarget.name, clickTarget.agent);
      } else {
        showWorldNote(clickTarget.index);
      }
    }
  });

  this.input.on("pointermove", (pointer) => {
    if (isDragging && pointer.isDown) {
      if (pointer.x !== dragPosition.x || pointer.y !== dragPosition.y) stopFollowing();
      // Manual panning interrupts any running navigation animation.
      cancelCameraAnimation();
      // Movement of up to 5 px still counts as a click.
      if (Math.hypot(pointer.x - pointerDownPosition.x, pointer.y - pointerDownPosition.y) > 5) {
        pointerMoved = true;
      }
      mapCamera.scrollX -= (pointer.x - dragPosition.x) / mapCamera.zoom;
      mapCamera.scrollY -= (pointer.y - dragPosition.y) / mapCamera.zoom;
      dragPosition = { x: pointer.x, y: pointer.y };
    }
    updateHoverInfo(pointer);
    updateMapHover(pointer);
  });

  // The pointer left the canvas: stop dragging and clear any hover display.
  this.input.on("gameout", () => {
    isDragging = false;
    gameContainer.classList.remove("is-dragging");
    clearHoveredAgent();
  });

  // Wheel zooms by 10% per notch (scroll down = zoom out).
  this.input.on("wheel", (_pointer, _objects, _deltaX, deltaY) => {
    setZoom(mapCamera.zoom * (deltaY > 0 ? 0.9 : 1.1));
  });

}

function renderSnapshot(state) {
  if (!state || typeof state !== "object" || Array.isArray(state) ||
      !parseSimulationTime(state.sys_time)) {
    throw new Error("Invalid snapshot time or state");
  }
  if (!Array.isArray(state.notes_list) || !state.notes_list.every((note) =>
    note && typeof note.content === "string" && isValidTile(note.tile))) {
    throw new Error("Invalid snapshot world notes");
  }
  for (const [name, agent] of Object.entries(state)) {
    if (name === "sys_time" || name === "notes_list") continue;
    if (!isAgentEntry(name, agent) || !isValidTile(agent.tile) ||
        !Array.isArray(agent.pvt_notes) ||
        !agent.pvt_notes.every((note) => typeof note === "string")) {
      throw new Error(`Invalid snapshot data for ${name}`);
    }
    if (!mapScene.textures.exists(`agent:${name}`)) {
      throw new Error(`No character sprite available for ${name}`);
    }
  }

  snapshotObjects.forEach((object) => object.destroy());
  snapshotObjects = [];
  mapTargets = [];
  clearHoveredAgent();
  updateSimulationTime(state.sys_time);

  state.notes_list.forEach(({ tile, content }, index) => {
    const x = (tile.x + 0.5) * tilemap.tileWidth;
    const y = (tile.y + 0.5) * tilemap.tileHeight;
    snapshotObjects.push(mapScene.add.image(x, y, "world-note").setDepth(999));
    mapTargets.push({
      type: "note", index, content,
      bounds: [new Phaser.Geom.Rectangle(tile.x * tilemap.tileWidth,
        tile.y * tilemap.tileHeight, tilemap.tileWidth, tilemap.tileHeight)]
    });
  });

  Object.entries(state).filter(([name, agent]) => isAgentEntry(name, agent)).forEach(([name, agent]) => {
    const { tile, emoji } = agent;
    const x = (tile.x + 0.5) * tilemap.tileWidth;
    const y = (tile.y + 0.5) * tilemap.tileHeight;
    const sprite = mapScene.add.sprite(x, y, `agent:${name}`, 1).setScale(1.25).setDepth(1000);
    const bubble = mapScene.add.image(x, y - 35, "speech-bubble")
      .setDisplaySize(48, 28).setDepth(1001);
    const text = mapScene.add.text(x, y - 39, emoji, {
      fontFamily: '"Segoe UI Emoji", sans-serif', fontSize: "12px"
    }).setOrigin(0.5).setDepth(1002);
    snapshotObjects.push(sprite, bubble, text);
    mapTargets.push({ type: "agent", name, agent, bounds: [sprite.getBounds(), bubble.getBounds()] });
  });
  mapTargets.sort((a, b) => {
    if (a.type !== b.type) return a.type === "agent" ? -1 : 1;
    if (a.type === "agent") return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    return a.index - b.index;
  });

  updateFollowedAgent(state);
  createAgentList(state);
  createNotesList(state);
  if (agentDialog.open) {
    if (openAgentName && isAgentEntry(openAgentName, state[openAgentName])) {
      showAgentDetails(openAgentName, state[openAgentName]);
    } else {
      agentDialog.close();
    }
  }
  notesOpen.disabled = false;
}

async function fetchJSON(url, signal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.json();
}

function enableDagDragging() {
  runDagScroll.addEventListener("wheel", (event) => {
    if (event.deltaY === 0) return;
    event.preventDefault();

    const zoomFactor = event.deltaY > 0 ? 0.9 : 1.1;
    const nextZoom = Math.max(0.5, Math.min(3, dagZoom * zoomFactor));
    if (nextZoom === dagZoom) return;

    const bounds = runDagScroll.getBoundingClientRect();
    const cursorX = event.clientX - bounds.left;
    const cursorY = event.clientY - bounds.top;
    const scale = nextZoom / dagZoom;
    const width = runDagSvg.getBoundingClientRect().width;
    runDagSvg.style.width = `${width * scale}px`;
    runDagScroll.scrollLeft = (runDagScroll.scrollLeft + cursorX) * scale - cursorX;
    runDagScroll.scrollTop = (runDagScroll.scrollTop + cursorY) * scale - cursorY;
    dagZoom = nextZoom;
  }, { passive: false });

  runDagScroll.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || dagDrag) return;
    dagDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: runDagScroll.scrollLeft,
      scrollTop: runDagScroll.scrollTop,
      moved: false
    };
    runDagScroll.classList.add("is-dragging");
  });

  document.addEventListener("pointermove", (event) => {
    if (!dagDrag || event.pointerId !== dagDrag.pointerId) return;
    const deltaX = event.clientX - dagDrag.startX;
    const deltaY = event.clientY - dagDrag.startY;
    if (Math.hypot(deltaX, deltaY) > 5) dagDrag.moved = true;
    if (!dagDrag.moved) return;
    runDagScroll.scrollLeft = dagDrag.scrollLeft - deltaX;
    runDagScroll.scrollTop = dagDrag.scrollTop - deltaY;
    event.preventDefault();
  });

  const finishDrag = (event, canceled) => {
    if (!dagDrag || event.pointerId !== dagDrag.pointerId) return;
    suppressDagClick = dagDrag.moved && !canceled && runDagScroll.contains(event.target);
    dagDrag = null;
    runDagScroll.classList.remove("is-dragging");
  };
  document.addEventListener("pointerup", (event) => finishDrag(event, false));
  document.addEventListener("pointercancel", (event) => finishDrag(event, true));

  runDagScroll.addEventListener("click", (event) => {
    if (!suppressDagClick) return;
    suppressDagClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

async function initializeRecordingControls() {
  enableDagDragging();
  dagViewToggle.addEventListener("click", () => {
    if (workbench.classList.contains("is-dag-selection")) {
      showCityView();
    } else {
      showDagView();
    }
  });
  playPauseButton.addEventListener("click", async () => {
    if (playing) {
      pausePlayback();
    } else if (playbackSnapshots.length > 0) {
      if (currentSnapshotIndex >= playbackSnapshots.length - 1 &&
          !await loadFrame(0)) {
        return;
      }
      if (currentSnapshotIndex >= playbackSnapshots.length - 1) return;
      playing = true;
      updatePlaybackControls();
      scheduleNextFrame();
    }
  });
  playbackSeek.addEventListener("input", () => {
    const index = Number(playbackSeek.value);
    pausePlayback();
    loadFrame(index);
  });
  playbackSpeed.addEventListener("change", () => {
    if (playing && playTimer !== null) scheduleNextFrame();
  });

  try {
    const runs = await fetchJSON("/api/runs");
    if (!Array.isArray(runs) || runs.some((run) =>
      !Number.isSafeInteger(run.run_id) || run.run_id < 0 ||
      typeof run.run_name !== "string" ||
      !(run.parent_snapshot === null || (
        run.parent_snapshot &&
        Number.isSafeInteger(run.parent_snapshot.run_id) &&
        Number.isSafeInteger(run.parent_snapshot.snapshot_sequence)
      )))) {
      throw new Error("Invalid run list");
    }
    if (runs.length === 0) {
      setRecordingMessage("No recordings available.");
      return;
    }
    recordingRuns = runs;
    const snapshotLists = await Promise.all(runs.map(async (run) => {
      const snapshots = await fetchJSON(`/api/runs/${run.run_id}/snapshots`);
      if (!Array.isArray(snapshots) || snapshots.some((snapshot) =>
        !Number.isSafeInteger(snapshot.snapshot_sequence) || snapshot.snapshot_sequence < 0 ||
        typeof snapshot.sys_time !== "string")) {
        throw new Error(`Invalid snapshot list for run ${run.run_id}`);
      }
      return [String(run.run_id), snapshots];
    }));
    snapshotsByRun = new Map(snapshotLists);
    validateRunParents();
    renderRunDag();
    setRecordingMessage("Select a run to open its first snapshot, or choose a snapshot.");
  } catch (error) {
    setRecordingMessage(`Could not load runs: ${error.message}`);
  }
}

function setRecordingMessage(message) {
  recordingMessage.textContent = message;
  playbackMessage.textContent = message;
}

function validateRunParents() {
  const runsById = new Map(recordingRuns.map((run) => [run.run_id, run]));
  for (const run of recordingRuns) {
    if (run.parent_snapshot === null) continue;
    const parentRun = runsById.get(run.parent_snapshot.run_id);
    const parentSnapshots = snapshotsByRun.get(String(run.parent_snapshot.run_id));
    if (!parentRun || !parentSnapshots.some((snapshot) =>
      snapshot.snapshot_sequence === run.parent_snapshot.snapshot_sequence)) {
      throw new Error(`Invalid parent snapshot for run ${run.run_id}`);
    }
  }
}

function renderRunDag() {
  const namespace = "http://www.w3.org/2000/svg";
  const firstNodeX = 220;
  const nodeGap = 64;
  const rowGap = 84;
  const maxSnapshots = Math.max(1, ...recordingRuns.map((run) =>
    snapshotsByRun.get(String(run.run_id)).length));
  const width = Math.max(1220, firstNodeX + (maxSnapshots - 1) * nodeGap + 40);
  const height = 97 + Math.max(0, recordingRuns.length - 1) * rowGap;
  runDagSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  runDagSvg.setAttribute("width", String(width));
  runDagSvg.setAttribute("height", String(height));
  runDagSvg.style.width = dagZoom === 1 ? "" : `${width * dagZoom}px`;
  runDagSvg.replaceChildren();

  const element = (name, attributes, text) => {
    const node = document.createElementNS(namespace, name);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const positions = new Map();
  const rows = recordingRuns.map((run, rowIndex) => {
    const snapshots = snapshotsByRun.get(String(run.run_id));
    const y = 52 + rowIndex * rowGap;
    const runRow = { run, snapshots, y, nodes: [] };
    snapshots.forEach((snapshot, snapshotIndex) => {
      const x = firstNodeX + snapshotIndex * nodeGap;
      const position = { x, y };
      positions.set(`${run.run_id}:${snapshot.snapshot_sequence}`, position);
      runRow.nodes.push({ snapshot, position });
    });
    return runRow;
  });

  const defs = element("defs", {});
  const marker = element("marker", {
    id: "run-dag-arrow", viewBox: "0 0 10 10", refX: "8", refY: "5",
    markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse"
  });
  marker.append(element("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "#61c2a2" }));
  defs.append(marker);
  runDagSvg.append(defs);

  rows.forEach(({ run, y }) => {
    if (run.parent_snapshot === null) return;
    const parent = positions.get(
      `${run.parent_snapshot.run_id}:${run.parent_snapshot.snapshot_sequence}`
    );
    const childRow = rows.find((row) => row.run.run_id === run.run_id);
    const childSnapshot = childRow.snapshots[0];
    const child = childSnapshot
      ? positions.get(`${run.run_id}:${childSnapshot.snapshot_sequence}`)
      : null;
    if (!parent || !child) return;
    const midY = (parent.y + child.y) / 2;
    const edge = element("path", {
      class: "run-dag-edge",
      d: `M ${parent.x} ${parent.y} C ${parent.x} ${midY}, ${child.x} ${midY}, ${child.x} ${child.y}`,
      "marker-end": "url(#run-dag-arrow)",
      "aria-label": `Run ${run.run_id} branches from run ${run.parent_snapshot.run_id} snapshot ${run.parent_snapshot.snapshot_sequence}`
    });
    const title = element(
      "title",
      {},
      `Run ${run.run_id} branches from run ${run.parent_snapshot.run_id}, snapshot ${run.parent_snapshot.snapshot_sequence}`
    );
    edge.append(title);
    runDagSvg.append(edge);
  });

  rows.forEach(({ run, snapshots, y, nodes }) => {
    const rowEndX = nodes.length ? nodes[nodes.length - 1].position.x : firstNodeX;
    runDagSvg.append(element("line", {
      class: "run-dag-track", x1: firstNodeX, y1: y, x2: rowEndX, y2: y
    }));

    const runButton = element("g", {
      class: `run-dag-run${snapshots.length ? "" : " is-empty"}`,
      role: snapshots.length ? "button" : "img",
      tabindex: snapshots.length ? "0" : "-1",
      "aria-label": snapshots.length
        ? `Open run ${run.run_id}, ${run.run_name}, at its first snapshot`
        : `Run ${run.run_id}, ${run.run_name}, has no snapshots`
    });
    runButton.append(
      element("rect", { x: 14, y: y - 28, width: 184, height: 56, rx: 7 }),
      element("text", { x: 26, y: y - 4, class: "run-dag-run-id" }, `RUN ${run.run_id}`),
      element("text", {
        x: 26, y: y + 15, class: "run-dag-run-name",
        textLength: "158", lengthAdjust: "spacingAndGlyphs"
      }, run.run_name)
    );
    if (snapshots.length) {
      const openRun = () => startRecording(run.run_id, snapshots[0].snapshot_sequence);
      runButton.addEventListener("click", openRun);
      runButton.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openRun();
        }
      });
    }
    runDagSvg.append(runButton);

    nodes.forEach(({ snapshot, position }) => {
      const { x, y: nodeY } = position;
      const node = element("g", {
        class: "run-dag-snapshot",
        role: "button",
        tabindex: "0",
        "aria-label": `Open run ${run.run_id}, snapshot ${snapshot.snapshot_sequence}, ${snapshot.sys_time}`
      });
      const time = (snapshot.sys_time.split("T")[1] || "").slice(0, 5);
      node.append(
        element("circle", { cx: x, cy: nodeY, r: 18 }),
        element("text", { x, y: nodeY + 4 }, String(snapshot.snapshot_sequence)),
        element("text", { x, y: nodeY + 31, class: "run-dag-time" }, time)
      );
      node.append(element(
        "title",
        {},
        `Run ${run.run_id} · snapshot ${snapshot.snapshot_sequence} · ${snapshot.sys_time}`
      ));
      const openSnapshot = () => startRecording(run.run_id, snapshot.snapshot_sequence);
      node.addEventListener("click", openSnapshot);
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openSnapshot();
        }
      });
      runDagSvg.append(node);
    });
  });
}

function showDagView() {
  workbench.classList.add("is-dag-selection");
  gameContainer.classList.add("is-dag-view");
  runDag.hidden = false;
  dagControls.hidden = false;
  updateDagViewToggle();
  pausePlayback();
}

function showCityView() {
  if (playbackRunId === null) return;
  workbench.classList.remove("is-dag-selection");
  gameContainer.classList.remove("is-dag-view");
  runDag.hidden = true;
  dagControls.hidden = true;
  updateDagViewToggle();
  pausePlayback();
}

function updateDagViewToggle() {
  const selectorOpen = workbench.classList.contains("is-dag-selection");
  dagViewToggle.setAttribute("data-selector-open", String(selectorOpen));
  dagViewToggle.setAttribute(
    "aria-label",
    selectorOpen ? "Return to city view" : "Open run and snapshot selector"
  );
  dagViewToggle.title = selectorOpen ? "Return to city view" : "Browse runs";
  dagViewLabel.textContent = selectorOpen ? "City" : "Runs";
}

async function startRecording(runId, snapshotSequence) {
  if (starting) return;
  if (playbackRunId !== null && playbackRunId !== String(runId)) stopFollowing();
  pausePlayback();
  starting = true;
  setRecordingMessage(`Loading run ${runId}, snapshot ${snapshotSequence}…`);
  const previousPlayback = {
    runId: playbackRunId,
    snapshots: playbackSnapshots,
    index: currentSnapshotIndex
  };
  playbackRunId = String(runId);
  playbackSnapshots = snapshotsByRun.get(playbackRunId).slice();
  currentSnapshotIndex = -1;
  const index = playbackSnapshots.findIndex((snapshot) =>
    snapshot.snapshot_sequence === snapshotSequence);
  try {
    if (index < 0) throw new Error("Select a snapshot");
    if (await loadFrame(index)) {
      showCityView();
    } else {
      playbackRunId = previousPlayback.runId;
      playbackSnapshots = previousPlayback.snapshots;
      currentSnapshotIndex = previousPlayback.index;
      updatePlaybackControls();
    }
  } catch (error) {
    setRecordingMessage(`Could not start recording: ${error.message}`);
    playbackRunId = previousPlayback.runId;
    playbackSnapshots = previousPlayback.snapshots;
    currentSnapshotIndex = previousPlayback.index;
  } finally {
    starting = false;
    updatePlaybackControls();
  }
}

async function loadFrame(index) {
  if (frameController) frameController.abort();
  const controller = new AbortController();
  frameController = controller;
  const version = ++frameVersion;
  const snapshot = playbackSnapshots[index];
  updatePlaybackControls();
  try {
    const state = await fetchJSON(
      `/api/runs/${playbackRunId}/snapshots/${snapshot.snapshot_sequence}/state`,
      controller.signal
    );
    if (version !== frameVersion) return false;
    renderSnapshot(state);
    currentSnapshotIndex = index;
    updatePlaybackControls();
    recordingMessage.textContent = `Run ${playbackRunId} · snapshot ${snapshot.snapshot_sequence}`;
    playbackMessage.textContent = "";
    setStatus("Recording loaded");
    return true;
  } catch (error) {
    if (version === frameVersion && error.name !== "AbortError") {
      setRecordingMessage(`Could not load snapshot: ${error.message}`);
      if (currentSnapshotIndex >= 0) playbackSeek.value = String(currentSnapshotIndex);
    }
    return false;
  } finally {
    if (version === frameVersion) {
      frameController = null;
      updatePlaybackControls();
    }
  }
}

function updatePlaybackControls() {
  playPauseButton.setAttribute("data-playing", String(playing));
  playPauseButton.setAttribute("aria-label", playing ? "Pause playback" : "Play playback");
  playPauseButton.title = playing ? "Pause" : "Play";
  playPauseButton.disabled = starting || playbackRunId === null ||
    workbench.classList.contains("is-dag-selection") ||
    (!playing && (frameController !== null || currentSnapshotIndex < 0));
  playbackSeek.disabled = starting || currentSnapshotIndex < 0 ||
    workbench.classList.contains("is-dag-selection");
  playbackSpeed.disabled = starting || playbackRunId === null;
  dagViewToggle.disabled = starting || playbackRunId === null;
  playbackSeek.max = String(Math.max(0, playbackSnapshots.length - 1));
  playbackSeek.value = String(Math.max(0, currentSnapshotIndex));
  const snapshot = playbackSnapshots[currentSnapshotIndex];
  const run = recordingRuns.find((recording) =>
    String(recording.run_id) === playbackRunId);
  playbackRunLabel.textContent = run
    ? `Run ${run.run_id} · ${run.run_name}`
    : "Choose a recording";
  playbackPosition.textContent = snapshot
    ? `Snapshot ${snapshot.snapshot_sequence} · ${currentSnapshotIndex + 1} of ${playbackSnapshots.length}`
    : "Choose a run and snapshot";
  playbackCurrentTime.textContent = snapshot ? formatPlaybackTime(snapshot.sys_time) : "—";
  const lastSnapshot = playbackSnapshots[playbackSnapshots.length - 1];
  playbackEndTime.textContent = lastSnapshot ? formatPlaybackTime(lastSnapshot.sys_time) : "—";
}

function formatPlaybackTime(timestamp) {
  const date = parseSimulationTime(timestamp);
  return date
    ? new Intl.DateTimeFormat(undefined, {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC"
    }).format(date)
    : "—";
}

function pausePlayback() {
  playing = false;
  if (playTimer !== null) clearTimeout(playTimer);
  playTimer = null;
  if (frameController) {
    frameController.abort();
    frameController = null;
    frameVersion++;
  }
  updatePlaybackControls();
}

function scheduleNextFrame() {
  if (playTimer !== null) clearTimeout(playTimer);
  playTimer = setTimeout(async () => {
    playTimer = null;
    const loaded = await loadFrame(currentSnapshotIndex + 1);
    if (!playing) return;
    if (!loaded || currentSnapshotIndex >= playbackSnapshots.length - 1) {
      pausePlayback();
    } else {
      scheduleNextFrame();
    }
  }, 1000 / Number(playbackSpeed.value));
}

// Return the highest-priority agent/note under the pointer, or null. The
// pointer is converted from screen space to world space first.
function getMapTarget(pointer) {
  const point = mapCamera.getWorldPoint(pointer.x, pointer.y);
  return mapTargets.find((target) => target.bounds.some((bounds) =>
    Phaser.Geom.Rectangle.Contains(bounds, point.x, point.y))) || null;
}

// Sync the bottom-bar "AGENT/NOTE" display and the floating tooltip with
// whatever is under the pointer. The DOM is only rewritten when the target
// changes; the tooltip position is updated on every call.
function updateMapHover(pointer) {
  const target = getMapTarget(pointer);
  if (target !== hoveredTarget) {
    clearHoveredAgent();
    hoveredTarget = target;
    if (target) {
      if (target.type === "agent") {
        hoverAgentName.textContent = agentFilename(target.name).replaceAll("_", " ");
        hoverAgentProfile.src = `characters/profile/${agentFilename(target.name)}.png`;
        hoverAgentProfile.hidden = false;
        hoverAgentDescription.textContent = target.agent.action_desc;
        agentTooltip.textContent = target.agent.action_desc;
      } else {
        // Notes reuse the agent name slot for their text; CSS truncates it
        // with an ellipsis.
        hoverLabel.textContent = "NOTE";
        hoverAgentName.textContent = target.content;
        agentTooltip.textContent = "Note";
      }
      agentTooltip.hidden = false;
    }
  }
  if (target) positionAgentTooltip(pointer);
}

// True when `tile` has integer x/y inside the map's tile grid.
function isValidTile(tile) {
  return tile && Number.isInteger(tile.x) && Number.isInteger(tile.y) &&
    tile.x >= 0 && tile.y >= 0 && tile.x < tilemap.width && tile.y < tilemap.height;
}

// Show `sys_time` in the header and pick the time-of-day scene for the header
// artwork (CSS reads the data-time-of-day attribute). Returns false if the
// timestamp is missing or unparseable. UTC is used only to preserve the
// timezone-free simulation wall-clock fields in every browser timezone.
function parseSimulationTime(timestamp) {
  if (typeof timestamp !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(timestamp)) {
    return null;
  }
  const date = new Date(`${timestamp}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function updateSimulationTime(timestamp) {
  const date = parseSimulationTime(timestamp);
  if (!date) return false;
  // morning 06-11, afternoon 12-16, evening 17-20, night 21-05
  const hour = date.getUTCHours();
  const period = hour >= 6 && hour < 12 ? "morning"
    : hour >= 12 && hour < 17 ? "afternoon"
    : hour >= 17 && hour < 21 ? "evening" : "night";
  appHeader.dataset.timeOfDay = period;
  headerLandscape.title = period[0].toUpperCase() + period.slice(1);
  simulationTime.dateTime = timestamp;
  simulationTime.textContent = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: "UTC"
  }).format(date);
  return true;
}

// Reset the bottom-bar hover display and hide the tooltip.
function clearHoveredAgent() {
  hoveredTarget = null;
  hoverLabel.textContent = "AGENT";
  hoverAgentName.textContent = "—";
  hoverAgentProfile.hidden = true;
  hoverAgentProfile.removeAttribute("src");
  hoverAgentDescription.textContent = "";
  agentTooltip.hidden = true;
  agentTooltip.textContent = "";
}

// Place the tooltip next to the pointer, keeping it inside the part of the map
// not covered by the Layers pane and flipping above the pointer near the bottom.
function positionAgentTooltip(pointer) {
  const frame = gameContainer.getBoundingClientRect();
  const sidebar = layersSidebar.getBoundingClientRect();
  const visibleWidth = sidebar.width > 0 && sidebar.left < frame.right
    ? Math.max(0, sidebar.left - frame.left - 8) : gameContainer.clientWidth;
  agentTooltip.style.maxWidth = `${Math.max(0, Math.min(240, visibleWidth - 16))}px`;
  const left = Math.max(0, Math.min(pointer.x + 12, visibleWidth - agentTooltip.offsetWidth));
  const below = pointer.y + 16;
  const top = below + agentTooltip.offsetHeight <= gameContainer.clientHeight
    ? below : Math.max(0, pointer.y - agentTooltip.offsetHeight - 8);
  agentTooltip.style.left = `${left}px`;
  agentTooltip.style.top = `${top}px`;
}

// Build the left-pane Agents list from the same snapshot used by the sprites.
function createAgentList(agents) {
  const scrollTop = agentList.scrollTop;
  const focusedFollow = document.activeElement?.classList.contains("agent-follow-action")
    ? document.activeElement.getAttribute("data-agent") : null;
  agentList.replaceChildren();
  const entries = Object.entries(agents).filter(([name, agent]) => isAgentEntry(name, agent)).map(([name, agent]) => {
    const displayName = agentFilename(name).replaceAll("_", " ");
    const row = document.createElement("li");
    row.className = "agent-row";

    const image = document.createElement("img");
    image.className = "agent-row-profile";
    image.src = `characters/profile/${agentFilename(name)}.png`;
    image.alt = "";

    const label = document.createElement("span");
    label.className = "agent-row-name";
    label.textContent = displayName;
    label.title = displayName;

    // Each icon is a small SVG: `path` plus an extra circle added below.
    const goTo = createAgentAction(
      `Go to ${displayName}`,
      "M10 3v3M10 14v3M3 10h3M14 10h3",
      () => navigateToAgent(agent.tile)
    );
    const target = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    target.setAttribute("cx", "10");
    target.setAttribute("cy", "10");
    target.setAttribute("r", "4");
    goTo.firstElementChild.append(target);

    const follow = createAgentAction(
      `Follow ${displayName}`,
      "M10 2v3M10 15v3M2 10h3M15 10h3M6 6h8v8H6z",
      () => toggleAgentFollow(name, agent.tile)
    );
    follow.classList.add("agent-follow-action");
    follow.setAttribute("data-agent", name);
    follow.setAttribute("data-display-name", displayName);

    const details = createAgentAction(
      `Show ${displayName} profile`,
      "M10 9v4M10 6h.01",
      () => showAgentDetails(name, agent)
    );
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "10");
    circle.setAttribute("cy", "10");
    circle.setAttribute("r", "7");
    details.firstElementChild.prepend(circle);

    row.append(image, label, goTo, follow, details);
    agentList.append(row);
    return { name: displayName.toLocaleLowerCase(), row };
  });
  updateFollowButtons();
  if (focusedFollow) {
    const button = [...agentList.querySelectorAll(".agent-follow-action")]
      .find((item) => item.getAttribute("data-agent") === focusedFollow);
    if (button) button.focus({ preventScroll: true });
  }

  // Case-insensitive substring filter; shows an empty message if nothing matches.
  agentSearch.oninput = () => {
    const query = agentSearch.value.trim().toLocaleLowerCase();
    let visible = 0;
    entries.forEach((entry) => {
      const matches = entry.name.includes(query);
      entry.row.hidden = !matches;
      if (matches) visible += 1;
    });
    agentList.hidden = visible === 0;
    agentEmpty.hidden = visible !== 0;
  };
  agentSearch.dispatchEvent(new Event("input"));
  agentList.scrollTop = scrollTop;
}

function updateFollowButtons() {
  agentList.querySelectorAll(".agent-follow-action").forEach((button) => {
    const active = button.getAttribute("data-agent") === followedAgent;
    const label = `${active ? "Stop following" : "Follow"} ${button.getAttribute("data-display-name")}`;
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", label);
    button.title = label;
  });
}

function stopFollowing() {
  if (followedAgent === null) return;
  followedAgent = null;
  followedTile = null;
  cancelCameraAnimation();
  updateFollowButtons();
}

function toggleAgentFollow(name, tile) {
  if (followedAgent === name) {
    stopFollowing();
    return;
  }
  navigateToAgent(tile);
  followedAgent = name;
  followedTile = { ...tile };
  updateFollowButtons();
}

function updateFollowedAgent(state) {
  if (followedAgent === null) return;
  const agent = state[followedAgent];
  if (!isAgentEntry(followedAgent, agent)) {
    stopFollowing();
    return;
  }
  if (agent.tile.x === followedTile.x && agent.tile.y === followedTile.y) return;
  followedTile = { ...agent.tile };
  const frame = gameContainer.getBoundingClientRect();
  const sidebar = layersSidebar.getBoundingClientRect();
  const visibleWidth = sidebar.width > 0 && sidebar.left < frame.right
    ? Math.max(0, sidebar.left - frame.left) : mapCamera.width;
  const offset = (mapCamera.width - visibleWidth) / (2 * mapCamera.zoom);
  animateCameraTo(mapCamera.zoom, (agent.tile.x + 0.5) * tilemap.tileWidth,
    (agent.tile.y + 0.5) * tilemap.tileHeight, offset,
    Math.min(350, 700 / Number(playbackSpeed.value)));
}

// Create an icon-only button (20x20 SVG with one path) with an accessible
// label. Shared by the agent list and the notes dialog.
function createAgentAction(label, path, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "agent-row-action";
  button.setAttribute("aria-label", label);
  button.title = label;
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 20 20");
  icon.setAttribute("aria-hidden", "true");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", path);
  icon.append(line);
  button.append(icon);
  button.addEventListener("click", onClick);
  return button;
}

// Animate the camera to a tile at a comfortable zoom. Used for agents (list,
// private notes) and for world notes. If the open Layers pane covers the map,
// the target is centered in the visible part instead of the whole canvas.
function navigateToAgent(tile) {
  stopFollowing();
  const frame = gameContainer.getBoundingClientRect();
  const sidebar = layersSidebar.getBoundingClientRect();
  let visibleWidth = sidebar.width > 0 && sidebar.left < frame.right
    ? Math.max(0, sidebar.left - frame.left) : mapCamera.width;
  // If almost nothing is visible beside the Layers pane, collapse it.
  if (visibleWidth < 160 && !layersSidebar.classList.contains("is-collapsed")) {
    setPaneCollapsed("right", layersSidebar, layersToggle, "layers");
    visibleWidth = mapCamera.width;
  }

  // Fit roughly 30 by 20 tiles in the unobscured map area.
  const zoom = Phaser.Math.Clamp(Math.min(visibleWidth / (30 * tilemap.tileWidth),
    mapCamera.height / (20 * tilemap.tileHeight), 1.25), 0.05, 8);
  // The last argument shifts the view so the tile sits in the middle of the
  // unobscured area (in world pixels, hence the division by zoom).
  animateCameraTo(zoom, (tile.x + 0.5) * tilemap.tileWidth,
    (tile.y + 0.5) * tilemap.tileHeight, (mapCamera.width - visibleWidth) / (2 * zoom));
  // Navigating to an agent is not a place selection, so drop the tree highlight.
  if (selectedLocation) {
    selectedLocation.classList.remove("selected");
    selectedLocation = null;
  }
}

// Fill the notes dialog: WORLD NOTES from notes_list first, then PRIVATE NOTES
// grouped by agent (only agents with at least one note). Each entry gets a
// "go to" button; empty sections show a placeholder message.
function createNotesList(state) {
  const worldList = document.getElementById("world-notes");
  const privateList = document.getElementById("private-notes");
  worldList.replaceChildren();
  privateList.replaceChildren();

  // Append one entry (label + text + go-to button) to `list`. The button closes
  // the dialog and navigates to `tile`.
  const addNote = (list, label, content, tile, actionLabel) => {
    const item = document.createElement("li");
    item.className = "notes-item";
    const body = document.createElement("div");
    body.className = "notes-item-content";
    const heading = document.createElement("span");
    heading.className = "notes-item-label";
    heading.textContent = label;
    const text = document.createElement("p");
    text.textContent = content;
    body.append(heading, text);
    const goTo = createAgentAction(actionLabel, "M10 3v3M10 14v3M3 10h3M14 10h3", () => {
      notesDialog.close();
      navigateToAgent(tile);
    });
    const target = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    target.setAttribute("cx", "10");
    target.setAttribute("cy", "10");
    target.setAttribute("r", "4");
    goTo.firstElementChild.append(target);
    item.append(body, goTo);
    list.append(item);
  };

  state.notes_list.forEach(({ tile, content }) => {
    addNote(worldList, `Tile ${tile.x}, ${tile.y}`, content, tile,
      `Go to note at tile ${tile.x}, ${tile.y}`);
  });
  Object.entries(state).filter(([name, agent]) => isAgentEntry(name, agent))
    .forEach(([name, agent]) => {
      const displayName = agentFilename(name).replaceAll("_", " ");
      agent.pvt_notes.forEach((note) => {
        addNote(privateList, displayName, note, agent.tile, `Go to ${displayName}`);
      });
    });
  document.getElementById("world-notes-empty").hidden = worldList.children.length > 0;
  document.getElementById("private-notes-empty").hidden = privateList.children.length > 0;
}

// Open the notes dialog scrolled to world note `index` and flash that entry
// (CSS class is-highlighted) so the viewer can spot it. Called when a note on
// the map is clicked.
function showWorldNote(index) {
  const item = document.getElementById("world-notes").children[index];
  notesDialog.showModal();
  notesDialogClose.focus();
  const top = notesDialog.scrollTop + item.getBoundingClientRect().top -
    notesDialog.getBoundingClientRect().top - 20;
  notesDialog.scrollTo({ top, behavior: "instant" });
  // Remove then re-add the class on the next frame so the flash restarts even
  // if the same note is opened twice.
  item.classList.remove("is-highlighted");
  item.onanimationend = () => item.classList.remove("is-highlighted");
  requestAnimationFrame(() => {
    if (!notesDialog.open) return;
    item.classList.add("is-highlighted");
  });
}

// Fill and open the agent profile dialog. Opened from the sidebar's profile
// button and by clicking an agent on the map.
function showAgentDetails(name, agent) {
  openAgentName = name;
  document.getElementById("agent-dialog-name").textContent = agentFilename(name).replaceAll("_", " ");
  document.getElementById("agent-dialog-profile").src = `characters/profile/${agentFilename(name)}.png`;
  document.getElementById("agent-dialog-tile").textContent = `Tile ${agent.tile.x}, ${agent.tile.y}`;
  document.getElementById("agent-dialog-emoji").textContent = agent.emoji;
  document.getElementById("agent-dialog-action").textContent = agent.action_desc;
  const notes = document.getElementById("agent-dialog-notes");
  notes.replaceChildren();
  agent.pvt_notes.forEach((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    notes.append(item);
  });
  document.getElementById("agent-dialog-no-notes").hidden = agent.pvt_notes.length > 0;
  if (!agentDialog.open) {
    agentDialog.showModal();
    agentDialogClose.focus();
  }
}

// Phaser stores each map layer as rows of tiles; this returns that grid.
function getMapLayerData(name) {
  const layer = tilemap.layers.find((item) => item.name === name);
  if (!layer) {
    throw new Error(`Could not find map layer "${name}"`);
  }
  return layer.data;
}

// Build sector → arena → object navigation from the metadata, retaining
// references to the entries so search can hide or expand them later. Sectors
// and arenas are expandable branches; objects are leaf buttons. Every item
// has a click listener (ENTRY POINT) that calls selectLocation().
function createLocationTree() {
  if (!Array.isArray(locationMetadata.locations)) {
    throw new Error("Location metadata does not contain a locations list");
  }

  locationTree.replaceChildren();
  locationEntries = locationMetadata.locations.map((sector) => {
    const sectorEntry = createLocationBranch(
      sector.name,
      sector.bounds,
      "sector-node",
      `${sector.arenas.length} ${sector.arenas.length === 1 ? "area" : "areas"}`
    );
    sectorEntry.arenas = sector.arenas.map((arena) => {
      const arenaEntry = createLocationBranch(
        arena.name,
        arena.bounds,
        "arena-node",
        arena.objects.length
          ? `${arena.objects.length} ${arena.objects.length === 1 ? "object" : "objects"}`
          : ""
      );
      arenaEntry.objects = arena.objects.map((object) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "location-object";
        button.textContent = object.name;
        button.title = object.name;
        button.addEventListener("click", () => {
          selectLocation(button, object.bounds);
        });
        arenaEntry.children.append(button);
        return { name: object.name, element: button };
      });
      sectorEntry.children.append(arenaEntry.details);
      return arenaEntry;
    });
    locationTree.append(sectorEntry.details);
    return sectorEntry;
  });
}

// A branch is a native expandable details element whose summary selects its
// map bounds; it is used for both sectors and arenas.
function createLocationBranch(name, bounds, className, count) {
  const details = document.createElement("details");
  details.className = `location-branch ${className}`;

  const summary = document.createElement("summary");
  summary.setAttribute("role", "treeitem");
  summary.title = name;

  const caret = document.createElement("span");
  caret.className = "tree-caret";
  caret.setAttribute("aria-hidden", "true");
  caret.textContent = "›";

  const label = document.createElement("span");
  label.className = "tree-name";
  label.textContent = name;

  summary.append(caret, label);
  if (count) {
    const countLabel = document.createElement("span");
    countLabel.className = "tree-count";
    countLabel.textContent = count;
    summary.append(countLabel);
  }
  summary.addEventListener("click", () => {
    selectLocation(summary, bounds);
  });

  const children = document.createElement("div");
  children.className = "tree-children";
  details.append(summary, children);
  return { name, bounds, details, summary, children, arenas: [], objects: [] };
}

// A match at a parent shows its descendants; a child match keeps its ancestors
// visible and opens the relevant branches. Runs on every keystroke in the
// Places search box.
function filterLocationTree() {
  const query = locationSearch.value.trim().toLocaleLowerCase();
  let visibleCount = 0;

  locationEntries.forEach((sector) => {
    const sectorMatches = sector.name.toLocaleLowerCase().includes(query);
    let sectorVisible = !query || sectorMatches;

    sector.arenas.forEach((arena) => {
      const arenaMatches = arena.name.toLocaleLowerCase().includes(query);
      const objectMatches = arena.objects.filter((object) =>
        object.name.toLocaleLowerCase().includes(query)
      );
      const arenaVisible = !query || sectorMatches || arenaMatches || objectMatches.length > 0;
      arena.details.hidden = !arenaVisible;
      sectorVisible = sectorVisible || arenaVisible;

      arena.objects.forEach((object) => {
        const objectVisible = !query || sectorMatches || arenaMatches ||
          object.name.toLocaleLowerCase().includes(query);
        object.element.hidden = !objectVisible;
      });

      if (query && (objectMatches.length > 0 || arenaMatches)) {
        sector.details.open = true;
        arena.details.open = true;
      }
    });

    sector.details.hidden = !sectorVisible;
    if (query && sectorMatches) {
      sector.details.open = true;
    }
  });

  visibleCount = locationEntries.filter((sector) => !sector.details.hidden).length;
  locationEmpty.hidden = visibleCount > 0;
  locationTree.hidden = visibleCount === 0;
}

// Highlight the chosen tree item and move the camera to its recorded bounds.
function selectLocation(element, bounds) {
  if (selectedLocation) {
    selectedLocation.classList.remove("selected");
  }
  selectedLocation = element;
  selectedLocation.classList.add("selected");
  navigateToBounds(bounds);
}

// Bounds are in tiles; convert to pixels and fit them with padding in the view.
function navigateToBounds(bounds) {
  if (!bounds || !mapCamera || !tilemap) {
    return;
  }
  stopFollowing();

  const tileWidth = tilemap.tileWidth;
  const tileHeight = tilemap.tileHeight;
  const paddingTiles = 4;  // margin around the bounds, in tiles, on every side
  const targetWidth = (bounds.width + paddingTiles * 2) * tileWidth;
  const targetHeight = (bounds.height + paddingTiles * 2) * tileHeight;
  const zoom = Math.min(
    (mapCamera.width - 48) / targetWidth,
    (mapCamera.height - 48) / targetHeight
  );
  animateCameraTo(
    Phaser.Math.Clamp(zoom, 0.05, 8),
    (bounds.x + bounds.width / 2) * tileWidth,
    (bounds.y + bounds.height / 2) * tileHeight
  );
}

// Convert the pointer from screen space to map space, then look up the tile's
// sector, arena, and object IDs in the technical layers and metadata. Called
// on every pointer move/up; repeated calls for the same tile are skipped.
function updateHoverInfo(pointer) {
  const worldPoint = mapCamera.getWorldPoint(pointer.x, pointer.y);
  const tileX = Math.floor(worldPoint.x / tilemap.tileWidth);
  const tileY = Math.floor(worldPoint.y / tilemap.tileHeight);
  if (tileX < 0 || tileY < 0 || tileX >= tilemap.width || tileY >= tilemap.height) {
    resetHoverInfo();
    return;
  }

  const tileKey = `${tileX},${tileY}`;
  if (tileKey === lastHoveredTile) {
    return;
  }
  lastHoveredTile = tileKey;

  // The layer stores numeric tile indices; metadata maps those indices to names.
  const getName = (layer, lookup) => {
    const tile = layer[tileY][tileX];
    return lookup[String(tile.index)] || "—";
  };

  const sector = getName(locationLayers.sector, locationMetadata.sector);
  const arena = getName(locationLayers.arena, locationMetadata.arena);
  const object = getName(locationLayers.object, locationMetadata.object);
  // The status bar displays one-based tile numbers, unlike snapshot data.
  document.getElementById("hover-tile").textContent = `${tileX + 1}, ${tileY + 1}`;
  document.getElementById("hover-sector").textContent = sector;
  document.getElementById("hover-arena").textContent = arena;
  document.getElementById("hover-object").textContent = object;
  const path = [sector, arena, object].filter((name) => name !== "—").join(" › ");
  locationSummary.textContent = path || "No named location";
  locationToggle.title = path || "No named location";
}

// Clear the last tile and status display when the pointer is outside map bounds.
function resetHoverInfo() {
  lastHoveredTile = null;
  document.getElementById("hover-tile").textContent = "—";
  ["sector", "arena", "object"].forEach((field) => {
    document.getElementById(`hover-${field}`).textContent = "—";
  });
  locationSummary.textContent = "Move cursor over map";
  locationToggle.title = "Location details";
}

// ENTRY POINT (called once from create()): wire HTML buttons, dialogs and
// keyboard shortcuts to camera and pane actions.
function enableControls() {
  // Zoom buttons change zoom by 25% per click; fit-map animates to the full map.
  document.getElementById("zoom-in").addEventListener("click", () => {
    setZoom(mapCamera.zoom * 1.25);
  });
  document.getElementById("zoom-out").addEventListener("click", () => {
    setZoom(mapCamera.zoom / 1.25);
  });
  document.getElementById("fit-map").addEventListener("click", () => fitMap(true));
  // Pane collapse buttons and drag/keyboard resize handles (min/max in px).
  locationsToggle.addEventListener("click", () => {
    setPaneCollapsed("left", locationsSidebar, locationsToggle, "locations");
  });
  layersToggle.addEventListener("click", () => {
    setPaneCollapsed("right", layersSidebar, layersToggle, "layers");
  });
  enablePaneResizing(locationsResizer, "left", locationsSidebar, 190, 360);
  enablePaneResizing(layersResizer, "right", layersSidebar, 220, 420);
  // Status-bar popover with the hovered sector/arena/object details.
  locationToggle.addEventListener("click", () => {
    setLocationPanelOpen(locationPanel.hidden);
  });
  locationClose.addEventListener("click", () => {
    setLocationPanelOpen(false);
  });
  locationSearch.addEventListener("input", filterLocationTree);
  // The left pane switches between the Places tree and the Agents list.
  const placesButton = document.getElementById("places-section-button");
  const agentsButton = document.getElementById("agents-section-button");
  const selectSection = (showAgents) => {
    document.getElementById("places-section").hidden = showAgents;
    document.getElementById("agents-section").hidden = !showAgents;
    placesButton.setAttribute("aria-pressed", String(!showAgents));
    agentsButton.setAttribute("aria-pressed", String(showAgents));
    document.getElementById("navigation-heading").textContent = showAgents ? "Explore agents" : "Explore places";
    document.getElementById("navigation-description").textContent = showAgents
      ? "Find a resident or view their profile."
      : "Search and select a location to zoom in.";
  };
  placesButton.addEventListener("click", () => selectSection(false));
  agentsButton.addEventListener("click", () => selectSection(true));
  // Dialog open/close. Escape is handled in the capture phase so that only the
  // dialog closes, not other Escape handlers on the page.
  agentDialogClose.addEventListener("click", () => agentDialog.close());
  notesOpen.addEventListener("click", () => {
    notesDialog.showModal();
    notesDialogClose.focus();
  });
  notesDialogClose.addEventListener("click", () => notesDialog.close());
  document.addEventListener("keydown", (event) => {
    const openDialog = agentDialog.open ? agentDialog : notesDialog.open ? notesDialog : null;
    if (openDialog && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      openDialog.close();
    }
  }, true);
  // "/" focuses the active search box unless a dialog is open or the user is
  // already typing in a field.
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !agentDialog.open && !notesDialog.open &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) &&
        !document.activeElement.isContentEditable) {
      event.preventDefault();
      (document.getElementById("agents-section").hidden ? locationSearch : agentSearch).focus();
    }
  });
}

// Resizing updates a CSS width variable and supports both pointer and keyboard
// input. Clamp the width to keep room for the map and update accessibility values.
function enablePaneResizing(handle, side, pane, minimum, maximum) {
  const setWidth = (width) => {
    // Left pane: keep at least 320 px for the map. Right pane: at most 45%.
    const availableMaximum = side === "left"
      ? workbench.clientWidth - 320
      : workbench.clientWidth * 0.45;
    const effectiveMaximum = Math.max(minimum, Math.min(maximum, availableMaximum));
    const boundedWidth = Phaser.Math.Clamp(width, minimum, effectiveMaximum);
    workbench.style.setProperty(`--${side}-pane-width`, `${boundedWidth}px`);
    handle.setAttribute("aria-valuenow", String(Math.round(boundedWidth)));
    handle.setAttribute("aria-valuetext", `${Math.round(boundedWidth)} pixels`);
  };

  const currentWidth = () => pane.getBoundingClientRect().width;
  if (!pane.classList.contains("is-collapsed")) {
    setWidth(currentWidth());
  }

  handle.addEventListener("pointerdown", (event) => {
    if (pane.classList.contains("is-collapsed")) {
      return;
    }

    event.preventDefault();
    handle.focus();
    const startX = event.clientX;
    const startWidth = currentWidth();
    // Dragging right grows the left pane but shrinks the right pane.
    const direction = side === "left" ? 1 : -1;
    handle.classList.add("is-resizing");
    // Pointer capture keeps move/up events flowing even outside the handle.
    handle.setPointerCapture(event.pointerId);

    const resize = (pointerEvent) => {
      setWidth(startWidth + (pointerEvent.clientX - startX) * direction);
    };
    const finish = (pointerEvent) => {
      handle.classList.remove("is-resizing");
      if (handle.hasPointerCapture(pointerEvent.pointerId)) {
        handle.releasePointerCapture(pointerEvent.pointerId);
      }
      handle.removeEventListener("pointermove", resize);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
    };

    handle.addEventListener("pointermove", resize);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
  });

  // Keyboard resizing on the focused handle: arrows move by 10 px, Home/End
  // jump to the minimum/maximum.
  handle.addEventListener("keydown", (event) => {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Home") {
      event.preventDefault();
      setWidth(minimum);
    } else if (event.key === "End") {
      event.preventDefault();
      setWidth(maximum);
    } else if (direction) {
      event.preventDefault();
      setWidth(currentWidth() + direction * (side === "left" ? 1 : -1) * 10);
    }
  });
}

// Toggle a side pane between collapsed and expanded. Keep CSS layout, button
// labels, and accessibility state in sync.
function setPaneCollapsed(side, pane, button, label) {
  const isCollapsed = !pane.classList.contains("is-collapsed");
  pane.classList.toggle("is-collapsed", isCollapsed);
  workbench.classList.toggle(`${side}-collapsed`, isCollapsed);

  const action = isCollapsed ? "Expand" : "Collapse";
  button.setAttribute("aria-label", `${action} ${label} pane`);
  button.setAttribute("title", `${action} ${label} pane`);
  button.setAttribute("aria-expanded", String(!isCollapsed));
}

// Show or hide the status-bar location details popover.
function setLocationPanelOpen(isOpen) {
  locationPanel.hidden = !isOpen;
  const label = `${isOpen ? "Hide" : "Show"} location details`;
  locationToggle.setAttribute("aria-label", label);
  locationToggle.title = label;
  locationToggle.setAttribute("aria-expanded", String(isOpen));
}

// Add one checkbox (in the Layers pane) for a technical map layer and return
// it. Its change event (ENTRY POINT) re-applies layer visibility.
function createOverlayOption(layerName) {
  const label = document.createElement("label");
  label.className = "overlay-option";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.setAttribute("aria-label", `Show ${layerName.trim()}`);
  checkbox.addEventListener("change", updateLayerVisibility);

  const name = document.createElement("span");
  name.textContent = layerName.trim();

  label.append(checkbox, name);
  overlayOptions.append(label);
  return checkbox;
}

// Technical visibility follows the checkboxes; visual visibility follows Tiled.
function updateLayerVisibility() {
  renderedLayers.forEach(({ layer, layerData, isTechnical, overlayCheckbox }) => {
    const visible = isTechnical
      ? overlayCheckbox.checked
      : layerData.visible !== false;
    layer.setVisible(visible);
  });
}

// Center and zoom the camera to fit the entire map inside the viewport. The
// initial framing in create() is instant; the Fit button passes animate=true.
function fitMap(animate = false) {
  if (!mapCamera || !tilemap) {
    return;
  }
  stopFollowing();

  const padding = 48;
  const zoom = Math.min(
    (mapCamera.width - padding) / tilemap.widthInPixels,
    (mapCamera.height - padding) / tilemap.heightInPixels
  );
  if (animate) {
    animateCameraTo(Phaser.Math.Clamp(zoom, 0.05, 8),
      tilemap.widthInPixels / 2, tilemap.heightInPixels / 2);
    return;
  }
  setZoom(zoom);
  mapCamera.centerOn(tilemap.widthInPixels / 2, tilemap.heightInPixels / 2);
}

// Smoothly move the camera so (centerX, centerY) in world pixels is centered at
// the given zoom. `scrollOffset` shifts the final view horizontally (world px).
// Interpolates zoom geometrically and the view center linearly so the motion
// reads as one continuous pan-and-zoom. Scroll is zoom-independent in Phaser,
// so a linear scroll change is a linear center change. Manual zoom or drag
// input cancels the transition. With prefers-reduced-motion, jumps instantly.
function animateCameraTo(zoom, centerX, centerY, scrollOffset = 0, duration = 700) {
  cancelCameraAnimation();
  const targetScrollX = centerX - mapCamera.width / 2 + scrollOffset;
  const targetScrollY = centerY - mapCamera.height / 2;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    mapCamera.setZoom(zoom);
    mapCamera.setScroll(targetScrollX, targetScrollY);
    return;
  }

  const startZoom = mapCamera.zoom;
  const startX = mapCamera.scrollX;
  const startY = mapCamera.scrollY;
  const startTime = performance.now();
  // One animation frame: ease-in-out cubic progress, then re-schedule itself
  // until progress reaches 1.
  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    mapCamera.setZoom(startZoom * (zoom / startZoom) ** eased);
    mapCamera.setScroll(startX + (targetScrollX - startX) * eased,
      startY + (targetScrollY - startY) * eased);
    cameraAnimation = progress < 1 ? requestAnimationFrame(step) : null;
  };
  cameraAnimation = requestAnimationFrame(step);
}

// Stop a running animateCameraTo() transition, if any.
function cancelCameraAnimation() {
  if (cameraAnimation !== null) {
    cancelAnimationFrame(cameraAnimation);
    cameraAnimation = null;
  }
}

// Bound every instant zoom request (wheel, buttons) to avoid unusably small or
// large values. It also cancels any running transition so the user wins.
function setZoom(zoom) {
  stopFollowing();
  cancelCameraAnimation();
  mapCamera.setZoom(Phaser.Math.Clamp(zoom, 0.05, 8));
}

// Status messages: the header text and live indicator show load success...
function setStatus(message) {
  statusElement.textContent = message;
  statusElement.classList.remove("error");
  statusIndicator.classList.add("is-ready");
}

// ...or failure while loading the map assets.
function showError(message) {
  statusElement.textContent = `Unable to load the map: ${message}`;
  statusElement.classList.add("error");
  statusIndicator.classList.remove("is-ready");
}
