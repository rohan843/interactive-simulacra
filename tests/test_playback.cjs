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
}

async function setup() {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  element("playback-controls").hidden = true;
  element("city-view").hidden = true;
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
      createElementNS: () => new Element()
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
  assert.equal(element("playback-controls").hidden, false);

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
  assert.equal(element("play-pause").textContent, "Play");
  assert.equal(element("play-pause").disabled, true);
  assert.equal(timers.size, 0);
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
  assert.equal(element("play-pause").textContent, "Play");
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
  assert.equal(element("playback-controls").hidden, true);

  element("city-view").dispatch("click");
  assert.equal(element("run-dag").hidden, true);
  assert.equal(element("playback-controls").hidden, false);
  assert.equal(vm.runInContext("playing", context), false);

  element("dag-view-toggle").dispatch("click");
  await runButtons[1].dispatch("click");
  assert.equal(vm.runInContext("playbackRunId", context), "1");
  assert.match(element("recording-message").textContent, /Run 1.*snapshot 0/);
});

test("failed DAG selection stays in graph view and restores prior selection state", async () => {
  const { context, element, deferred } = await setup();
  deferred.set(1, Promise.resolve({ ok: false, status: 500 }));
  await context.startRecording(0, 1);
  assert.equal(element("run-dag").hidden, false);
  assert.equal(element("playback-controls").hidden, true);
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
