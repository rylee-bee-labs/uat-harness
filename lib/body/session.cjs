"use strict";
const net = require("node:net");
const { once } = require("node:events");
const { chromium } = require("@playwright/test");
const { walks, character, introduction, settings } = require("./deck.cjs");
const { fixture, guardedPage } = require("./fixture.cjs");
const { action, address, Refused } = require("./hands.cjs");
const { witness, save } = require("./witness.cjs");

process.umask(0o077);
const thanks = "Thank you. The walk is finished.";
const failure = "NOT RUN. Check the walk, fixture identity and browser.";
let server, browser, app, timer, closing, busy;

function close() {
  return closing ??= (async () => {
    clearTimeout(timer);
    server?.close();
    await Promise.all([browser?.close().catch(() => {}), app?.stop()]);
  })();
}

function abort() {
  if (!closing) close().finally(() => process.exit(1));
}
for (const event of ["SIGINT", "SIGTERM", "SIGHUP", "uncaughtException", "unhandledRejection"]) process.on(event, abort);

// Where the walk went and ended, for goals whose proof is a place or a setting kept on the device.
const ending = ({ page, visited }) => page.evaluate(visited => ({ address: location.pathname + location.search + location.hash,
  title: document.title, storage: { ...localStorage }, visited }), visited).catch(() => null);

async function open(root, options) {
  const config = settings(root);
  const goal = options.walk === undefined ? { text: "Explore freely.", persona: "phone-first-timer" }
    : walks(root, config).find(g => g.id === options.walk);
  const who = character(goal.persona);
  // A program that thinks slowly needs more minutes than the person it plays.
  who.minutes = Number(options.minutes ?? who.minutes);
  const state = options.state ?? goal.state ?? config.states[0];
  const size = config.sizes.find(s => s.name === (options.size ?? who.size));
  const look = config.looks?.find(l => l.name === options.look);
  if (!size || (options.look && !look) || !(who.minutes > 0)) throw Error("Unknown size, look or minutes");
  app = await fixture(root, config, state, abort);
  await app.ready();
  const { origin } = app;
  const enter = address(origin, config.enter ?? "/");
  const start = address(origin, options.start ?? goal.start ?? "/");
  browser = await chromium.launch();
  browser.on("disconnected", abort);
  const events = { errors: [], failed: [], refused: [] };
  const page = await guardedPage(browser, origin, size, look, events);
  const session = { page, size, who, goal, origin, visited: [] };
  const { record, stats } = witness(session, events);
  const coverage = { engine: "chromium", version: browser.version(), size: size.name, width: size.width,
    height: size.height, simulatedTouch: !!size.touch, look: look?.name ?? "default", state,
    fixture_id: config.fixture_id, physicalDevice: "unknown", assistiveTechnology: "unknown" };
  const first = await record("open", [], { act: async () => {
    await page.goto(enter);
    if (page.url() !== start) await page.goto(start);
    // The way in is ours. A walker who goes back past the start leaves the app.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.resetNavigationHistory");
    await cdp.detach();
  } });
  const began = Date.now();
  const deadline = began + who.minutes * 60000;

  async function finish(end, answer = "") {
    const timeMs = Date.now() - began;
    const result = end === "done" || end === "giveup" ? await app.verify(goal, answer, await ending(session))
      : { verdict: end, verified_by: "limit", reason: end };
    save("result.json", { ...result, end, answer, timeMs, ...stats, coverage: { ...coverage, assisted: stats.assisted },
      walk: goal.id, persona: goal.persona, minutes: who.minutes, triesName: options["tries-name"] });
    await close();
    return thanks;
  }

  function arm() {
    const left = deadline - Date.now();
    timer = setTimeout(() => finish(left <= 900000 ? "minutes exhausted" : "idle timeout"), Math.min(left, 900000));
  }

  async function step({ verb, args, marks }) {
    if (busy || closing) throw new Refused("Wait for the previous step.");
    busy = true;
    clearTimeout(timer);
    try {
      if (Date.now() >= deadline) return await finish("minutes exhausted");
      if (marks && verb !== "see") throw new Refused("Use see --marks.");
      const input = action(session, verb, args);
      const view = await record(verb, args, input, marks);
      if (verb === "done" || verb === "giveup") return await finish(verb, args[0]);
      if (stats.steps >= who.steps) await finish("steps exhausted");
      else if (Date.now() >= deadline) await finish("minutes exhausted");
      return view;
    } finally {
      busy = false;
      if (!closing) arm();
    }
  }

  server = net.createServer({ allowHalfOpen: true }, socket => {
    let data = "";
    socket.setTimeout(90000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    socket.setEncoding("utf8").on("data", chunk => { data += chunk; });
    socket.on("end", async () => {
      try {
        const message = await step(JSON.parse(data));
        socket.end(JSON.stringify({ message }));
      } catch (e) {
        if (!(e instanceof Refused)) await close();
        socket.end(JSON.stringify({ error: e instanceof Refused ? e.message : failure }));
      }
    });
  });
  server.listen("body.sock");
  await once(server, "listening");
  arm();
  return introduction(goal) + "\n" + first;
}

process.once("message", async ({ app: root, options }) => {
  try { process.send({ message: await open(root, options) }); }
  catch {
    await close();
    process.send({ error: failure });
  }
});
