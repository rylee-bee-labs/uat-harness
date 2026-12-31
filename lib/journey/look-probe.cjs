"use strict";

// Evaluated in Chromium. Ordinary journeys only need the count at the fold.
function layout(mode) {
  const countOnly = mode === "count";
  const root = document.documentElement;
  const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const word = /[\p{L}\p{N}]/u;
  const controlled = new Set();
  // Tabs can share one panel. It is behind them only while none of them has it open.
  for (const [state, change] of [["false", "add"], ["true", "delete"]]) {
    for (const el of document.querySelectorAll(`[aria-expanded=${state}][aria-controls]`)) {
      for (const id of el.getAttribute("aria-controls").split(/\s+/)) controlled[change](document.getElementById(id));
    }
  }
  // The last name that covers opacity decides, and a short list of times starts over.
  function fades(css) {
    const last = css.transitionProperty.split(", ").findLastIndex(name => ["all", "opacity"].includes(name));
    const times = css.transitionDuration.split(", ");
    return last >= 0 && parseFloat(times[last % times.length]) > 0;
  }
  const cache = new Map();
  function bounds(el) {
    if (!el) return { ...view, clipLeft: -Infinity, clipRight: Infinity, clipTop: -Infinity, clipBottom: Infinity };
    if (cache.has(el)) return cache.get(el);
    const parent = el.parentElement;
    const box = { ...bounds(parent) };
    const css = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (controlled.has(el) || (parent?.matches("details:not([open])") &&
        el !== parent.querySelector(":scope > summary"))) box.behind = true;
    // Opening something shows what is in it, but not what is hidden for a reason of its own. Words that fade in do show.
    // Nothing is cut to the size of an inline word, or of a wrapper with no box of its own.
    const sized = !["inline", "contents"].includes(css.display);
    const cut = sized && (css.clip !== "auto" || css.clipPath !== "none" || ["hidden", "clip"].includes(css.overflow));
    if (!controlled.has(el) && (css.display === "none" || el.matches("[aria-hidden=true]") ||
        (css.opacity === "0" && !fades(css)) || (cut && parseFloat(css.width) <= 1 && parseFloat(css.height) <= 1))) box.lost = true;
    // A panel can lift its own veil but inherits a hidden ancestor until visibility is restored.
    if (css.visibility === "visible") box.veiled = false;
    else if (!controlled.has(el) && (!parent || getComputedStyle(parent).visibility === "visible")) box.veiled = true;
    if (css.display === "none" || css.opacity === "0" || el.matches('[aria-hidden=true],script,style,noscript,template') ||
        (r.width <= 1 && r.height <= 1 && cut)) box.hidden = true;
    if (el !== root && sized) {
      if (css.overflowX !== "visible") {
        const left = r.left + el.clientLeft;
        if (["hidden", "clip"].includes(css.overflowX)) {
          box.clipLeft = Math.max(box.clipLeft, left);
          box.clipRight = Math.min(box.clipRight, left + el.clientWidth);
        }
        box.left = Math.max(box.left, left);
        box.right = Math.min(box.right, left + el.clientWidth);
      }
      if (css.overflowY !== "visible") {
        const top = r.top + el.clientTop;
        if (["hidden", "clip"].includes(css.overflowY)) {
          box.clipTop = Math.max(box.clipTop, top);
          box.clipBottom = Math.min(box.clipBottom, top + el.clientHeight);
        }
        box.top = Math.max(box.top, top);
        box.bottom = Math.min(box.bottom, top + el.clientHeight);
      }
    }
    cache.set(el, box);
    return box;
  }
  const visible = (el) => {
    const b = bounds(el);
    const r = el.getBoundingClientRect();
    return !b.hidden && !b.behind && r.width > 0 && r.height > 0 && getComputedStyle(el).visibility === "visible";
  };
  const clip = (r, b) => ({
    left: Math.max(r.left, b.left), right: Math.min(r.right, b.right),
    top: Math.max(r.top, b.top), bottom: Math.min(r.bottom, b.bottom),
  });
  const blocks = new Map(), sizes = new Set(), families = new Set(), labeled = new Set();
  const controls = 'button,a[href],summary,input,select,textarea,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=combobox],[role=menuitem],[role=slider],[contenteditable=true]';
  const behind = [], ink = [];
  let first = 0, page = 0, small = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!word.test(n.data)) continue;
    const el = n.parentElement;
    if (el.closest("script,style,noscript,template")) continue;
    const b = bounds(el);
    const tokens = [...n.data.matchAll(/\S+/g)].filter(m => word.test(m[0]));
    if (b.behind || el.matches("details:not([open])")) {
      if (!countOnly && !b.lost && !b.veiled) behind.push(...tokens.map(m => m[0]));
      continue;
    }
    const css = getComputedStyle(el);
    if (b.hidden || css.visibility !== "visible") continue;
    let block = el;
    while (block.parentElement && ["inline", "contents"].includes(getComputedStyle(block).display)) block = block.parentElement;
    for (const m of tokens) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < b.clipLeft || x >= b.clipRight || y < b.clipTop || y >= b.clipBottom) continue;
      const on = x >= b.left && x < b.right && y >= b.top && y < b.bottom;
      if (on) first++;
      if (countOnly) continue;
      page++;
      const size = parseFloat(css.fontSize);
      sizes.add(size);
      families.add(css.fontFamily);
      if (size < 16) small++;
      labeled.add(el.closest(controls));
      if (!blocks.has(block)) blocks.set(block, new Map());
      const rows = blocks.get(block);
      const rects = range.getClientRects();
      for (const rect of rects) ink.push(clip(rect, b));
      function add(rect, text) {
        const top = Math.round(rect.top);
        if (!rows.has(top)) rows.set(top, { words: [], first: [] });
        const line = rows.get(top);
        line.words.push(text);
        if (on) line.first.push(text);
      }
      if (rects.length <= 1) add(r, m[0]);
      else {
        // A long token can wrap without a space. Split it at the rendered line breaks.
        let start = 0, prev;
        for (let i = 0; i < m[0].length; i++) {
          range.setStart(n, m.index + i);
          range.setEnd(n, m.index + i + 1);
          const rect = range.getBoundingClientRect();
          if (prev && prev.top !== rect.top) {
            add(prev, m[0].slice(start, i));
            start = i;
          }
          prev = rect;
        }
        add(prev, m[0].slice(start));
      }
    }
  }
  if (countOnly) return first;

  const firstLines = [], pageLines = [], lengths = [], heights = [];
  let justified = 0, capitals = 0;
  for (const [block, rows] of blocks) {
    const lines = [...rows.values()].map(row => row.words.join(" "));
    pageLines.push(...lines);
    for (const row of rows.values()) if (row.first.length) firstLines.push(row.first.join(" "));
    if (lines.length < 3) continue;
    const css = getComputedStyle(block);
    lengths.push(...lines.map(line => [...line].length));
    const tops = [...rows.keys()].sort((a,b) => a-b);
    heights.push((parseFloat(css.lineHeight) || (tops.at(-1) - tops[0]) / (tops.length - 1)) / parseFloat(css.fontSize));
    if (css.textAlign === "justify") justified++;
    const text = lines.join(" ");
    if (text.split(" ").length >= 6 && (css.textTransform === "uppercase" || (/\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text)))) capitals++;
  }
  if (mode === "see") return { first: firstLines, page: pageLines };
  lengths.sort((a,b) => a-b);
  const mid = Math.floor(lengths.length / 2);
  const round = n => Math.round(n * 10000) / 10000;
  // Union area, so overlapping boxes never count the same pixel twice.
  function share(rects) {
    const events = [];
    for (const r of rects) if (r.left < r.right && r.top < r.bottom) events.push([r.top, r, true], [r.bottom, r, false]);
    const active = new Set();
    let area = 0, last = 0;
    for (const [y, r, start] of events.sort((a,b) => a[0]-b[0])) {
      if (y !== last) {
        let end = 0;
        for (const box of [...active].sort((a,b) => a.left-b.left)) {
          area += Math.max(0, box.right - Math.max(box.left, end)) * (y - last);
          end = Math.max(end, box.right);
        }
      }
      if (start) active.add(r); else active.delete(r);
      last = y;
    }
    return round(area / (innerWidth * innerHeight));
  }
  const scrollers = [...document.body.querySelectorAll("*")].filter(el =>
    el.scrollHeight > el.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(el).overflowY) && visible(el));
  const pics = [...document.querySelectorAll("img,svg,canvas,video")].filter(visible);
  const buttons = [...document.querySelectorAll(controls)].filter(visible);
  // A control may stretch over its card with an absolute ::before or ::after. That is what a finger meets.
  const sides = buttons.map(el => {
    const r = el.getBoundingClientRect();
    return Math.max(Math.min(r.width, r.height), ...["::before", "::after"].map(part => {
      const s = getComputedStyle(el, part);
      return s.content !== "none" && s.position === "absolute" && s.pointerEvents !== "none" ? Math.min(parseFloat(s.width), parseFloat(s.height)) || 0 : 0;
    }));
  });
  const tiny = buttons.filter((_, i) => sides[i] < 24).map(el => (el.getAttribute("aria-label") || el.innerText || el.tagName).trim());
  const looks = buttons.map(el => {
    const s = getComputedStyle(el);
    return [s.fontSize, s.fontWeight, s.borderRadius, s.borderTop, s.borderBottom, s.borderLeft, s.borderRight, s.background, s.padding].join("|");
  });
  const reasons = {};
  if (!lengths.length) reasons.lines = "No text block had three lines.";
  if (!page) reasons.type = "No visible words to measure.";
  let unnamed;
  try {
    axe.setup(document);
    unnamed = buttons.filter(el => !axe.commons.text.accessibleText(el).trim()).length;
    axe.teardown();
  } catch {
    unnamed = "unknown";
    reasons["controls.unnamed"] = "Could not read accessible names.";
  }
  function showsWords(el) {
    if (labeled.has(el)) return true;
    if (el.matches("select")) return [...el.selectedOptions].some(o => word.test(o.text));
    if (el.matches("input,textarea") && !el.matches("[type=checkbox],[type=radio],[type=password]")) return word.test(el.value || el.placeholder);
    return false;
  }
  return {
    text: { first: firstLines, page: pageLines, behind, under24: tiny },
    facts: {
      words: { first, page, behind: behind.length },
      height: Math.round(root.scrollHeight / innerHeight * 10) / 10,
      inner_scrollers: { count: scrollers.length, tallest: round(Math.max(0, ...scrollers.map(el => el.scrollHeight)) / innerHeight) },
      type: { sizes: sizes.size, families: families.size, smallest: sizes.size ? Math.min(...sizes) : "unknown", under16: page ? round(small / page) : "unknown" },
      lines: { middle: lengths.length ? (lengths[mid] + lengths[Math.floor((lengths.length-1)/2)]) / 2 : "unknown",
        longest: lengths.at(-1) ?? "unknown", spacing: heights.length ? round(Math.min(...heights)) : "unknown", justified, capitals },
      controls: { count: buttons.length, wordless: buttons.filter(el => !showsWords(el)).length,
        unnamed, under24: sides.filter(n => n < 24).length, under44: sides.filter(n => n < 44).length, looks: new Set(looks).size },
      pictures: { count: pics.length, share: share(pics.map(el => clip(el.getBoundingClientRect(), bounds(el.parentElement)))) },
      ink: share(ink), reasons,
    },
  };
}

// Install before the first navigation. Both Look and the grid need the same view
// of outstanding reads, including a response whose body is still arriving. An answer
// still counts for as long as a page must stand still: it may not have been shown yet.
const STILL = 500;
function watchRequests(page, knownMissing = () => false) {
  const waiting = new Set();
  let last = 0;
  const answered = r => { if (waiting.delete(r)) last = Date.now(); };
  page.on("request", r => {
    if (!["eventsource", "websocket", "ping", "media"].includes(r.resourceType())) waiting.add(r);
  });
  for (const done of ["requestfinished", "requestfailed"]) page.on(done, answered);
  page.on("response", r => {
    if (knownMissing(r) || /^text\/event-stream\s*(;|$)/i.test(r.headers()["content-type"])) answered(r.request());
  });
  return () => waiting.size > 0 || Date.now() - last < STILL;
}

// A still page waiting on a response is not ready. Keep one budget across fonts,
// requests and redirects. null means the page was moving when time ran out, false that it changed or waited.
async function settle(page, pending) {
  const end = Date.now() + 8000;
  let moved = false;
  for (let left = 8000; left > STILL; left = end - Date.now()) {
    try {
      if (!await still(page, left)) return false;
      moved = false;
      if (!pending()) return Date.now() < end;
    } catch (err) {
      if (!/navigat|context was destroyed/i.test(err.message)) throw err;
      moved = true;
      await page.waitForLoadState("domcontentloaded", { timeout: Math.max(1, end - Date.now()) }).catch(() => {});
    }
  }
  return moved ? null : false;
}

function still(page, budget) {
  return page.evaluate(async ([budget, STILL]) => {
    const end = performance.now() + budget;
    let previous, since;
    while (performance.now() < end) {
      const sample = document.body.innerText + "\0" + document.documentElement.scrollHeight;
      if (sample !== previous || document.fonts.status !== "loaded") since = performance.now();
      else if (performance.now() - since >= STILL) return true;
      previous = sample;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  }, [budget, STILL]);
}

async function keyboard(page, main, focusDescriptor) {
  const keys = { main: main ? "not reached" : null, stops: 0, covered: 0 };
  const visited = await page.evaluateHandle(() => new WeakSet());
  for (let i = 1; i <= 60; i++) {
    await page.keyboard.press("Tab");
    const d = await focusDescriptor(page);
    if (!d) {
      if (keys.main === "not reached") continue;
      break;
    }
    const stop = await page.evaluate(seen => {
      const el = document.activeElement;
      if (seen.has(el)) return null;
      seen.add(el);
      const box = el.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const heading = el.closest("h1,h2,h3,h4,h5,h6,[role=heading]");
      return { covered: !!top && !el.contains(top), heading: heading?.innerText || "", text: el.innerText || "" };
    }, visited);
    if (!stop) continue;
    keys.stops++;
    if (stop.covered) keys.covered++;
    if (keys.main === "not reached" && [d.name, stop.heading, stop.text].some(t => t.toLowerCase().includes(main.toLowerCase()))) keys.main = i;
  }
  return keys;
}

module.exports = { layout, watchRequests, settle, keyboard };
