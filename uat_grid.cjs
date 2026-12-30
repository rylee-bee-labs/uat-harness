#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { createHash } = require("node:crypto");
const { chromium } = require("@playwright/test");
const { settings } = require("./lib/body/deck.cjs");
const { address } = require("./lib/body/hands.cjs");
const { fixture, guardedPage } = require("./lib/body/fixture.cjs");
const { save } = require("./lib/body/witness.cjs");
const { settle } = require("./lib/journey/look-probe.cjs");
const hash = data => createHash("sha256").update(data).digest("hex");
const events = () => ({ refused: [], failed: [], errors: [] });

function watchPaint() {
  const data = window.gridPaint = { fcpMs: null, lcpMs: null, cls: 0 };
  let start, last, shift;
  for (const type of ["paint", "largest-contentful-paint", "layout-shift"]) {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.name === "first-contentful-paint") data.fcpMs = e.startTime;
        if (type === "largest-contentful-paint") data.lcpMs = e.startTime;
        if (type === "layout-shift" && !e.hadRecentInput) {
          if (last === undefined || e.startTime - last >= 1000 || e.startTime - start >= 5000) {
            start = e.startTime;
            shift = 0;
          }
          last = e.startTime;
          data.cls = Math.max(data.cls, shift += e.value);
        }
      }
    }).observe({ type, buffered: true });
  }
}

function inspect({ layout, colour }) {
  const root = document.documentElement, body = document.body;
  const result = { ...window.gridPaint, bytes: performance.getEntries()
    .reduce((sum, e) => sum + (e.encodedBodySize || 0), 0) };
  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Words kept for a screen reader sit in a box of a pixel or so, or off the page until they get the focus.
  const away = r => (r.width <= 2 && r.height <= 2) || r.right <= 0 || r.bottom + scrollY <= 0;
  const spoken = el => { for (let p = el; p && p !== body; p = p.parentElement) { const s = getComputedStyle(p); if (s.position !== "static" && (s.clipPath === "inset(50%)" || away(p.getBoundingClientRect()))) return true; } };
  // A bar that stays put covers text until you scroll.
  const bar = el => { for (let p = el; p && p !== body; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return true; };
  function selector(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    const parent = el.parentElement;
    return ((parent?.id ? "#" + CSS.escape(parent.id) + " > " : "") + el.localName +
      (el.classList.length ? "." + CSS.escape(el.classList[0]) : "")).slice(0, 90);
  }
  if (layout) {
    const under24 = [], under44 = [], under13 = [], cut = [], covered = [];
    // Some apps scroll a box inside the page. The longest one says how much there is to read.
    const boxes = [...body.querySelectorAll("*")].filter(el => /auto|scroll/.test(getComputedStyle(el).overflowY) &&
      el.clientWidth > innerWidth / 2 && el.clientHeight > innerHeight / 2);
    result.layout = { screens: Math.max(root.scrollHeight / innerHeight, ...boxes.map(el => 1 + (el.scrollHeight - el.clientHeight) / el.clientHeight)), overflowPx: root.scrollWidth - root.clientWidth,
      under24, under44, under13, cut, covered };
    for (const el of body.querySelectorAll("button,a[href],input,textarea,select,summary,[onclick],[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio]")) {
      if (!visible(el) || el.disabled) continue;
      const { width, height } = el.getBoundingClientRect();
      const side = Math.min(width, height);
      if (side > 0 && side < 24) under24.push(selector(el));
      else if (side > 0 && side < 44) under44.push(selector(el));
    }
    const nodes = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let n; (n = nodes.nextNode());) {
      const el = n.parentElement;
      if (!n.data.trim() || !visible(el) || spoken(el)) continue;
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()];
      if (!rects.length) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 13) under13.push(selector(el));
      // Words further along a box that scrolls are neither cut nor covered: you can get to them.
      let x = true, y = true, short = false;
      const ports = [];
      for (let p = el; p && p !== root; p = p.parentElement) {
        const s = getComputedStyle(p), b = p.getBoundingClientRect();
        short ||= (x && /hidden|clip/.test(s.overflowX) && rects.some(r => r.left < b.left-1 || r.right > b.right+1)) ||
          (y && /hidden|clip/.test(s.overflowY) && rects.some(r => r.top < b.top-1 || r.bottom > b.bottom+1));
        const wide = /auto|scroll/.test(s.overflowX), tall = /auto|scroll/.test(s.overflowY);
        if (wide || tall) ports.push({ b, wide, tall });
        x &&= !wide;
        y &&= !tall;
      }
      if (short) cut.push(selector(el));
      for (const r of rects) {
        const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
        if (ports.some(({ b, wide, tall }) => wide && (cx < b.left || cx > b.right) || tall && (cy < b.top || cy > b.bottom))) continue;
        const top = document.elementFromPoint(cx, cy), sheet = top?.closest("dialog,[role=dialog],[aria-modal=true]");
        // An open dialog is meant to cover the page behind it.
        if (top && !el.contains(top) && !top.contains(el) && (!sheet || sheet.contains(el)) && (bar(el) || !bar(top))) { covered.push(selector(el)); break; }
      }
    }
  }
  if (colour) {
    result.leaks = [];
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const cache = new Map();
    function luminance(colour, backdrop = "white") {
      if (!cache.has(colour)) {
        ctx.fillStyle = backdrop;
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 1, 1);
        const [r,g,b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, v => v / 255);
        const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        cache.set(colour, .2126*linear(r) + .7152*linear(g) + .0722*linear(b));
      }
      return cache.get(colour);
    }
    const background = el => getComputedStyle(el).backgroundColor;
    const canvas = getComputedStyle(root).colorScheme.startsWith("dark") ? "black" : "white";
    const base = background(body) === "rgba(0, 0, 0, 0)" ? background(root) : background(body);
    const dark = luminance(base, canvas) < .3;
    cache.clear();
    for (const el of body.querySelectorAll("*")) {
      if (!visible(el) || spoken(el) || el.closest("picture,img,svg,canvas,video")) continue;
      const { width, height } = el.getBoundingClientRect();
      if (width * height <= 2000 || getComputedStyle(el).backgroundImage !== "none") continue;
      const colour = background(el), value = luminance(colour, dark ? "black" : "white");
      if (dark ? value > .6 : value < .15)
        result.leaks.push({ selector: selector(el), colour, width, height });
    }
  }
  return result;
}

async function visit(browser, origin, login, cell) {
  const { place, look, size, key, layout, colour } = cell;
  const row = { key, place: place.name, look: look.name, size: size.name, status: null, requests: 0, ...events() };
  const page = await guardedPage(browser, origin, size, look, row);
  try {
    await page.context().addCookies(login.cookies);
    await page.addInitScript(({ origin, storage }) => {
      if (location.origin === origin) Object.assign(localStorage, storage);
    }, { origin, storage: { ...login.storage, ...look.storage } });
    await page.addInitScript(watchPaint);
    const waiting = new Set();   // answers still out; a stream never ends, so it does not count
    page.on("request", r => {
      row.requests++;
      if (!["eventsource", "websocket", "ping", "media"].includes(r.resourceType())) waiting.add(r);
    });
    for (const done of ["requestfinished", "requestfailed"]) page.on(done, r => waiting.delete(r));
    page.on("response", r => {
      if (/^text\/event-stream\s*(;|$)/i.test(r.headers()["content-type"])) waiting.delete(r.request());
      if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) row.status = r.status();
    });
    let png;
    try {
      await page.goto(address(origin, place.path));
      const still = await settle(page, () => waiting.size);
      if (row.status >= 400) row.reason = "HTTP " + row.status;
      row.settledMs = still ? await page.evaluate(() => performance.now()) : null;
      if (!page.url().startsWith(origin + "/")) throw Error("Left fixture");
      png = await page.screenshot();
      Object.assign(row, await page.evaluate(inspect, { layout: layout && !row.reason, colour: colour && !row.reason }));
      if (colour && !row.reason) {
        await page.evaluate(require("axe-core").source);
        row.axe = await page.evaluate(async () => {
          const { violations } = await axe.run(document, { resultTypes: ["violations"] });
          return violations.map(v => ({ rule: v.id, impact: v.impact, count: v.nodes.length,
            selectors: v.nodes.slice(0, 3).map(n => n.target.join(" ")) }));
        });
      }
    } catch (e) {
      const message = e.message.split("\n")[0];
      if (!png) row.reason ??= message;
      else row.measurementError = message;
    }
    if (png) {
      row.picture = "private/" + key + ".png";
      fs.writeFileSync(row.picture, png);
      row.hash = hash(png);
    }
    row.address = page.url().startsWith(origin + "/") ? page.url().slice(origin.length) : null;
    return row;
  } finally { await page.context().close(); }
}

function report(rows, total, look, size) {
  const issues = new Map(), twins = new Map();
  const plain = s => String(s).replace(/[|\r\n]/g, " ");
  for (const r of rows) {
    function add(rule, selector = "", rank = 2) {
      const key = JSON.stringify([rule, selector]);
      if (!issues.has(key)) issues.set(key, { rule, selector, rank, hits: new Set() });
      issues.get(key).hits.add(r);
    }
    if (r.reason) { add("Could not open (" + r.reason + ")", "", 0); continue; }
    if (r.measurementError) add("Could not measure " + r.measurementError, "", 1);
    for (const error of r.errors) add("Page error " + error, "", 1);
    for (const f of r.failed) add("Request failed " + (f.status || f.error), f.path);
    for (const f of r.refused) add("Request refused", f.path);
    if (r.settledMs === null) add("Still moving");
    if (r.cls > .1) add("Layout shift over 0.1");
    if (r.layout?.overflowPx > 0) add("Sideways overflow", "html");
    for (const [key, rule] of Object.entries({ under24: "Target under 24 px", under44: "Target under 44 px",
      under13: "Text under 13 px", cut: "Cut text", covered: "Covered text" })) {
      for (const s of r.layout?.[key] || []) add(rule, s);
    }
    for (const leak of r.leaks || []) add("Look leak", leak.selector);
    for (const v of r.axe || []) for (const s of v.selectors) add(v.rule, s, ["critical", "serious"].includes(v.impact) ? 1 : 2);
    // Two places that are one place, and two looks of one place that nobody could tell apart.
    for (const [kind, value, group, name] of [["Address", r.address, r.look, r.place],
      ["Picture", r.hash, r.look, r.place], ["Look", r.hash, r.place, r.look]]) {
      if (!value) continue;
      const key = JSON.stringify([kind, value, group, r.size]);
      if (!twins.has(key)) twins.set(key, { kind, group, size: r.size, names: [] });
      twins.get(key).names.push(name);
    }
  }
  const lines = ["# Grid", "", total + " cells, " + rows.filter(r => r.reason).length +
    " could not be opened, " + (total - rows.length) + " not seen.", "",
    "Layout in " + look + " at every size. Axe and look leaks at " + size + " in every look.", "",
    "| Problem | Places | Looks | Sizes | Example | Selector |", "|---|---:|---:|---:|---|---|"];
  for (const issue of [...issues.values()].sort((a,b) => a.rank - b.rank || b.hits.size - a.hits.size)) {
    const hits = [...issue.hits], first = hits[0];
    const counts = ["place","look","size"].map(k => new Set(hits.map(r => r[k])).size);
    const example = first.picture ? "[" + plain(first.place) + "](" + first.picture + ")" : plain(first.place);
    lines.push("| " + [plain(issue.rule), ...counts, example, plain(issue.selector)].join(" | ") + " |");
  }
  const same = ["# Twins", ""];
  for (const { kind, group, size, names } of twins.values()) if (names.length > 1)
    same.push("- " + kind + " (" + group + ", " + size + ") " + names.join(", "));
  fs.writeFileSync("twins.md", same.join("\n") + "\n");
  fs.writeFileSync("summary.md", lines.join("\n") + "\n");
  console.log(lines.join("\n"));
}

async function sheets(browser, places, cells, rows, columns) {
  const page = await browser.newPage();
  const width = Math.ceil(Math.max(...cells.map(c => c.size.width)) * .8) + 16;
  await page.setViewportSize({ width: width * columns, height: 100 });
  for (const place of places) {
    const pictures = cells.filter(c => c.place === place).map(c => {
      const r = rows.get(c.key);
      return { label: [place.name, c.look.name, c.size.name, r?.reason].filter(Boolean).join(" / "),
        src: r?.picture && fs.readFileSync(r.picture).toString("base64") };
    });
    await page.setContent('<style>body{margin:0;display:grid;background:#ddd;text-align:center;font:bold 18px system-ui}div{padding:8px}img{display:block;margin:6px auto}</style>');
    await page.evaluate(async ({ columns, pictures }) => {
      document.body.style.gridTemplateColumns = "repeat(" + columns + ",1fr)";
      for (const { label, src } of pictures) {
        const box = document.body.appendChild(document.createElement("div"));
        box.textContent = label;
        if (src) box.appendChild(new Image()).src = "data:image/png;base64," + src;
      }
      await Promise.all([...document.images].map(async img => { await img.decode(); img.width = img.naturalWidth * .8; }));
    }, { columns, pictures });
    await page.screenshot({ fullPage: true, path: "sheets/" + encodeURIComponent(place.name) + ".png" });
  }
  await page.close();
}

async function main() {
  process.umask(0o077);
  const options = Object.fromEntries(["run","places","looks","sizes","state","jobs"].map(k => [k, { type: "string" }]));
  const { values, positionals } = parseArgs({ options, allowPositionals: true });
  const jobs = Number(values.jobs ?? 4);
  if (positionals.length !== 1 || !values.run || !Number.isInteger(jobs) || jobs < 1)
    throw Error("Use node uat_grid.cjs APP --run DIR with a positive number of jobs");
  const root = path.resolve(positionals[0]), config = settings(root), state = values.state ?? config.states[0];
  const pattern = new RegExp(values.places || "");
  const places = JSON.parse(fs.readFileSync(path.join(root, config.places), "utf8"))
    .filter(p => pattern.test(p.name) || pattern.test(p.path));
  function select(items, names) {
    if (!names) return items;
    return names.split(",").map(name => {
      const item = items.find(i => i.name === name);
      if (!item) throw Error("Unknown choice " + name);
      return item;
    });
  }
  const looks = select(config.looks?.length ? config.looks : [{ name: "default" }], values.looks);
  const sizes = select(config.sizes, values.sizes);
  for (const list of [looks, sizes, places]) if (!list.length || new Set(list.map(i => i.name)).size !== list.length)
    throw Error("Choose at least one place, look and size, with no repeated names");
  const cells = [];
  for (const place of places) for (const size of sizes) for (const look of looks) {
    const key = hash(JSON.stringify([config.fixture_id, state, place.path, place.name, size, look])).slice(0, 24);
    cells.push({ key, place, size, look, layout: look === looks[0], colour: size === sizes[0] });
  }
  fs.mkdirSync(values.run, { recursive: true });
  process.chdir(values.run);
  for (const dir of ["private","sheets"]) fs.mkdirSync(dir, { recursive: true });
  const file = "grid.jsonl";
  function read() {
    const rows = new Map();
    if (!fs.existsSync(file)) return rows;
    const data = fs.readFileSync(file);
    let end = data.lastIndexOf(10) + 1;
    // save appends one newline per completed cell. Only an unfinished tail can be discarded.
    if (end < data.length) {
      try { JSON.parse(data.subarray(end)); end = data.length; }
      catch { fs.truncateSync(file, end); }
      if (end === data.length) fs.appendFileSync(file, "\n");
    }
    for (const line of data.subarray(0, end).toString().split("\n").filter(Boolean)) {
      const r = JSON.parse(line);
      rows.set(r.key, r);
    }
    return rows;
  }
  const previous = read();
  const missing = [...previous.values()].filter(r => r.picture && !fs.existsSync(r.picture));
  if (missing.length) {
    for (const r of missing) previous.delete(r.key);
    fs.writeFileSync(file + ".tmp", [...previous.values()].map(r => JSON.stringify(r) + "\n").join(""));
    fs.renameSync(file + ".tmp", file);
  }
  const todo = cells.filter(c => !previous.has(c.key));
  let browser, app, closing, done = cells.length - todo.length;
  function finish() {
    return closing ??= (async () => {
      clearInterval(progress);
      try { await Promise.all([browser?.close(), app?.stop()]); }
      finally {
        const rows = read();
        report(cells.map(c => rows.get(c.key)).filter(Boolean), cells.length, looks[0].name, sizes[0].name);
      }
    })();
  }
  function interrupt() {
    // Closing Chromium can leave a page creation pending. Do not wait for workers on a signal.
    if (!closing) finish().finally(() => process.exit(1));
  }
  for (const signal of ["SIGINT","SIGTERM","SIGHUP"]) process.on(signal, interrupt);
  const progress = setInterval(() => console.log(done + " done, " + (cells.length - done) + " left"), 15000);
  try {
    if (todo.length) {
      app = await fixture(root, config, state, interrupt);
      await app.ready();
      browser = await chromium.launch();
      const first = await guardedPage(browser, app.origin, sizes[0], null, events());
      const entry = await first.goto(address(app.origin, config.enter ?? "/"));
      if (config.enter && !entry?.ok()) throw Error("Could not sign in");
      const login = { cookies: await first.context().cookies(), storage: await first.evaluate(() => ({ ...localStorage })) };
      await first.context().close();
      async function worker() {
        while (!closing && todo.length) {
          const row = await visit(browser, app.origin, login, todo.shift());
          if (closing) return;
          save(file, row, true);
          done++;
        }
      }
      await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker));
    }
    if (closing) throw Error("Grid interrupted");
    if (browser || places.some(p => !fs.existsSync("sheets/" + encodeURIComponent(p.name) + ".png")))
      await sheets(browser ??= await chromium.launch(), places, cells, read(), looks.length);
  } finally {
    await finish();
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
