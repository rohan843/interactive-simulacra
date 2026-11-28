// The Tiled map provides layers and tilesets; location metadata adds names and
// bounds for navigation. UI state supplies the agents' current tile positions.
const MAP_URL = "map-assets/the_ville_jan7-2.json";
const LOCATION_METADATA_URL = "map-assets/location-metadata.json";
// Request a fresh snapshot on each page load instead of reusing a cached one.
const UI_STATE_URL = `ui-state.json?v=${Date.now()}`;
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
// All other map layers are treated as optional technical overlays.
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
let mapCamera;
let tilemap;
let locationMetadata;
let locationLayers;
let renderedLayers = [];
let locationEntries = [];
let selectedLocation;
let isDragging = false;
let dragPosition;
let pointerDownPosition;
let pointerDownTarget;
let pointerMoved;
let mapTargets = [];
let hoveredTarget = null;
let cameraAnimation = null;
let lastHoveredTile = null;
let loadFailed = false;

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

const game = new Phaser.Game(config);

function agentFilename(name) {
  return name.split(" ").map((word) =>
    word[0].toUpperCase() + word.slice(1)
  ).join("_");
}

function isAgentEntry(name, value) {
  return name !== "sys_time" && name !== "notes_list" &&
    value && typeof value === "object" && value.tile &&
    typeof value.emoji === "string" && typeof value.action_desc === "string";
}

// Queue all files before creating the scene; any failed load prevents setup.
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
  this.load.json("ui-state", UI_STATE_URL);
}

// Build one static scene from the loaded snapshot. Updating the JSON requires
// a page reload; there is no polling or movement animation yet.
function create() {
  if (loadFailed) {
    return;
  }

  tilemap = this.make.tilemap({ key: "ville-map" });
  const agents = this.cache.json.get("ui-state");
  if (!updateSimulationTime(agents.sys_time)) {
    showError("Invalid sys_time in ui-state.json");
    return;
  }
  if (!Array.isArray(agents.notes_list) || !agents.notes_list.every((note) =>
    note && typeof note.content === "string" && isValidTile(note.tile))) {
    showError("Invalid notes_list in ui-state.json");
    return;
  }
  // Positions are zero-based tile indices, not pixel coordinates.
  for (const [name, agent] of Object.entries(agents)) {
    if (!isAgentEntry(name, agent)) {
      continue;
    }
    const tile = agent?.tile;
    if (!isValidTile(tile)) {
      showError(`Invalid tile coordinates for ${name} in ui-state.json`);
      return;
    }
    if (typeof agent.emoji !== "string" || typeof agent.action_desc !== "string" ||
        !Array.isArray(agent.pvt_notes) || !agent.pvt_notes.every((note) => typeof note === "string")) {
      showError(`Invalid emoji, action description or private notes for ${name} in ui-state.json`);
      return;
    }
  }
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

  mapTargets = [];
  agents.notes_list.forEach(({ tile, content }, index) => {
    const x = (tile.x + 0.5) * tilemap.tileWidth;
    const y = (tile.y + 0.5) * tilemap.tileHeight;
    this.add.image(x, y, "world-note").setDepth(999);
    mapTargets.push({
      type: "note",
      index,
      content,
      bounds: [new Phaser.Geom.Rectangle(tile.x * tilemap.tileWidth,
        tile.y * tilemap.tileHeight, tilemap.tileWidth, tilemap.tileHeight)]
    });
  });

  // Center each sprite on its tile. Frame 1 is the middle frame of the
  // downward-facing row (standing); depth 1000 draws agents over map layers.
  Object.entries(agents).filter(([name, agent]) => isAgentEntry(name, agent)).forEach(([name, agent]) => {
    const { tile, emoji } = agent;
    const x = (tile.x + 0.5) * tilemap.tileWidth;
    const y = (tile.y + 0.5) * tilemap.tileHeight;
    const sprite = this.add.sprite(
      x,
      y,
      `agent:${name}`,
      1
    ).setScale(1.25).setDepth(1000);
    const bubble = this.add.image(x, y - 35, "speech-bubble")
      .setDisplaySize(48, 28).setDepth(1001);
    // Center the smaller text within the bubble body, above its tail.
    this.add.text(x, y - 39, emoji, {
      fontFamily: '"Segoe UI Emoji", sans-serif',
      fontSize: "12px"
    }).setOrigin(0.5).setDepth(1002);

    mapTargets.push({ type: "agent", name, agent, bounds: [sprite.getBounds(), bubble.getBounds()] });
  });
  // Resolve every pointer interaction in the same order, independent of draw order.
  mapTargets.sort((a, b) => {
    if (a.type !== b.type) return a.type === "agent" ? -1 : 1;
    if (a.type === "agent") return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    return a.index - b.index;
  });

  mapCamera = this.cameras.main;
  createLocationTree();
  createAgentList(agents);
  createNotesList(agents);
  fitMap();
  enableControls();
  notesOpen.disabled = false;
  setStatus(
    `Loaded ${tilemap.width} × ${tilemap.height} tiles · ${tilemap.layers.length} layers · ${tilemap.tilesets.length} tilesets`
  );

  // Dragging pans the camera; dividing screen movement by zoom converts it
  // into world-space movement so dragging feels consistent at any zoom.
  this.input.on("pointerdown", (pointer) => {
    isDragging = true;
    gameContainer.classList.add("is-dragging");
    dragPosition = { x: pointer.x, y: pointer.y };
    pointerDownPosition = { x: pointer.x, y: pointer.y };
    pointerDownTarget = getMapTarget(pointer);
    pointerMoved = false;
  });

  this.input.on("pointerup", (pointer) => {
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
      cancelCameraAnimation();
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

  this.input.on("gameout", () => {
    isDragging = false;
    gameContainer.classList.remove("is-dragging");
    clearHoveredAgent();
  });

  this.input.on("wheel", (_pointer, _objects, _deltaX, deltaY) => {
    setZoom(mapCamera.zoom * (deltaY > 0 ? 0.9 : 1.1));
  });

}

function getMapTarget(pointer) {
  const point = mapCamera.getWorldPoint(pointer.x, pointer.y);
  return mapTargets.find((target) => target.bounds.some((bounds) =>
    Phaser.Geom.Rectangle.Contains(bounds, point.x, point.y))) || null;
}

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
        hoverLabel.textContent = "NOTE";
        hoverAgentName.textContent = target.content;
        agentTooltip.textContent = "Note";
      }
      agentTooltip.hidden = false;
    }
  }
  if (target) positionAgentTooltip(pointer);
}

function isValidTile(tile) {
  return tile && Number.isInteger(tile.x) && Number.isInteger(tile.y) &&
    tile.x >= 0 && tile.y >= 0 && tile.x < tilemap.width && tile.y < tilemap.height;
}

// The JSON is a snapshot: the displayed time changes only when it is reloaded.
function updateSimulationTime(timestamp) {
  if (typeof timestamp !== "string" || !timestamp.trim()) {
    return false;
  }
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const hour = date.getHours();
  const period = hour >= 6 && hour < 12 ? "morning"
    : hour >= 12 && hour < 17 ? "afternoon"
    : hour >= 17 && hour < 21 ? "evening" : "night";
  appHeader.dataset.timeOfDay = period;
  headerLandscape.title = period[0].toUpperCase() + period.slice(1);
  simulationTime.dateTime = timestamp;
  simulationTime.textContent = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit"
  }).format(date);
  return true;
}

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

// Keep the agent list and dialog tied to the same snapshot used by the sprites.
function createAgentList(agents) {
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

    row.append(image, label, goTo, details);
    agentList.append(row);
    return { name: displayName.toLocaleLowerCase(), row };
  });

  agentSearch.addEventListener("input", () => {
    const query = agentSearch.value.trim().toLocaleLowerCase();
    let visible = 0;
    entries.forEach((entry) => {
      const matches = entry.name.includes(query);
      entry.row.hidden = !matches;
      if (matches) visible += 1;
    });
    agentList.hidden = visible === 0;
    agentEmpty.hidden = visible !== 0;
  });
}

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

function navigateToAgent(tile) {
  const frame = gameContainer.getBoundingClientRect();
  const sidebar = layersSidebar.getBoundingClientRect();
  let visibleWidth = sidebar.width > 0 && sidebar.left < frame.right
    ? Math.max(0, sidebar.left - frame.left) : mapCamera.width;
  if (visibleWidth < 160 && !layersSidebar.classList.contains("is-collapsed")) {
    setPaneCollapsed("right", layersSidebar, layersToggle, "layers");
    visibleWidth = mapCamera.width;
  }

  // Fit roughly 30 by 20 tiles in the unobscured map area.
  const zoom = Phaser.Math.Clamp(Math.min(visibleWidth / (30 * tilemap.tileWidth),
    mapCamera.height / (20 * tilemap.tileHeight), 1.25), 0.05, 8);
  animateCameraTo(zoom, (tile.x + 0.5) * tilemap.tileWidth,
    (tile.y + 0.5) * tilemap.tileHeight, (mapCamera.width - visibleWidth) / (2 * zoom));
  if (selectedLocation) {
    selectedLocation.classList.remove("selected");
    selectedLocation = null;
  }
}

function createNotesList(state) {
  const worldList = document.getElementById("world-notes");
  const privateList = document.getElementById("private-notes");
  worldList.replaceChildren();
  privateList.replaceChildren();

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

function showWorldNote(index) {
  const item = document.getElementById("world-notes").children[index];
  notesDialog.showModal();
  notesDialogClose.focus();
  const top = notesDialog.scrollTop + item.getBoundingClientRect().top -
    notesDialog.getBoundingClientRect().top - 20;
  notesDialog.scrollTo({ top, behavior: "instant" });
  item.classList.remove("is-highlighted");
  item.onanimationend = () => item.classList.remove("is-highlighted");
  requestAnimationFrame(() => {
    if (!notesDialog.open) return;
    item.classList.add("is-highlighted");
  });
}

function showAgentDetails(name, agent) {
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
  agentDialog.showModal();
  agentDialogClose.focus();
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
// references to the entries so search can hide or expand them later.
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
// visible and opens the relevant branches.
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

  const tileWidth = tilemap.tileWidth;
  const tileHeight = tilemap.tileHeight;
  const paddingTiles = 4;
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
// sector, arena, and object IDs in the technical layers and metadata.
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
  // The status bar displays one-based tile numbers, unlike ui-state.json.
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

// Wire HTML buttons and keyboard shortcuts to camera and pane actions.
function enableControls() {
  document.getElementById("zoom-in").addEventListener("click", () => {
    setZoom(mapCamera.zoom * 1.25);
  });
  document.getElementById("zoom-out").addEventListener("click", () => {
    setZoom(mapCamera.zoom / 1.25);
  });
  document.getElementById("fit-map").addEventListener("click", () => fitMap(true));
  locationsToggle.addEventListener("click", () => {
    setPaneCollapsed("left", locationsSidebar, locationsToggle, "locations");
  });
  layersToggle.addEventListener("click", () => {
    setPaneCollapsed("right", layersSidebar, layersToggle, "layers");
  });
  enablePaneResizing(locationsResizer, "left", locationsSidebar, 190, 360);
  enablePaneResizing(layersResizer, "right", layersSidebar, 220, 420);
  locationToggle.addEventListener("click", () => {
    setLocationPanelOpen(locationPanel.hidden);
  });
  locationClose.addEventListener("click", () => {
    setLocationPanelOpen(false);
  });
  locationSearch.addEventListener("input", filterLocationTree);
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
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !agentDialog.open && !notesDialog.open &&
        !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) &&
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
    const direction = side === "left" ? 1 : -1;
    handle.classList.add("is-resizing");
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

// Keep CSS layout, button labels, and accessibility state in sync.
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

// Add one checkbox for a technical map layer.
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

// Center and zoom the camera to fit the entire map inside the viewport.
function fitMap(animate = false) {
  if (!mapCamera || !tilemap) {
    return;
  }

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

// Interpolates zoom geometrically and the view center linearly so the motion
// reads as one continuous pan-and-zoom. Scroll is zoom-independent in Phaser,
// so a linear scroll change is a linear center change. Manual zoom or drag
// input cancels the transition.
function animateCameraTo(zoom, centerX, centerY, scrollOffset = 0) {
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
  const duration = 700;
  const startTime = performance.now();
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

function cancelCameraAnimation() {
  if (cameraAnimation !== null) {
    cancelAnimationFrame(cameraAnimation);
    cameraAnimation = null;
  }
}

// Bound every zoom request to avoid unusably small or large values.
function setZoom(zoom) {
  cancelCameraAnimation();
  mapCamera.setZoom(Phaser.Math.Clamp(zoom, 0.05, 8));
}

// The header communicates whether the scene loaded successfully.
function setStatus(message) {
  statusElement.textContent = message;
  statusElement.classList.remove("error");
  statusIndicator.classList.add("is-ready");
}

function showError(message) {
  statusElement.textContent = `Unable to load the map: ${message}`;
  statusElement.classList.add("error");
  statusIndicator.classList.remove("is-ready");
}
