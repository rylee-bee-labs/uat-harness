"use strict";
const { setTimeout: sleep } = require("node:timers/promises");

class Refused extends Error {}
function requireValid(ok) {
  if (!ok) throw new Refused("Check the verb and its arguments.");
}

// Number("") is 0, a place nobody named.
const number = text => text.trim() ? Number(text) : NaN;

function address(origin, route) {
  requireValid(typeof route === "string" && /^\/(?![\/\\])/.test(route) && !/[\r\n\t]/.test(route));
  const url = new URL(route, origin);
  requireValid(url.origin === origin);
  return url.href;
}

// Keep the numbered layer out of the app's hit testing and the witness's pixel comparisons.
async function marked(page) {
  const layer = await page.evaluateHandle(() => {
    const canvas = document.createElement("canvas");
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    const ctx = canvas.getContext("2d");
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    const points = [];
    const controls = "a[href],button,input,select,textarea,summary,[onclick],[tabindex],[contenteditable=true]," +
      "[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=menuitem],[role=switch]";
    for (const el of document.querySelectorAll(controls)) {
      if (el.matches(":disabled,[aria-disabled=true]")) continue;
      const r = el.getBoundingClientRect();
      const x = Math.floor((Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2);
      const y = Math.floor((Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2);
      if (!r.width || !r.height || document.elementFromPoint(x, y)?.closest(controls) !== el) continue;
      points.push([x, y]);
      ctx.fillStyle = "#ffdf42";
      ctx.fillRect(x - 12, y - 10, 24, 20);
      ctx.fillStyle = "black";
      ctx.fillText(String(points.length), x, y + 5);
    }
    document.documentElement.append(canvas);
    return { canvas, points };
  });
  try {
    return { points: await layer.evaluate(l => l.points), png: await page.screenshot() };
  } finally {
    await layer.evaluate(l => l.canvas.remove());
    await layer.dispose();
  }
}

async function gesture(page, touch, x, y, x2, y2) {
  if (!touch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (x2 == null) await sleep(700);
    else await page.mouse.move(x2, y2, { steps: 12 });
    return page.mouse.up();
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  try {
    await send("touchStart", { x, y });
    if (x2 == null) await sleep(700);
    else for (let i = 1; i <= 12; i++) {
      await send("touchMove", { x: x + (x2 - x) * i / 12, y: y + (y2 - y) * i / 12 });
      await sleep(16);
    }
    await send("touchEnd");
  } finally { await cdp.detach(); }
}

function action({ page, size, who, goal, origin, points, list }, verb, args) {
  const [first, second] = args;
  const { width, height, touch } = size;
  const keys = who.hands === "keyboard";
  // The system draws an open list above the page. Our finger would go through it and hit what is behind.
  if (list && ["tap","hold","drag","scroll"].includes(verb)) throw new Refused("A list is open. Use pick WORDS.");
  switch (verb) {
    case "tap": case "hold": case "drag": {
      if (keys) throw new Refused("Keys only.");
      const coords = verb === "tap" && args.length === 1 ? points[Number(first) - 1] : args.map(number);
      requireValid(coords?.length === (verb === "drag" ? 4 : 2) &&
        coords.every((v, i) => v >= 0 && v < (i % 2 ? height : width)));
      const [x, y] = coords;
      return { point: [x, y], act: () => verb !== "tap" ? gesture(page, touch, ...coords)
        : touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y) };
    }
    case "pick": {
      const label = list?.find(l => l.toLowerCase() === args.join(" ").trim().toLowerCase());
      if (!label) throw new Refused(list ? "That is not on the list." : "No list is open. Tap one first.");
      return { act: async () => {
        await page.keyboard.press("Escape");
        await page.locator("select:focus").selectOption({ label });
      } };
    }
    case "scroll": {
      const distance = Number(second ?? Math.round(height * 0.7));
      requireValid(!keys && args.length <= 2 && ["left","right","up","down"].includes(first) &&
        distance > 0 && Number.isFinite(distance));
      const delta = ["left","up"].includes(first) ? -distance : distance;
      const horizontal = ["left","right"].includes(first);
      return { act: async () => {
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.wheel(horizontal ? delta : 0, horizontal ? 0 : delta);
      } };
    }
    case "go":
      if (goal.id) throw new Refused("Go is only available in free exploration.");
      requireValid(args.length === 1);
      const url = address(origin, first);
      return { act: () => page.goto(url) };
    case "back":
      requireValid(!args.length);
      return { act: async () => {
        const cdp = await page.context().newCDPSession(page);
        const { currentIndex } = await cdp.send("Page.getNavigationHistory");
        await cdp.detach();
        if (!currentIndex) throw new Refused("Back would close the app.");
        await page.goBack();
      } };
    case "wait":
      requireValid(args.length === 1 && number(first) >= 0 && number(first) <= 60);
      return { act: () => sleep(Number(first) * 1000) };
    case "type": case "key":
      requireValid(args.length === 1);
      return { act: () => verb === "type" ? page.keyboard.type(first)
        : page.keyboard.press(first).catch(() => { throw new Refused("Unknown key."); }) };
    case "note": case "done": case "giveup":
      requireValid(args.length === 1 && !/[\r\n]/.test(first));
      return {};
    case "see":
      requireValid(!args.length);
      return {};
    default: throw new Refused("Unknown verb.");
  }
}

module.exports = { action, address, marked, Refused };
