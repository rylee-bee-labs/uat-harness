"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const { measure, runAxe } = require("../journey/probes.cjs");
const { scrubBuffer } = require("../redact.cjs");
const { marked } = require("./hands.cjs");

function save(file, record, append = false) {
  const data = Buffer.from(JSON.stringify(record, null, append ? 0 : 2) + "\n");
  const clean = scrubBuffer(data, process.env.UAT_TOKEN);
  JSON.parse(clean);
  fs.writeFileSync(file, clean, { flag: append ? "a" : "wx" });
}

function under([x, y]) {
  const hit = document.elementFromPoint(x, y);
  if (!hit) return null;
  const el = hit.closest("button,a,input,select,textarea,summary,[role],[onclick]") || hit;
  const tag = el.localName;
  const { width, height } = el.getBoundingClientRect();
  let role, name;
  if (window.axe) {
    axe.setup(document);
    try {
      role = axe.commons.aria.getRole(el);
      name = axe.commons.text.accessibleText(el);
    } finally { axe.teardown(); }
  }
  return {
    role: role || el.getAttribute("role") || tag,
    name: (name || el.getAttribute("aria-label") || el.innerText || "").trim().slice(0, 90),
    width, height, selector: (tag + (el.id ? "#" + CSS.escape(el.id) : "")).slice(0, 80),
  };
}

// The look probe counts readable words. Also keep examples of clipped and obscured text.
function obscured() {
  const cut = [], covered = [];
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  // Words kept for a screen reader sit in a box of a pixel or so, or off the page (as in uat_grid.cjs).
  const away = r => (r.width <= 2 && r.height <= 2) || r.right <= 0 || r.bottom + scrollY <= 0;
  const spoken = el => { for (let p = el; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.clipPath === "inset(50%)" || (s.position !== "static" && away(p.getBoundingClientRect()))) return true; } };
  for (let n; (n = nodes.nextNode());) {
    const el = n.parentElement;
    if (!n.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || spoken(el)) continue;
    range.selectNodeContents(n);
    const text = n.data.trim().slice(0, 90);
    for (const r of range.getClientRects()) {
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && !el.contains(top) && !top.contains(el)) { covered.push(text); break; }
    }
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if ((/hidden|clip/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) ||
          (/hidden|clip/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1)) {
        cut.push(text);
        break;
      }
    }
  }
  return { cut, covered };
}

async function facts(page) {
  const axe = await runAxe(page).catch(() => null);
  const m = await measure(page, { look: true });
  return { scrollHeight: await page.evaluate(() => document.documentElement.scrollHeight),
    screenHeight: m.viewport.h, sideways: m.overflowX, under24: m.look.text.under24,
    ...await page.evaluate(obscured), axe };
}

// Sample during long actions too. A transient change matters even if the last frame matches the first.
async function observe(page, previous, act) {
  const start = Date.now();
  let png = previous, last = start, firstChangeMs = null, finished = false, error;
  const input = Promise.resolve().then(act).catch(e => { error = e; }).finally(() => { finished = true; });
  // On open there's no prior screen. Don't race the sign-in redirect or count a blank tab as the first change.
  if (!previous) await input;
  do {
    await sleep(60);
    if (error) throw error;
    const next = await page.screenshot();
    if (!png?.equals(next)) {
      last = Date.now();
      firstChangeMs ??= last - start;
    }
    png = next;
  } while (!finished || (Date.now() - last < 400 && Date.now() - start < 8000));
  await input;
  if (error) throw error;
  return { png, firstChangeMs, settledMs: Date.now() - last < 400 ? null : Date.now() - start };
}

// The choices of the list a tap has just opened.
const choices = page => page.evaluate(() => {
  const el = document.activeElement;
  return el.matches("select:not([multiple])") && el.size < 2 ? [...el.options].filter(o => !o.disabled).map(o => o.label.trim()) : null;
});

function witness(session, events) {
  const { page, who } = session;
  let previous, before = null;
  let previousAddress;
  const stats = { steps: 0, backtracks: 0, unchangedTaps: 0, notes: [], assisted: false };
  async function record(verb, args, { point, act }, marks) {
    const target = point ? await page.evaluate(under, point) : null;
    const { png, firstChangeMs, settledMs } = await observe(page, previous, act);
    const address = page.url();
    if (!address.startsWith(session.origin + "/")) throw Error("Left fixture");
    const pageFacts = address === previousAddress ? undefined : await facts(page);
    if (pageFacts) session.visited.push(address.slice(session.origin.length));
    previousAddress = address;
    const tree = await page.locator("body").ariaSnapshot();
    const overlay = marks ? await marked(page) : null;
    session.points = overlay?.points || [];
    // A look, a wait or an arrow key leaves an open list open.
    const closed = ["pick","back","go"].includes(verb) || verb === "key" && /(Enter|Escape|Tab|Space| )$/.test(args[0]);
    session.list = (verb === "tap" ? target?.selector.startsWith("select") : session.list && !closed) ? await choices(page) : null;
    stats.assisted ||= !!marks;
    if (verb === "back") stats.backtracks++;
    if (verb === "tap" && firstChangeMs === null) stats.unchangedTaps++;
    if (verb === "note") stats.notes.push({ text: args[0], picture: before });
    const after = "private/step-" + (++stats.steps) + ".png";
    fs.writeFileSync(after, overlay?.png || png, { flag: "wx" });
    save("steps.jsonl", { verb, args, marks, point, target, before, after, firstChangeMs, settledMs, address,
      errors: events.errors.splice(0), failed: events.failed.splice(0), refused: events.refused.splice(0),
      facts: pageFacts, tree }, true);
    previous = png;
    before = after;
    const timing = settledMs === null ? "still moving" : "settled in " + settledMs + " ms";
    const left = who.steps - stats.steps;
    return [path.resolve(after), firstChangeMs === null ? "nothing changed" : "changed",
      timing, left === 1 ? "1 step left" : left + " steps left",
      ...session.list ? ["a list is open: " + session.list.join(" | ") + ". Use pick WORDS."] : []].join("\n");
  }
  return { stats, record };
}

module.exports = { witness, save, obscured };
