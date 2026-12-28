"use strict";

// Evaluated in Chromium. Ordinary journeys only need the count at the fold.
function layout(countOnly) {
  const root = document.documentElement;
  const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const word = /[\p{L}\p{N}]/u;
  const controlled = new Set();
  for (const el of document.querySelectorAll('[aria-expanded=false][aria-controls]')) {
    for (const id of el.getAttribute("aria-controls").split(/\s+/)) controlled.add(document.getElementById(id));
  }
  const cache = new Map();
  function bounds(el) {
    if (!el) return { ...view };
    if (cache.has(el)) return cache.get(el);
    const parent = el.parentElement;
    const box = { ...bounds(parent) };
    const css = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (controlled.has(el) || (parent?.matches("details:not([open])") &&
        el !== parent.querySelector(":scope > summary"))) box.behind = true;
    if (css.display === "none" || css.opacity === "0" || el.matches('[aria-hidden=true],script,style,noscript,template') ||
        (r.width <= 1 && r.height <= 1 && (css.clip !== "auto" || css.clipPath !== "none" || css.overflow === "hidden"))) box.hidden = true;
    if (el !== root && css.display !== "contents") {
      if (css.overflowX !== "visible") {
        box.left = Math.max(box.left, r.left + el.clientLeft);
        box.right = Math.min(box.right, r.left + el.clientLeft + el.clientWidth);
      }
      if (css.overflowY !== "visible") {
        box.top = Math.max(box.top, r.top + el.clientTop);
        box.bottom = Math.min(box.bottom, r.top + el.clientTop + el.clientHeight);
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
      if (!countOnly) behind.push(...tokens.map(m => m[0]));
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
      function add(rect, text) {
        ink.push(clip(rect, b));
        const top = Math.round(rect.top);
        if (!rows.has(top)) rows.set(top, { words: [], first: [] });
        const line = rows.get(top);
        line.words.push(text);
        if (on) line.first.push(text);
      }
      if (range.getClientRects().length <= 1) add(r, m[0]);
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
          ink.push(clip(rect, b));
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
  const sides = buttons.map(el => {
    const r = el.getBoundingClientRect();
    return Math.min(r.width, r.height);
  });
  const looks = buttons.map(el => {
    const s = getComputedStyle(el);
    return [s.fontSize, s.fontWeight, s.borderRadius, s.borderTop, s.borderBottom, s.borderLeft, s.borderRight, s.background, s.padding].join("|");
  });
  const reasons = {};
  let unnamed;
  try {
    axe.setup(document);
    unnamed = buttons.filter(el => !axe.commons.text.accessibleText(el).trim()).length;
    axe.teardown();
  } catch {
    unnamed = "unknown";
    reasons["controls.unnamed"] = "Could not read accessible names.";
  }
  return {
    text: { first: firstLines, page: pageLines, behind },
    facts: {
      words: { first, page, behind: behind.length },
      height: Math.round(root.scrollHeight / innerHeight * 10) / 10,
      inner_scrollers: { count: scrollers.length, tallest: round(Math.max(0, ...scrollers.map(el => el.scrollHeight)) / innerHeight) },
      type: { sizes: sizes.size, families: families.size, smallest: sizes.size ? Math.min(...sizes) : null, under16: page ? round(small / page) : null },
      lines: { middle: lengths.length ? (lengths[mid] + lengths[Math.floor((lengths.length-1)/2)]) / 2 : null,
        longest: lengths.at(-1) ?? null, spacing: heights.length ? round(Math.min(...heights)) : null, justified, capitals },
      controls: { count: buttons.length, wordless: buttons.filter(el => !labeled.has(el) && !(el.matches("input") && word.test(el.value || el.placeholder))).length,
        unnamed, under24: sides.filter(n => n < 24).length, under44: sides.filter(n => n < 44).length, looks: new Set(looks).size },
      pictures: { count: pics.length, share: share(pics.map(el => clip(el.getBoundingClientRect(), bounds(el.parentElement)))) },
      ink: share(ink), reasons,
    },
  };
}

module.exports = { layout };
