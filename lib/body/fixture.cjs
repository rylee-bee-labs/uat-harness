"use strict";
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { promisify } = require("node:util");
const { verifyIdentity } = require("../journey/fixture-server.cjs");
const { installJourneyGuard } = require("../netpolicy.cjs");
const { decideFixtureRequest, safePath } = require("../policy.cjs");

async function fixture(app, config, state, onExit) {
  const { start, fixture_id: fixtureId } = config;
  if (!fixtureId || !Array.isArray(start) || !start.length || !config.states.includes(state)) throw Error("Invalid settings");
  const server = net.createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = String(server.address().port);
  const origin = "http://127.0.0.1:" + port;
  const nonce = randomUUID();
  const dir = fs.mkdtempSync(path.resolve("private/state-"));
  const env = { ...process.env, UAT_STATE: state, UAT_STATE_DIR: dir };
  delete env.UAT_TOKEN;
  delete env.UAT_RUN;
  await once(server.close(), "close");
  let child;
  try {
    child = spawn(start[0], start.slice(1), { cwd: app, detached: true, stdio: "ignore",
      env: { ...env, UAT_PORT: port, UAT_NONCE: nonce } });
  } catch (e) {
    fs.rmSync(dir, { recursive: true });
    throw e;
  }
  child.once("error", onExit);
  child.once("exit", onExit);

  async function ready() {
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
      const response = await fetch(origin + "/.well-known/uat-fixture", {
        redirect: "manual", signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      }).catch(() => null);
      if (response?.ok) {
        if (verifyIdentity(await response.text(), { fixtureId, nonce }).ok) return;
        throw Error("Wrong fixture");
      }
      await response?.body?.cancel();
      await sleep(150);
    }
    throw Error("Fixture unavailable");
  }

  async function verify(goal, answer, ending) {
    if (!goal.oracle) return { verdict: "unknown", verified_by: null, reason: "No oracle", outcome: goal.outcome };
    try {
      const { stdout } = await promisify(execFile)(path.join(app, "uat/oracles", goal.oracle), [], {
        cwd: app, timeout: 10000, killSignal: "SIGKILL",
        env: { ...env, UAT_ORIGIN: origin, UAT_ANSWER: answer, UAT_PAGE: JSON.stringify(ending) },
      });
      const [, verdict, reason] = stdout.trim().match(/^(pass|fail|unknown|read):[ \t]*(.+)$/);
      if (verdict === "read") return { verdict: "unknown", reason: "Waiting for a reader", verified_by: null, oracle: goal.oracle, goal: goal.text, outcome: goal.outcome, record: reason };
      return { verdict, reason, verified_by: "oracle", oracle: goal.oracle };
    } catch {
      return { verdict: "unknown", verified_by: "oracle", oracle: goal.oracle, reason: "Oracle unavailable or invalid reply" };
    }
  }

  async function stop() {
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGTERM");
        const end = Date.now() + 5000;
        while (Date.now() < end) {
          await sleep(50);
          process.kill(-child.pid, 0);
        }
        process.kill(-child.pid, "SIGKILL");
      } catch (e) { if (e.code !== "ESRCH") throw e; }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { origin, ready, verify, stop };
}

async function guardedPage(browser, origin, size, look, events) {
  const { width, height, touch } = size;
  const localStorage = Object.entries(look?.storage || {}).map(([name, value]) => ({ name, value: String(value) }));
  const ctx = await browser.newContext({
    viewport: { width, height }, hasTouch: !!touch, deviceScaleFactor: 1, serviceWorkers: "block",
    storageState: { cookies: [], origins: [{ origin, localStorage }] },
  });
  const guard = await installJourneyGuard(ctx, {
    fixtureOrigin: origin, onBlock: b => events.refused.push(b),
    decide: request => decideFixtureRequest({ ...request, fixtureOrigin: origin, allowWrites: true }),
  });
  const page = await ctx.newPage();
  await guard.attachPage(page);
  // A network failure alone doesn't prove the guard intervened.
  const other = new URL("/uat-guard-canary-" + randomUUID(), origin);
  other.port = "9";
  const stopped = await page.evaluate(url => fetch(url).then(() => false, () => true), other.href);
  if (!stopped || !events.refused.some(b => b.path === other.href)) throw Error("Guard not armed");
  events.refused.length = 0;
  ctx.on("weberror", e => events.errors.push(e.error().message));
  ctx.on("requestfailed", r => events.failed.push({ path: safePath(r.url()), error: r.failure()?.errorText }));
  ctx.on("response", r => {
    if (r.status() >= 400) events.failed.push({ path: safePath(r.url()), status: r.status() });
  });
  page.setDefaultTimeout(10000);
  return page;
}

module.exports = { fixture, guardedPage };
