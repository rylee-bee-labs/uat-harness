"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildFindings, findWords, tabsBeforeMain, numberBefore } = require("../../lib/journey/findings.cjs");
const { scanText } = require("../../lib/journey/finalize.cjs");

const measure = (over = {}) => ({
  bodyText: "", firstScreenText: "", firstScreenWordCount: 10, viewport: { w: 1280, h: 800 }, overflowX: false,
  smallTargets: [], reducedMotion: true, runningInfiniteAnimations: [], interactiveCount: 5, scrollW: 1280, clientW: 1280, ...over,
});
const stops = (n, inMainAt) => Array.from({ length: n }, (_, i) => ({ name: `stop ${i}`, inMain: i >= inMainAt }));
const clean = () => ({
  planted: { question: "Approve the plan?", asker: "moss-agent" },
  oracle: { what_needs_me: { ok: true, expected: "q" }, who_is_waiting: { ok: true, expected: ["moss-agent"], found: ["moss-agent"], missing: [] } },
  desktop: {
    home: { measure: measure({ bodyText: "2\nwaiting for you Approve the plan?" }) },
    inbox: { measure: measure({ bodyText: "Decisions first. Notices below. Waiting on you · 2 (Recommended)" }) },
    steps: [{ found: true, tabs: 2, stops: [{ name: "Skip to content", inMain: false }], target: { desc: { name: "Inbox, 2 waiting" } } }, { found: true, tabs: 1, stops: stops(1, 0) }],
    axe: { Home: [], Inbox: [] }, keys: { tabs: 3, enters: 2 },
  },
  phone: { home: { measure: measure({ viewport: { w: 390, h: 844 } }), cue: { y: 230, h: 44, w: 300 } }, inbox: { measure: measure(), questionVisible: true } },
  guard: { armed: true }, lookOnly: { blocked: [], reachedServer: [], refusedPresses: [] }, console: { errors: [], pageErrors: [] }, words: [],
});

test("a clean journey finds no cold spots and says why things are warm", () => {
  const f = buildFindings(clean(), {});
  assert.deepEqual(f.cold.map((c) => c.id), []);
  assert.ok(f.warm.some((w) => w.id === "motion-calm"));
  assert.ok(f.warm.some((w) => w.id === "targets-44"));
  assert.ok(f.warm.some((w) => w.id === "look-only-held"));
});

test("who is waiting missing is the top cold spot", () => {
  const ev = clean();
  ev.oracle.who_is_waiting = { ok: false, expected: ["moss-agent"], found: [], missing: ["moss-agent"] };
  const f = buildFindings(ev, {});
  assert.equal(f.cold[0].id, "who-not-shown");
  assert.match(f.cold[0].what, /moss-agent/);
});

test("home that only counts, never names the item, is a cold spot", () => {
  const ev = clean();
  ev.desktop.home.measure.bodyText = "2 waiting for you";
  assert.ok(buildFindings(ev, {}).cold.some((c) => c.id === "home-counts-not-items"));
});

test("no skip link plus many stops before content is a cold spot; a skip link is not", () => {
  const ev = clean();
  ev.desktop.steps = [{ found: true, tabs: 6, stops: stops(6, 99), target: { desc: { name: "Inbox" } } }, { found: true, tabs: 15, stops: stops(15, 13) }];
  const f = buildFindings(ev, {});
  const c = f.cold.find((x) => x.id === "no-skip-link");
  assert.ok(c);
  assert.match(c.title, /13 Tab stops/);
  assert.equal(buildFindings(clean(), {}).cold.some((x) => x.id === "no-skip-link"), false);
});

test("small targets, sideways scroll and motion under reduce are cold spots", () => {
  const ev = clean();
  ev.phone.home.measure.smallTargets = [{ name: "x", w: 30, h: 30 }];
  ev.phone.home.measure.overflowX = true;
  ev.desktop.home.measure.runningInfiniteAnimations = ["pulse"];
  const ids = buildFindings(ev, {}).cold.map((c) => c.id);
  assert.ok(ids.includes("small-targets") && ids.includes("sideways-scroll") && ids.includes("motion-under-reduce"));
});

test("the smallest target named is the smallest of all, on any screen", () => {
  const ev = clean();
  ev.phone.home.measure.smallTargets = [{ name: "wide", w: 300, h: 40 }, { name: "narrow", w: 24, h: 60 }];
  ev.desktop.inbox.measure.smallTargets = [{ name: "tiny", w: 20, h: 20 }];
  const small = buildFindings(ev, { hints: { Hall: "Hall.tsx", Inbox: "Inbox.tsx" } }).cold.find((c) => c.id === "small-targets");
  assert.match(small.what, /Smallest: "tiny" at 20 by 20 px/);
  assert.deepEqual([small.screen, small.ref.file], ["Inbox on a desktop", "Inbox.tsx"]);
});

test("a phone first screen that hides the cue, or cuts it off, is a cold spot", () => {
  const ev = clean();
  for (const y of [900, 820, 800.25]) {
    ev.phone.home.cue = { y, h: 44, w: 300 };
    assert.match(buildFindings(ev, {}).cold.find((c) => c.id === "phone-first-screen")?.what || "", new RegExp(`starts ${y} px`), `${y}`);
  }
  ev.phone.home.cue = { y: 800.003, h: 44, w: 300 };
  assert.ok(buildFindings(ev, {}).cold.some((c) => c.id === "phone-first-screen"), "a hair is a cut too");
  ev.phone.home.cue = { y: 800, h: 44, w: 300 };
  assert.ok(buildFindings(ev, {}).warm.some((w) => w.id === "phone-first-screen-ok"), "a line that just fits is on the screen");
});

test("disagreeing counts are a cold spot; agreeing counts are warm", () => {
  const ev = clean();
  ev.desktop.inbox.measure.bodyText = "Waiting on you · 3";
  assert.ok(buildFindings(ev, {}).cold.some((c) => c.id === "counts-disagree"));
  assert.ok(buildFindings(clean(), {}).warm.some((w) => w.id === "counts-agree"));
});

test("axe serious violations become one cold spot per screen, critical ranks highest", () => {
  const ev = clean();
  ev.desktop.axe.Inbox = [{ id: "label", impact: "critical", help: "Form elements must have labels", count: 1, clause: "form fields need a label", first: { target: "#x" } }];
  const f = buildFindings(ev, {});
  assert.equal(f.cold[0].id, "axe-Inbox");
  assert.equal(f.cold[0].severity, 3);
});

test("cold spots are ranked by severity", () => {
  const ev = clean();
  ev.desktop.home.measure.bodyText = "2 waiting for you";
  ev.oracle.who_is_waiting = { ok: false, expected: ["a"], found: [], missing: ["a"] };
  const sev = buildFindings(ev, {}).cold.map((c) => c.severity);
  assert.deepEqual(sev, [...sev].sort((a, b) => b - a));
});

test("findWords: only words actually on a screen, with where", () => {
  const w = findWords({ Home: "Welcome to the Estate. Tools", Inbox: "Look later" }, { Estate: "all the projects", "Look later": "snooze", Party: "agents" });
  assert.deepEqual(w.map((x) => [x.term, x.screens]), [["Estate", ["Home"]], ["Look later", ["Inbox"]]]);
});

test("helpers", () => {
  assert.equal(tabsBeforeMain([{ inMain: false }, { inMain: false }, { inMain: true }]), 2);
  assert.equal(tabsBeforeMain([{ inMain: false }]), null);
  assert.equal(numberBefore("Waiting on you · 7", /waiting on you\s*·\s*(\d+)/i), 7);
});

test("a loop on any screen survives incomplete evidence elsewhere", () => {
  for (const device of ["desktop", "phone"]) {
    for (const screen of ["home", "inbox"]) {
      const ev = clean();
      ev[device][screen].measure.runningInfiniteAnimations = ["pulse"];
      delete ev[device === "phone" ? "desktop" : "phone"].home.measure;
      const f = buildFindings(ev);
      assert.ok(f.cold.some((c) => c.id === "motion-under-reduce"));
      assert.ok(!f.warm.some((w) => w.id === "motion-calm"));
      assert.ok(f.unknowns.some((s) => /animation/i.test(s)));
    }
  }
});

test("missing measurements cannot create positive findings", () => {
  for (const value of [null, undefined]) {
    const ev = clean();
    ev.phone.inbox.measure.runningInfiniteAnimations = value;
    ev.desktop.inbox.measure.smallTargets = value;
    const f = buildFindings(ev);
    assert.ok(!f.warm.some((w) => ["motion-calm", "targets-44"].includes(w.id)));
    assert.ok(f.unknowns.some((s) => /Inbox on a phone/.test(s)));
    assert.ok(f.unknowns.some((s) => /Inbox on a desktop/.test(s)));
  }
  assert.deepEqual(buildFindings({}).warm, []);
});

test("the look-only claim needs a verified guard and observed counts", () => {
  for (const change of [{ guard: {} }, { lookOnly: {} }, { lookOnly: { reachedServer: [] } },
    { lookOnly: { blocked: [], reachedServer: [{}] } }]) {
    const f = buildFindings({ ...clean(), ...change });
    assert.ok(!f.warm.some((w) => w.id === "look-only-held"));
  }
});

test("a recommendation label does not prove the order of choices", () => {
  const ev = clean();
  ev.desktop.inbox.measure.bodyText = "1. Keep\n2. Take (Recommended)";
  assert.ok(!buildFindings(ev).warm.some((w) => w.id === "recommended-first"));
});

test("observed writes are a cold spot even when other guard evidence is missing", () => {
  for (const guard of [{ armed: true }, {}]) {
    const ev = { ...clean(), guard, lookOnly: { blocked: [], reachedServer: [{}] } };
    const f = buildFindings(ev);
    assert.equal(f.cold.filter((c) => c.id === "look-only-write").length, 1);
    assert.ok(!f.warm.some((w) => w.id === "look-only-held"));
  }
  const missing = buildFindings({ ...clean(), lookOnly: {} });
  assert.ok(missing.unknowns.some((s) => s.includes("look-only")));
  assert.ok(!missing.cold.some((c) => c.id === "look-only-write"));
});

test("an unreached Inbox cannot show a missing asker", () => {
  const ev = clean();
  ev.oracle.exercised = false;
  ev.oracle.who_is_waiting.ok = false;
  // The shape runAxe really writes (lib/journey/probes.cjs).
  const violation = { id: "label", impact: "serious", help: "Form elements must have labels", count: 1, first: { target: "#x", html: "<input>" }, clause: "form fields need a label" };
  ev.desktop.axe = { Inbox: [violation] };
  const f = buildFindings(ev);
  assert.ok(!f.cold.some(c => c.id === "who-not-shown"));
  assert.doesNotMatch(JSON.stringify(f.cold), /Inbox/);
  assert.match(f.unknowns.join(" "), /Inbox was never reached/);
  assert.ok(!f.warm.some((w) => w.id === "way-in-is-short"));

  ev.oracle.exercised = true;
  const what = buildFindings(ev).cold.find(c => c.id === "axe-Inbox").what;
  assert.match(what, /\(1x, label;/, "the count and the rule");
  assert.match(what, /First place: #x/);
  assert.doesNotMatch(what, /undefined/);
});

test("a missing phone link explains why no tap happened", () => {
  const ev = clean();
  ev.phone.tapped = false;
  assert.match(buildFindings(ev).unknowns.join(" "), /no tap was made: the link was not found/);
});

test("Home measurements do not count twice when neither device reached Inbox", () => {
  const ev = clean();
  ev.oracle.exercised = ev.phone.tapped = false;
  for (const device of [ev.desktop, ev.phone]) {
    device.home.measure.smallTargets = [{ name: "menu", w: 20, h: 20 }];
    device.inbox = device.home;
  }
  const small = buildFindings(ev).cold.find(c => c.id === "small-targets");
  assert.match(small.title, /^2 controls/);
  assert.doesNotMatch(small.what, /Inbox/);
});

test("an error that names an address or an image is counted, but its text cannot withhold the report", () => {
  const ev = clean();
  ev.console = { errors: ["could not reach http://127.0.0.1:8123/x.js", "plain trouble"], pageErrors: ["no /img/logo.png"] };
  const found = buildFindings(ev, {}).cold.find((c) => c.id === "console-errors");
  assert.match(found.title, /^3 errors/);
  assert.match(found.what, /private evidence\) \| plain trouble \| \(an error/);
  assert.deepEqual(scanText(found.what), []);
});
