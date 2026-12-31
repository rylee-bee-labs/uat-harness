"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { once } = require("node:events");
const { test, expect } = require("@playwright/test");
const { run } = require("./helpers/run.cjs");
const { obscured } = require("../lib/body/witness.cjs");

test("B01: only words a person could have read are called cut or covered, each once", async ({ page }) => {
  await page.setContent('<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">For a screen reader</span>' +
    '<p style="clip-path:inset(50%);width:40px;overflow:hidden;white-space:nowrap">Clipped away where it stands</p>' +
    '<p style="opacity:0;width:40px;overflow:hidden;white-space:nowrap">Faded all the way out</p>' +
    '<p style="width:40px;overflow:hidden;white-space:nowrap">Cut off at the edge</p>' +
    '<div style="position:relative;width:60px"><b>Under a sheet, on several lines</b><i style="position:absolute;inset:0;background:white"></i></div>');
  expect(await page.evaluate(obscured)).toEqual({ cut: ["Cut off at the edge"], covered: ["Under a sheet, on several lines"] });
});

test("B01: a walk can write only to its own short-lived fixture", async ({}, info) => {
  const hits = [];
  const decoy = http.createServer((req, res) => { hits.push(req.url); res.end(); }).listen(0, "127.0.0.1");
  await once(decoy, "listening");
  const other = "http://127.0.0.1:" + decoy.address().port + "/blocked";
  const app = info.outputPath("app");
  // Add a hostile request only to this test's copy of the example.
  fs.cpSync("fixtures/tiny-app", app, { recursive: true });
  const server = path.join(app, "uat/serve.cjs");
  fs.writeFileSync(server, fs.readFileSync(server, "utf8")
    .replace('res.setHeader("Content-Type"', 'fs.appendFileSync(UAT_STATE_DIR + "/opened", [req.url, req.headers["sec-fetch-dest"], req.headers["sec-fetch-mode"]].join(" ") + "\\n");\n  $&')
    .replace("<script>\n", `<script>
      let down;
      onpointerdown = e => { down = e; };
      const saw = (hand, e, { clientX, clientY } = e) => fetch(["/saw", hand, e.timeStamp - down.timeStamp > 600 ? "held" : "quick", down.x, down.y, clientX, clientY].join("/"));
      onpointerup = e => { if (e.pointerType === "mouse") saw("mouse", e); };
      ontouchend = e => saw("touch", e, e.changedTouches[0]); // a finger that scrolls the page never comes up as a pointer
      onwheel = e => fetch("/saw/wheel/" + Math.sign(e.deltaY));
`)
    .replace("<main>", '<img src="' + other + '"><main>')
    .replace("</main>", '<span id="label">Reminder</span><input aria-labelledby="label"><select size="1" aria-label="When" onchange="document.title = value"><option>Today<option>Last week</select></main>'));
  const deck = path.join(app, "uat/decks/count.md");
  fs.appendFileSync(deck, "\n## G3 · Keys\nTry the keyboard.\n**Persona:** keyboard-only\n**You'll know it worked when:** the page is open and dark.\n**Oracle:** place\n");
  fs.writeFileSync(path.join(app, "uat/oracles/place"), `#!/usr/bin/env node
const { address, title, storage, visited } = JSON.parse(process.env.UAT_PAGE);
console.log((address === "/" && title === "Counter" && storage.theme === "dark" && visited.join() === "/" ? "pass" : "fail") + ": " + address);
`, { mode: 0o755 });
  let dir;
  const cmd = (...args) => run(process.execPath, ["uat_body.cjs", ...args], { env: { UAT_RUN: dir } });
  async function ok(...args) {
    const reply = await cmd(...args);
    expect(reply.status, reply.stderr).toBe(0);
    return reply.stdout.trim();
  }
  const read = file => fs.readFileSync(path.join(dir, file), "utf8");
  const opened = () => read("private/" + fs.readdirSync(path.join(dir, "private")).find(name => name.startsWith("state-")) + "/opened");
  const saw = () => opened().match(/(?<=\/saw\/)\S+/g);
  const steps = () => read("steps.jsonl").trim().split("\n").map(s => JSON.parse(s));
  async function ended() {
    const [first] = steps();
    expect(first.refused).toContainEqual(expect.objectContaining({ path: other }));
    expect(hits).toEqual([]);
    expect(fs.existsSync(path.join(dir, "body.sock"))).toBe(false);
    expect(fs.readdirSync(path.join(dir, "private")).every(file => file.endsWith(".png"))).toBe(true);
    await expect(fetch(first.address)).rejects.toThrow();
    return JSON.parse(read("result.json"));
  }
  try {
    dir = info.outputPath("explore");
    await ok("open", app, "--size", "desk", "--start", "/start");
    expect((await cmd("go", other)).status).toBe(1);
    expect((await cmd("back")).stderr).toContain("Back would close the app.");
    expect((await cmd("go", "//" + new URL(other).host)).status).toBe(1);
    await ok("go", "/next");
    expect(opened()).toBe("/ document navigate\n/start document navigate\n/next document navigate\n");
    await ok("back");
    await ok("see", "--marks");
    await ok("tap", "2");
    await ok("type", "get milk");
    await ok("done", "finished");
    expect(await ended()).toMatchObject({ verdict: "unknown", backtracks: 1, coverage: { simulatedTouch: false } });
    const log = steps();
    expect(log[1].facts).toBeDefined();
    expect(log[2].address).toMatch(/\/start$/);
    expect(log[4].target).toMatchObject({ role: "textbox", name: "Reminder" });
    expect(log[5].tree).toContain("get milk");

    dir = info.outputPath("pass");
    const intro = await ok("open", app, "--walk", "G1", "--look", "dark", "--state", "quiet", "--tries-name", "t1");
    expect(intro).toContain("Increase the counter by one.");
    expect(intro).not.toMatch(/stored|oracle|negative|blocked|selector/i);
    expect((await cmd("go", "/")).status).toBe(1);
    await ok("see", "--marks");
    expect(await ok("tap", "1")).toContain("\nchanged\n");
    await ok("note", "I saw one");
    expect(await ok("done", "one")).toBe("Thank you. The walk is finished.");
    expect(await ended()).toMatchObject({ verdict: "pass", verified_by: "oracle", answer: "one", steps: 5,
      triesName: "t1", coverage: { simulatedTouch: true, assisted: true, state: "quiet", look: "dark" },
      notes: [{ text: "I saw one", picture: "private/step-3.png" }] });
    const [first, marked, tap] = steps();
    expect(first.facts).toMatchObject({ screenHeight: 844, sideways: false, axe: expect.any(Array) });
    expect(first.tree).toContain("Add one");
    expect(marked.firstChangeMs).toBeNull();
    expect(tap).toMatchObject({ before: marked.after, target: { role: "button", name: "Add one" },
      firstChangeMs: expect.any(Number), settledMs: expect.any(Number) });
    const image = fs.readFileSync(path.join(dir, tap.after));
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([390, 844]);

    dir = info.outputPath("list");
    await ok("open", app);
    expect((await cmd("pick", "Today")).stderr).toContain("No list is open.");
    await ok("see", "--marks");
    expect(await ok("tap", "3")).toContain("a list is open: Today | Last week.");
    expect(await ok("see")).toContain("a list is open: Today | Last week.");
    expect((await cmd("tap", "20", "400")).stderr).toContain("A list is open.");
    expect((await cmd("pick", "Tomorrow")).stderr).toContain("That is not on the list.");
    expect(await ok("pick", "last week")).toContain("\nchanged\n");
    await ok("tap", "20", "400");
    await ok("done", "picked");
    expect(await ended()).toMatchObject({ steps: 7 });
    expect(steps()[4].tree).toContain('option "Last week" [selected]');

    dir = info.outputPath("fail");
    await ok("open", app, "--walk", "G2");
    await ok("done", "negative");
    expect(await ended()).toMatchObject({ verdict: "fail", verified_by: "oracle" });

    dir = info.outputPath("keys");
    await ok("open", app, "--walk", "G3", "--look", "dark");
    expect((await cmd("tap", "1", "1")).status).toBe(1);
    await ok("key", "Tab");
    await ok("done", "focused");
    expect(await ended()).toMatchObject({ verdict: "pass", verified_by: "oracle", reason: "/" });

    dir = info.outputPath("giveup");
    await ok("open", app, "--walk", "G1", "--size", "desk");
    await ok("hold", "20", "400");
    await ok("drag", "20", "400", "20", "200");
    await ok("scroll", "up", "50");
    expect(saw()).toEqual(["mouse/held/20/400/20/400", "mouse/quick/20/400/20/200", "wheel/-1"]);
    await ok("giveup", "stuck");
    expect(await ended()).toMatchObject({ verdict: "fail", verified_by: "oracle", end: "giveup" });

    dir = info.outputPath("limit");
    await ok("open", app, "--walk", "G2");
    await ok("hold", "20", "400");
    await ok("drag", "20", "400", "20", "200");
    await ok("scroll", "down");
    await ok("wait", "0.1");
    await ok("tap", "20", "400");
    expect(saw()).toEqual(["touch/held/20/400/20/400", "touch/quick/20/400/20/200", "wheel/1", "touch/quick/20/400/20/400"]);
    for (let i = 7; i <= 18; i++) await ok("see");
    expect(await ok("see")).toContain("1 step left");
    expect(await ok("see")).toContain("0 steps left");
    expect(await ended()).toMatchObject({ verdict: "steps exhausted", steps: 20, unchangedTaps: 1 });

    dir = info.outputPath("minutes");
    await ok("open", app, "--walk", "G1", "--minutes", "0.05");
    await ok("hold", "20", "400");
    expect(saw()).toEqual(["touch/held/20/400/20/400"]);
    await expect.poll(() => fs.existsSync(path.join(dir, "result.json"))).toBe(true);
    await expect.poll(() => fs.existsSync(path.join(dir, "body.sock"))).toBe(false);
    expect(await ended()).toMatchObject({ verdict: "minutes exhausted", verified_by: "limit", minutes: 0.05 });

    // None of these may leave a scratch folder or an app behind.
    async function notRun(name, ...args) {
      dir = info.outputPath(name);
      const refused = await cmd("open", app, "--walk", "G1", ...args);
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain("NOT RUN");
      expect(fs.readdirSync(path.join(dir, "private"))).toEqual([]);
    }
    await notRun("no-minutes", "--minutes", "0");
    const pid = path.join(app, "pid");
    fs.writeFileSync(server, fs.readFileSync(server, "utf8").replace("nonce: UAT_NONCE", 'nonce: "wrong"') +
      "\nfs.writeFileSync(" + JSON.stringify(pid) + ", String(process.pid));");
    await notRun("wrong-nonce");
    expect(() => process.kill(Number(fs.readFileSync(pid, "utf8")), 0)).toThrow("ESRCH");
    const settings = path.join(app, "uat/settings.json");
    fs.writeFileSync(settings, fs.readFileSync(settings, "utf8").replace('["node"', '["node\\u0000"'));
    await notRun("no-start");
  } finally {
    decoy.close();
    if (dir && fs.existsSync(path.join(dir, "body.sock"))) await cmd("giveup", "test cleanup");
  }
});
