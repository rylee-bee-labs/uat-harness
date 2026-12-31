"use strict";

const fs = require("fs");
const path = require("path");
const { parseArgs } = require("util");
const { createHash } = require("crypto");
const { stageDirFor } = require("../artifacts.cjs");
const { isStoppedWrite } = require("../policy.cjs");
const { buildSeen } = require("../opening-night/build.cjs");
const { journeyBrowser, NotRun } = require("./browser.cjs");
const { startFixtureServer, verifyIdentity } = require("./fixture-server.cjs");
const { finalizeJourney } = require("./finalize.cjs");
const { measure, focusDescriptor, runAxe } = require("./probes.cjs");
const { layout, watchRequests, settle, keyboard } = require("./look-probe.cjs");
const { canPress } = require("./newcomer.cjs");
const { compareRuns, renderLook } = require("./look-report.cjs");

const read = file => fs.readFileSync(file, "utf8");
const hash = text => createHash("sha256").update(text).digest("hex");
// JSON object key order is not a change to the made-up data.
function sortedObject(key, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]));
}
const refuse = why => { throw new NotRun("NOT MEASURED. " + why); };

function inputs(argv) {
  const options = Object.fromEntries(["out","path","main","state","data","promise","against"].map(k => [k, { type: "string" }]));
  const { positionals, values } = parseArgs({ args: argv, options, allowPositionals: true });
  const [folder] = positionals;
  if (/^https?:/i.test(folder)) throw new NotRun("Use a built folder instead of a web address.");
  if (positionals.length !== 1 || !fs.statSync(path.join(folder, "index.html"), { throwIfNoEntry: false })?.isFile()) refuse("Choose a folder with an index.html file.");
  const routes = values.data ? JSON.parse(read(values.data)) : {};
  if (!routes || typeof routes !== "object" || Array.isArray(routes) || Object.keys(routes).some(k => !k.startsWith("/api/"))) refuse("Data needs an object of API paths and responses.");
  const file = values.promise ? read(values.promise) : null;
  const steps = file === null ? [] : JSON.parse(file);
  const valid = step => step && Object.keys(step).length === 1 && (step.back === true ||
    [step.open, step.press, step.see].some(v => typeof v === "string" && v.trim()));
  if (!Array.isArray(steps) || steps.length > 20 || (file && !steps.length) || !steps.every(valid)) refuse("Give between 1 and 20 see, open, press or back steps.");
  const out = path.resolve(values.out || "runs/look-" + new Date().toISOString().replace(/[:.]/g, "-"));
  let old, previous;
  if (values.against) {
    const dir = fs.realpathSync(values.against);
    // Resolve existing parent links too. Promotion replaces the private directory.
    let parent = out;
    while (!fs.existsSync(parent)) parent = path.dirname(parent);
    const dest = path.join(fs.realpathSync(parent), path.relative(parent, out));
    if (dest === dir || dest.startsWith(dir + path.sep) || dir.startsWith(dest + path.sep)) refuse("Keep the old and new folders separate.");
    old = JSON.parse(read(path.join(dir, "summary.json")));
    previous = JSON.parse(read(path.join(dir, "private/evidence.json")));
    if (old.kind !== "look") refuse("Choose an earlier look run.");
  }
  return { ...values, folder: path.resolve(folder), routes, steps, promiseHash: file && hash(file), out, old, previous };
}

async function walk(page, steps, blocked, pending) {
  if (!steps.length) return { status: "NOT RUN" };
  const result = { status: "KEPT", opened: 0, scrolled: 0, stopped: 0 };
  let opened = 0;
  const signature = () => page.evaluate(() => [location.href, document.body.innerText,
    ...Array.from(document.querySelectorAll("[aria-expanded],details"), el => el.getAttribute("aria-expanded") ?? el.open)].join("\0"));
  async function perform(kind, value) {
    if (kind === "see") {
      result.opened = opened;
      const text = await page.evaluate(layout, "see");
      const includes = lines => lines.join(" ").includes(value.trim().replace(/\s+/g, " "));
      if (includes(text.first)) return true;
      if (!includes(text.page)) return false;
      result.scrolled++;
      return true;
    }
    if (kind === "back") {
      const before = await signature();
      await page.keyboard.press("Escape");
      if (!await settle(page, pending)) return "unsettled";
      if (await signature() !== before) return true;
      await page.goBack({ waitUntil: "domcontentloaded" });
      if (!await settle(page, pending)) return "unsettled";
      return await signature() !== before;
    }
    // A plain button may do anything, so only a step that says press may use it. The guard still stops every write.
    let plain = false;
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const d = await focusDescriptor(page);
      const opens = canPress(d).ok;
      if (!opens && d?.tag !== "button" && d?.role !== "button") continue;
      const name = await page.evaluate(fallback => {
        const ids = document.activeElement.getAttribute("aria-labelledby");
        return ids?.split(/\s+/).map(id => document.getElementById(id)?.textContent).join(" ").trim() || fallback;
      }, d.name);
      if (!name.toLowerCase().includes(value.trim().toLowerCase())) continue;
      if (!opens && kind === "open") { plain = true; continue; }
      const before = blocked.length;
      await page.locator(":focus").press("Enter");
      if (!await settle(page, pending)) return "unsettled";
      result.stopped += blocked.slice(before).filter(isStoppedWrite).length;
      opened++;
      return true;
    }
    return plain ? "plain" : false;
  }
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve("timeout"), 60000); });
  try {
    for (const [i, step] of steps.entries()) {
      const [kind] = Object.keys(step);
      const done = await Promise.race([perform(kind, step[kind]).catch(() => false), timeout]);
      if (done !== true) {
        if (!done) return { ...result, status: "BROKEN", step: i + 1, kind };
        const reason = done === "plain" ? "The walk met a plain button. Use a press step for it."
          : done === "timeout" ? "The walk ran out of time." : "The page did not settle after this step.";
        return { ...result, status: "NOT MEASURED", step: i + 1, kind, reason };
      }
    }
    return result;
  } finally { clearTimeout(timer); }
}

async function observe(page, stage, size, args, view, url) {
  // The local fixture sends its fixed 404 immediately for an absent API route.
  // Chromium may skip requestfinished when the script ignores that body.
  // Keep the missing-route finding below, without mistaking it for a slow response.
  const pending = watchRequests(page, r => r.status() === 404 && new URL(r.url()).pathname.startsWith("/api/"));
  const load = async () => {
    const response = await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => null);
    if (!response?.ok()) refuse("The page did not load.");
    const settled = await settle(page, pending);
    if (settled === null) refuse("The page kept moving to another address.");
    if (!settled) refuse("The page did not settle in 8 seconds.");
    return settled;
  };
  const { requests, blocked, consoleErrors, pageErrors } = args;
  const from = [requests, blocked, consoleErrors, pageErrors].map(list => list.length);
  const visited = new Set();
  page.on("request", r => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) visited.add(new URL(r.url()).pathname); });
  const settled = await load();
  // What the page wanted and this copy could not give. The copy answers a missing file with the front page.
  const absent = r => r.kind === "api" ? !r.mocked && !r.refused : r.spa && !visited.has(r.path) && r.path !== "/favicon.ico";
  const missing = [...new Set([...requests.slice(from[0]).filter(absent), ...blocked.slice(from[1]).filter(b => b.method === "GET")].map(r => r.path))];
  const broke = [...consoleErrors.slice(from[2]).filter(message => !message.startsWith("Failed to load resource")), ...pageErrors.slice(from[3])];
  await args.guardSelfTest(page);
  const axe = await runAxe(page).catch(() => null);
  const m = await measure(page, { look: true });
  const { facts, text } = m.look;
  if (!facts.words.page && !facts.controls.count && !facts.pictures.count) refuse("The page has no visible words, controls or pictures.");
  for (const [name, fullPage] of [["first", false], ["whole", true]]) {
    await page.screenshot({ path: path.join(stage, "private", size + "-" + name + ".png"), fullPage });
  }
  facts.view = view;
  facts.loading = { missing: missing.length, errors: broke.length };
  Object.assign(text, { missing, errors: broke });
  facts.settled = settled;
  facts.moved = page.url().split("#")[0] !== url.split("#")[0];
  facts.sideways = m.overflowX;
  facts.motion = m.runningInfiniteAnimations?.length ?? "unknown";
  if (facts.motion === "unknown") facts.reasons.motion = "Could not inspect animations.";
  facts.floor = axe ? Object.fromEntries(axe.map(v => [v.id, v.count])) : "unknown";
  if (!axe) facts.reasons.floor = "Axe could not finish.";
  try { facts.keys = await keyboard(page, args.main, focusDescriptor); }
  catch {
    facts.keys = { main: args.main ? "unknown" : null, stops: "unknown", covered: "unknown" };
    facts.reasons.keys = "Could not follow keyboard focus.";
  }
  if (args.steps.length) await load();
  facts.promise = await walk(page, args.steps, args.blocked, pending);
  if (facts.promise.status === "NOT MEASURED") facts.reasons.promise = facts.promise.reason;
  return { facts, text };
}

async function look(argv, chromium) {
  let args;
  try { args = inputs(argv); }
  catch (err) {
    if (err instanceof NotRun) throw err;
    refuse("Check the options and input files.");
  }
  const { folder, routes, out, old, previous } = args;
  let stage;
  const summary = { kind: "look", build: buildSeen(folder), state: args.state || "", promise_sha256: args.promiseHash,
    data_sha256: hash(JSON.stringify(routes, sortedObject)), sizes: {} };
  const evidence = { sizes: {}, blocked: [] };
  const fixtureId = "look";
  const server = await startFixtureServer({ distDir: folder, routes, fixtureId });
  let browser;
  try {
    const body = await (await fetch(server.origin + "/.well-known/uat-fixture")).text();
    if (!verifyIdentity(body, { fixtureId, nonce: server.nonce }).ok) refuse("The local copy could not prove its identity.");
    if (!URL.canParse(args.path || "/", server.origin)) refuse("Choose a page inside the folder.");
    const url = new URL(args.path || "/", server.origin);
    if (url.protocol !== "http:" || url.origin !== server.origin || url.username || url.password) refuse("Choose a page inside the folder.");
    browser = await chromium.launch();
    summary.engine = browser.version();
    const seen = { blocked: evidence.blocked, consoleErrors: [], pageErrors: [] };
    const { newContext, guardSelfTest } = journeyBrowser(browser, server.origin, "reduce", seen);
    fs.mkdirSync(out, { recursive: true });
    stage = stageDirFor(out);
    fs.rmSync(stage, { recursive: true, force: true }); // what a killed run left
    fs.mkdirSync(stage);
    fs.mkdirSync(path.join(stage, "private"));
    for (const [size, view] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } })) {
      const { ctx, page } = await newContext(view, size === "phone");
      const { facts, text } = await observe(page, stage, size, { ...args, ...seen, guardSelfTest, requests: server.requests }, view, url.href);
      summary.sizes[size] = facts;
      evidence.sizes[size] = text;
      await ctx.close();
    }
    evidence.reachedServer = server.mutations();
    const write = (name, content) => fs.writeFileSync(path.join(stage, name), content);
    if (old) write("private/words-that-left.md", compareRuns(old, summary, previous, evidence));
    write("private/evidence.json", JSON.stringify(evidence, null, 2) + "\n");
    write("summary.json", JSON.stringify(summary, null, 2) + "\n");
    write("report.md", renderLook(summary, old));
    finalizeJourney(out, "", { stageDir: stage });
    console.log("Report: " + path.relative(process.cwd(), path.join(out, "report.md")));
  } finally {
    await browser?.close();
    await server.stop();
    if (stage) fs.rmSync(stage, { recursive: true, force: true });
  }
}

module.exports = { look };
