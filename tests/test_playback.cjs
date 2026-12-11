const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

class Element {
  constructor() {
    this.listeners = {};
    this.attributes = {};
    this.children = [];
    this.value = "";
    this.disabled = false;
    this.hidden = false;
    this.textContent = "";
    this.style = {};
    const classes = new Set();
    this.classList = {
      add: (value) => classes.add(value),
      remove: (value) => classes.delete(value),
      contains: (value) => classes.has(value)
    };
  }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  dispatch(name, ...args) { return this.listeners[name](...args); }
  replaceChildren(...children) {
    this.children = children;
    this.value = children.length ? children[0].value : "";
  }
  append(...children) { this.children.push(...children); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  contains(target) { return target === this || this.children.includes(target); }
}

async function setup() {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const documentElement = element("document");
  element(".workbench").classList.add("is-dag-selection");
  element("game-container").classList.add("is-dag-view");
  element("playback-seek").disabled = true;
  element("playback-speed").value = "1";
  const snapshots = [0, 1, 2].map((snapshot_sequence) =>
    ({ snapshot_sequence, sys_time: `time-${snapshot_sequence}` }));
  const deferred = new Map();
  const timers = new Map();
  let nextTimer = 0;
  const context = vm.createContext({
    document: {
      getElementById: element,
      querySelector: element,
      createElementNS: () => new Element(),
      addEventListener: documentElement.addEventListener.bind(documentElement)
    },
    Phaser: { AUTO: 0, Scale: { RESIZE: 0, CENTER_BOTH: 0 }, Game: class {} },
    AbortController,
    fetch: async (url) => {
      if (url === "/api/runs") {
        return { ok: true, json: async () => [{
          run_id: 0, run_name: "original", parent_snapshot: null
        }, {
          run_id: 1,
          run_name: "branch",
          parent_snapshot: { run_id: 0, snapshot_sequence: 1 }
        }] };
      }
      if (url.endsWith("/snapshots")) return { ok: true, json: async () => snapshots };
      const sequence = Number(url.match(/snapshots\/(\d+)\/state$/)[1]);
      if (deferred.has(sequence)) return deferred.get(sequence);
      return { ok: true, json: async () => ({ sequence }) };
    },
    setTimeout: (callback, delay) => {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    rendered: []
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "map-ui", "viewer.js"), "utf8");
  vm.runInContext(source, context);
  vm.runInContext("sceneReady = true; renderSnapshot = state => rendered.push(state.sequence)", context);
  await new Promise(setImmediate);
  return { context, element, timers, deferred };
}

test("selection, seek, speed, playback and end of run", async () => {
  const { context, element, timers } = await setup();
  await context.startRecording(0, 1);
  assert.deepEqual([...context.rendered], [1]);
  assert.equal(element("playback-seek").disabled, false);
  assert.equal(element("playback-run-label").textContent, "Run 0 · original");

  element("playback-seek").value = "0";
  element("playback-seek").dispatch("input");
  await new Promise(setImmediate);
  assert.deepEqual([...context.rendered], [1, 0]);
  assert.equal(element("playback-seek").value, "0");

  element("playback-speed").value = "4";
  element("play-pause").dispatch("click");
  let [id, timer] = [...timers.entries()][0];
  assert.equal(timer.delay, 250);
  timers.delete(id);
  await timer.callback();
  assert.deepEqual([...context.rendered], [1, 0, 1]);
  [id, timer] = [...timers.entries()][0];
  timers.delete(id);
  await timer.callback();
  assert.deepEqual([...context.rendered], [1, 0, 1, 2]);
  assert.equal(element("play-pause").getAttribute("aria-label"), "Play playback");
  assert.equal(element("play-pause").disabled, false);
  assert.equal(timers.size, 0);

  await element("play-pause").dispatch("click");
  assert.deepEqual([...context.rendered], [1, 0, 1, 2, 0]);
  assert.equal(element("play-pause").getAttribute("aria-label"), "Pause playback");
  assert.equal(vm.runInContext("playing", context), true);
  assert.equal(timers.size, 1);
});

test("latest seek wins when requests finish out of order", async () => {
  const { context, element, deferred } = await setup();
  await context.startRecording(0, 0);
  let resolveFirst;
  deferred.set(1, new Promise((resolve) => { resolveFirst = resolve; }));
  element("playback-seek").value = "1";
  element("playback-seek").dispatch("input");
  element("playback-seek").value = "2";
  element("playback-seek").dispatch("input");
  await new Promise(setImmediate);
  resolveFirst({ ok: true, json: async () => ({ sequence: 1 }) });
  await new Promise(setImmediate);
  assert.deepEqual([...context.rendered], [0, 2]);
  assert.equal(element("playback-seek").value, "2");
});

test("pause cancels an in-flight playback frame", async () => {
  const { context, element, timers, deferred } = await setup();
  await context.startRecording(0, 0);
  let resolveFrame;
  deferred.set(1, new Promise((resolve) => { resolveFrame = resolve; }));
  element("play-pause").dispatch("click");
  const [id, timer] = [...timers.entries()][0];
  assert.equal(timer.delay, 1000);
  timers.delete(id);
  const pending = timer.callback();
  element("play-pause").dispatch("click");
  resolveFrame({ ok: true, json: async () => ({ sequence: 1 }) });
  await pending;
  assert.deepEqual([...context.rendered], [0]);
  assert.equal(element("play-pause").getAttribute("aria-label"), "Play playback");
  assert.equal(timers.size, 0);
});

test("failed seek reports the error and restores the current position", async () => {
  const { context, element, deferred } = await setup();
  await context.startRecording(0, 0);
  deferred.set(1, Promise.resolve({ ok: false, status: 500 }));
  element("playback-seek").value = "1";
  element("playback-seek").dispatch("input");
  await new Promise(setImmediate);
  assert.match(element("recording-message").textContent, /Could not load snapshot.*500/);
  assert.equal(element("playback-seek").value, "0");
  assert.equal(element("play-pause").disabled, false);
});

test("DAG nodes select snapshots and switching back pauses playback", async () => {
  const { context, element, timers } = await setup();
  const graphNodes = element("run-dag-svg").children.filter((child) =>
    child.getAttribute("class") === "run-dag-snapshot");
  const runButtons = element("run-dag-svg").children.filter((child) =>
    child.getAttribute("class")?.startsWith("run-dag-run"));
  const branchEdges = element("run-dag-svg").children.filter((child) =>
    child.getAttribute("class") === "run-dag-edge");
  assert.equal(graphNodes.length, 6);
  assert.equal(runButtons.length, 2);
  assert.equal(branchEdges.length, 1);
  await graphNodes[1].dispatch("click");
  assert.deepEqual([...context.rendered], [1]);
  assert.equal(element("run-dag").hidden, true);

  element("play-pause").dispatch("click");
  assert.equal(vm.runInContext("playing", context), true);
  assert.equal(timers.size, 1);
  element("dag-view-toggle").dispatch("click");
  assert.equal(vm.runInContext("playing", context), false);
  assert.equal(timers.size, 0);
  assert.equal(element("run-dag").hidden, false);
  assert.equal(element("playback-seek").disabled, true);
  assert.equal(element(".workbench").classList.contains("is-dag-selection"), true);
  assert.equal(element("play-pause").getAttribute("aria-label"), "Play playback");
  assert.equal(element("play-pause").disabled, true);
  assert.equal(element("dag-view-toggle").getAttribute("aria-label"), "Return to city view");

  element("dag-view-toggle").dispatch("click");
  assert.equal(element("run-dag").hidden, true);
  assert.equal(element("playback-seek").disabled, false);
  assert.equal(element("play-pause").disabled, false);
  assert.equal(element(".workbench").classList.contains("is-dag-selection"), false);
  assert.equal(element("dag-view-toggle").getAttribute("aria-label"), "Open run and snapshot selector");
  assert.equal(vm.runInContext("playing", context), false);

  element("dag-view-toggle").dispatch("click");
  await runButtons[1].dispatch("click");
  assert.equal(vm.runInContext("playbackRunId", context), "1");
  assert.match(element("recording-message").textContent, /Run 1.*snapshot 0/);
});

test("DAG keeps snapshots spaced across long, short, and empty runs", async () => {
  const { context, element } = await setup();
  vm.runInContext(`
    recordingRuns = [
      { run_id: 0, run_name: "long", parent_snapshot: null },
      { run_id: 1, run_name: "branch", parent_snapshot: { run_id: 0, snapshot_sequence: 2 } },
      { run_id: 2, run_name: "empty", parent_snapshot: null }
    ];
    const makeSnapshots = count => Array.from({ length: count }, (_, snapshot_sequence) =>
      ({ snapshot_sequence, sys_time: "2025-01-01T10:00:00" }));
    snapshotsByRun = new Map([
      ["0", makeSnapshots(97)], ["1", makeSnapshots(2)], ["2", []]
    ]);
    renderRunDag();
  `, context);

  const svg = element("run-dag-svg");
  const nodes = svg.children.filter((child) => child.getAttribute("class") === "run-dag-snapshot");
  const circle = (index) => nodes[index].children[0];
  assert.equal(Number(circle(1).getAttribute("cx")) - Number(circle(0).getAttribute("cx")), 64);
  assert.equal(Number(circle(98).getAttribute("cx")) - Number(circle(97).getAttribute("cx")), 64);
  assert.equal(Number(circle(97).getAttribute("cy")) - Number(circle(0).getAttribute("cy")), 84);
  assert.ok(Number(svg.getAttribute("width")) > Number(circle(96).getAttribute("cx")) + 18);
  assert.equal(svg.getAttribute("viewBox"), `0 0 ${svg.getAttribute("width")} ${svg.getAttribute("height")}`);
  const edge = svg.children.find((child) => child.getAttribute("class") === "run-dag-edge");
  assert.match(edge.getAttribute("d"), /^M 348 52 C 348 94, 220 94, 220 136$/);

  vm.runInContext(`
    dagZoom = 2;
    snapshotsByRun = new Map([["0", []], ["1", makeSnapshots(1)], ["2", []]]);
    renderRunDag();
  `, context);
  assert.equal(svg.getAttribute("width"), "1220");
  assert.equal(svg.style.width, "2440px");
  assert.equal(svg.children.filter((child) => child.getAttribute("class") === "run-dag-snapshot").length, 1);
});

test("DAG canvas drag pans both axes and suppresses accidental node clicks", async () => {
  const { element } = await setup();
  const scroll = element("run-dag-scroll");
  scroll.scrollLeft = 120;
  scroll.scrollTop = 30;
  let movePrevented = false;
  scroll.dispatch("pointerdown", {
    button: 0, pointerId: 7, clientX: 100, clientY: 100
  });
  element("document").dispatch("pointermove", {
    pointerId: 7, clientX: 65, clientY: 80,
    preventDefault() { movePrevented = true; }
  });
  assert.equal(scroll.scrollLeft, 155);
  assert.equal(scroll.scrollTop, 50);
  assert.equal(movePrevented, true);
  assert.equal(scroll.classList.contains("is-dragging"), true);

  element("document").dispatch("pointerup", {
    pointerId: 7, target: scroll
  });
  assert.equal(scroll.classList.contains("is-dragging"), false);
  let clickPrevented = false;
  let clickStopped = false;
  scroll.dispatch("click", {
    preventDefault() { clickPrevented = true; },
    stopPropagation() { clickStopped = true; }
  });
  assert.equal(clickPrevented, true);
  assert.equal(clickStopped, true);
});

test("DAG wheel zooms around the pointer and prevents page scrolling", async () => {
  const { element } = await setup();
  const scroll = element("run-dag-scroll");
  const svg = element("run-dag-svg");
  scroll.scrollLeft = 40;
  scroll.scrollTop = 10;
  scroll.getBoundingClientRect = () => ({ left: 10, top: 20 });
  svg.getBoundingClientRect = () => ({ width: 1000 });
  let defaultPrevented = false;

  scroll.dispatch("wheel", {
    deltaY: -1,
    clientX: 110,
    clientY: 70,
    preventDefault() { defaultPrevented = true; }
  });

  assert.equal(defaultPrevented, true);
  assert.ok(Math.abs(parseFloat(svg.style.width) - 1100) < 1e-8);
  assert.equal(scroll.scrollLeft, 54);
  assert.equal(scroll.scrollTop, 16);
});

test("following tracks new positions and stops when the user zooms or the agent disappears", async () => {
  const { context, element } = await setup();
  const followButton = new Element();
  followButton.setAttribute("data-agent", "alice");
  followButton.setAttribute("data-display-name", "Alice");
  element("agent-list").querySelectorAll = () => [followButton];
  element("game-container").getBoundingClientRect = () => ({ right: 800 });
  element(".layers-sidebar").getBoundingClientRect = () => ({ width: 0 });
  context.cameraCalls = [];
  context.Phaser.Math = { Clamp: (value, min, max) => Math.min(max, Math.max(min, value)) };
  vm.runInContext(`
    mapCamera = { width: 800, zoom: 1, setZoom(value) { this.zoom = value; } };
    tilemap = { tileWidth: 32, tileHeight: 32 };
    navigateToAgent = () => stopFollowing();
    animateCameraTo = (...args) => cameraCalls.push(args);
  `, context);

  context.toggleAgentFollow("alice", { x: 1, y: 2 });
  assert.equal(followButton.getAttribute("aria-pressed"), "true");
  assert.equal(followButton.getAttribute("aria-label"), "Stop following Alice");
  context.updateFollowedAgent({ alice: { tile: { x: 3, y: 4 }, emoji: "", action_desc: "" } });
  assert.deepEqual([...context.cameraCalls[0]], [1, 112, 144, 0, 350]);
  context.setZoom(1.1);
  assert.equal(vm.runInContext("followedAgent", context), null);
  assert.equal(followButton.getAttribute("aria-pressed"), "false");
  context.updateFollowedAgent({ alice: { tile: { x: 4, y: 4 }, emoji: "", action_desc: "" } });
  assert.equal(context.cameraCalls.length, 1);

  context.toggleAgentFollow("alice", { x: 3, y: 4 });
  context.updateFollowedAgent({});
  assert.equal(vm.runInContext("followedAgent", context), null);
  context.toggleAgentFollow("alice", { x: 3, y: 4 });
  context.toggleAgentFollow("alice", { x: 3, y: 4 });
  assert.equal(vm.runInContext("followedAgent", context), null);

  await context.startRecording(0, 0);
  context.toggleAgentFollow("alice", { x: 3, y: 4 });
  await context.startRecording(1, 0);
  assert.equal(vm.runInContext("followedAgent", context), null);
});

test("failed DAG selection stays in graph view and restores prior selection state", async () => {
  const { context, element, deferred } = await setup();
  deferred.set(1, Promise.resolve({ ok: false, status: 500 }));
  await context.startRecording(0, 1);
  assert.equal(element("run-dag").hidden, false);
  assert.equal(element("playback-seek").disabled, true);
  assert.equal(vm.runInContext("playbackRunId", context), null);
  assert.match(element("recording-message").textContent, /Could not load snapshot.*500/);
});

test("simulation wall-clock parsing is independent of host timezone", async () => {
  const { context } = await setup();
  const date = vm.runInContext('parseSimulationTime("2026-03-08T02:30:00.123456")', context);
  assert.equal(date.getUTCHours(), 2);
  assert.equal(date.getUTCMinutes(), 30);
  assert.equal(vm.runInContext('parseSimulationTime("2026-03-08T02:30:00Z")', context), null);
});
