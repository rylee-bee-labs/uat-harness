"use strict";

const { randomUUID } = require("crypto");

const { decideFixtureRequest } = require("../policy.cjs");
const { installJourneyGuard } = require("../netpolicy.cjs");

class NotRun extends Error {}

function journeyBrowser(browser, origin, motion, { blocked, consoleErrors = [], pageErrors = [] }) {
  async function newContext(viewport, touch) {
    const ctx = await browser.newContext({
      viewport, deviceScaleFactor: 1, serviceWorkers: "block", reducedMotion: motion === "reduce" ? "reduce" : "no-preference",
      isMobile: !!touch, hasTouch: !!touch,
    });
    const policy = await installJourneyGuard(ctx, {
      fixtureOrigin: origin,
      onBlock: (b) => blocked.push(b),
      decide: ({ url, method, isNavigation }) => decideFixtureRequest({ url, method, isNavigation, fixtureOrigin: origin, allowWrites: false }),
    });
    const page = await ctx.newPage();
    await policy.attachPage(page);
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });
    page.on("pageerror", (e) => pageErrors.push(String(e.message || e).slice(0, 160)));
    return { ctx, page };
  }
  // Prove the look-only guard is armed in THIS run before anything else happens: a test write and a test
  // request to another address must both be stopped in the browser. Fail closed if either gets out.
  async function guardSelfTest(page) {
    const other = new URL(origin);
    other.port = "9";
    const own = [origin, other.origin].map((origin) => `${origin}/uat-guard-canary-${randomUUID()}`);
    const r = await page.evaluate(async ([post, off]) => {
      const out = {};
      try { await fetch(post, { method: "POST", body: "{}" }); out.post = "sent"; } catch (_) { out.post = "blocked"; }
      try { await fetch(off); out.off = "sent"; } catch (_) { out.off = "blocked"; }
      return out;
    }, own);
    // The test's own two blocks are not the walk's; whatever the page tried meanwhile is, even under a like name.
    const at = own.map((url) => blocked.findIndex((b) => b.path === url));
    for (const i of at.filter((i) => i >= 0).sort((a, b) => b - a)) blocked.splice(i, 1);
    if (r.post !== "blocked" || r.off !== "blocked" || at.includes(-1)) {
      throw new NotRun("NOT RUN (look-only guard not armed): the browser did not stop a test write. -> next: report this as a harness bug");
    }
    return { armed: true };
  }
  return { newContext, guardSelfTest };
}

module.exports = { journeyBrowser, NotRun };
