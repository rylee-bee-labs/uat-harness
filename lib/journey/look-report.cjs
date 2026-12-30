"use strict";

function lookAt(sizes) {
  const lines = [];
  const sources = [
    [s => s.loading.missing, "requests this copy could not answer (the page may be unfinished)"],
    [s => s.loading.errors, "errors while the page loaded (the page may be unfinished)"],
    [s => s.floor === "unknown" ? null : Object.values(s.floor).reduce((a,b) => a+b, 0), "serious or critical faults (axe)"],
    [s => s.promise.status === "BROKEN" && s.promise.step, "promise broke at step"],
    [s => Number(s.sideways), "sideways scroll (WCAG 1.4.10)"],
    [s => s.controls.unnamed, "controls with no name (WCAG 4.1.2)"],
    [s => s.keys.covered, "covered focus stops (WCAG 2.4.11)"],
    [s => s.motion, "endless animations with reduced motion (WCAG 2.2.2)"],
    [s => s.controls.under24, "controls under 24 px (WCAG 2.5.8)"],
    [s => s.lines.longest > 80 && s.lines.longest, "characters on the longest line (WCAG 1.4.8, advice)"],
    [s => s.lines.justified, "justified blocks (WCAG 1.4.8, advice)"],
  ];
  for (const [read, label] of sources) {
    for (const [size, s] of Object.entries(sizes)) {
      const n = read(s);
      if (!(n > 0)) continue;
      if (label === "promise broke at step") lines.push(size + " " + label + " " + n + " (" + s.promise.kind + ")");
      else lines.push(size + " " + n + " " + (n === 1 ? label.replace(/(request|error|fault|control|stop|animation|block)s\b/, "$1") : label));
      if (lines.length === 3) return lines;
    }
  }
  return lines;
}

function compare(old, now, size) {
  const a = old.sizes[size], b = now.sizes[size];
  if (old.state !== now.state) return "state changed";
  if (!a || a.view.width !== b.view.width || a.view.height !== b.view.height) return "view size changed";
  if (!a.settled || !b.settled) return "page did not settle";
  if (old.engine.split(".")[0] !== now.engine.split(".")[0]) return "browser major version changed";
  if (old.data_sha256 !== now.data_sha256) return "data changed";
  if (old.promise_sha256 !== now.promise_sha256) return "promise file changed";
  return null;
}

function wordsThatLeft(before, after) {
  const groups = { lower: [], "one tap away": [], gone: [], reworded: [] };
  const first = after.first.join(" "), page = after.page.join(" "), behind = after.behind.join(" ");
  const words = s => s.toLowerCase().split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
  const present = new Set(words(page));
  for (const line of before.first) {
    const contains = text => (" " + text + " ").includes(" " + line + " ");
    if (contains(first)) continue;
    const tokens = words(line);
    if (contains(page)) groups.lower.push(line);
    else if (contains(behind)) groups["one tap away"].push(line);
    else if (tokens.filter(w => present.has(w)).length * 2 >= tokens.length) groups.reworded.push(line);
    else groups.gone.push(line);
  }
  return groups;
}

// Only the counts cross from private evidence into the shareable summary.
function compareRuns(old, now, previous, evidence) {
  const privateLines = ["# Words that left the first view"];
  for (const [size, s] of Object.entries(now.sizes)) {
    privateLines.push("", "## " + size);
    const reason = compare(old, now, size);
    if (reason) {
      s.comparison = "UNKNOWN, " + reason;
      privateLines.push(s.comparison);
      continue;
    }
    s.left = {};
    for (const [label, lines] of Object.entries(wordsThatLeft(previous.sizes[size], evidence.sizes[size]))) {
      s.left[label] = lines.length;
      for (const line of lines) privateLines.push("- " + label + ": " + line);
    }
  }
  return privateLines.join("\n") + "\n";
}

function rows(s) {
  const facts = {
    Loading: { "requests not answered": s.loading?.missing, errors: s.loading?.errors },
    Words: { "first view": s.words.first, page: s.words.page, "behind controls": s.words.behind },
    Layout: { "height in views": s.height, "inner scrollers": s.inner_scrollers.count,
      "tallest in views": s.inner_scrollers.tallest, "sideways scroll": Number(s.sideways) },
    Type: { sizes: s.type.sizes, families: s.type.families, "smallest px": s.type.smallest, "share under 16 px": s.type.under16 },
    Lines: { "middle length": s.lines.middle, longest: s.lines.longest, "least line height in em": s.lines.spacing,
      justified: s.lines.justified, capitals: s.lines.capitals },
    Controls: { count: s.controls.count, "no words": s.controls.wordless, unnamed: s.controls.unnamed,
      "under 24 px": s.controls.under24, "under 44 px": s.controls.under44, looks: s.controls.looks },
    Keyboard: { "Tabs to main": s.keys.main, stops: s.keys.stops, covered: s.keys.covered },
    Motion: { "endless animations": s.motion },
    Pictures: { count: s.pictures.count, "share of view": s.pictures.share },
    Ink: { "share of view": s.ink },
    "Axe floor": s.floor === "unknown" ? { faults: "unknown" } : { faults: Object.values(s.floor).reduce((a,b) => a+b,0), ...s.floor },
  };
  if (s.promise.status !== "NOT RUN") facts.Promise = { "opened before last see": s.promise.opened, "needed scrolling": s.promise.scrolled, "writes stopped": s.promise.stopped, ...(s.promise.step && { step: s.promise.step }) };
  return facts;
}

function changes(s, old) {
  const lines = [];
  let same = 0;
  const prior = old && rows(old);
  const current = rows(s);
  for (const [group, entries] of Object.entries(current)) {
    const parts = [];
    const prev = prior?.[group] || {};
    for (const key of new Set([...Object.keys(entries), ...Object.keys(prev)])) {
      const floor = group === "Axe floor" && s.floor !== "unknown" && old?.floor !== "unknown";
      const value = Object.hasOwn(entries, key) ? entries[key] : floor ? 0 : null;
      const was = Object.hasOwn(prev, key) ? prev[key] : floor ? 0 : null;
      if (old && value === was && value !== "unknown") {
        if (typeof value === "number") same++;
        continue;
      }
      const from = old && value !== was ? (was ?? "n/a") + " → " : "";
      parts.push(key + " " + from + (value ?? "n/a"));
    }
    if (parts.length) lines.push("- " + group + ": " + parts.join(", "));
  }
  if (old) lines.push("- " + same + " numbers stayed the same.");
  return lines;
}

function renderLook(summary, old) {
  const out = ["# Look", "", "State: " + (summary.state || "unlabelled") + ". Chromium " + summary.engine + ". Reduced motion requested.",
    "Shares run from 0 to 1. Line lengths count characters in blocks of at least three lines.", "", "## Look at", ""];
  const items = lookAt(summary.sizes);
  if (items.length) out.push(...items.map(item => "- " + item));
  else out.push("Nothing under Look at. That is not praise: taste is a person's.");
  for (const [size, s] of Object.entries(summary.sizes)) {
    const p = s.promise;
    out.push("", "## " + size + " (" + s.view.width + " by " + s.view.height + ")", "");
    if (!s.settled) out.push("The page did not settle in 8 seconds.");
    if (s.moved) out.push("The page moved to another address by itself. The numbers are for that page.");
    if (s.comparison) out.push("Comparison " + s.comparison + ".");
    out.push("Promise: " + p.status + (p.step ? " at step " + p.step + " (" + p.kind + ")" : "") + ".", "");
    out.push(...changes(s, s.comparison ? null : old?.sizes[size]));
    if (s.left) out.push("- Lines that left the first view: " + Object.entries(s.left).map(([k,v]) => k + " " + v).join(", "));
    for (const reason of Object.values(s.reasons)) out.push("- " + reason);
  }
  out.push("", "Only the local copy was checked. Axe cannot check all accessibility needs.");
  return out.join("\n") + "\n";
}

module.exports = { lookAt, compareRuns, renderLook };
