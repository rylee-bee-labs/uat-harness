// Browser-free tests for the Playwright glue in lib/netpolicy.cjs: the cases a
// browser would otherwise be needed to see (a popup, a redirect hop, an inline
// document) are replayed as the CDP events the glue handles.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { installCdpRequestPolicy, installJourneyGuard } = require("../../lib/netpolicy.cjs");
const { decideFixtureRequest } = require("../../lib/policy.cjs");

const O = "http://127.0.0.1:8790";
const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

// A fake page + CDP session: enough of both for installCdpRequestPolicy, and a
// `sent` log so a test can see exactly which protocol call answered a request.
function harness(options = {}) {
  const sent = [];
  const blocked = [];
  const handlers = {};
  const cdp = {
    on: (name, fn) => { handlers[name] = fn; },
    send: async (method, params) => { sent.push({ method, params }); },
  };
  const context = {
    pages: () => [],
    on: () => {},
    newCDPSession: async () => cdp,
  };
  const ready = installCdpRequestPolicy(context, {
    onBlock: (b) => blocked.push(b),
    // Unlike uat_journey.cjs, whose hook forwards isNavigation, this hook drops it on purpose: the
    // inline-document backstop in lib/netpolicy.cjs must hold even when the rule is never told.
    decide: ({ url, method }) => decideFixtureRequest({ url, method, fixtureOrigin: O, allowWrites: false }),
    ...options,
  });
  return { sent, blocked, handlers, ready };
}

function fakePage({ opener = null, closed = () => {} } = {}) {
  return {
    opener: async () => opener,
    close: async () => { closed(); },
  };
}

function pause(handlers, ev) {
  handlers["Fetch.requestPaused"]({
    requestId: ev.id,
    resourceType: ev.resourceType || "Document",
    redirectedRequestId: ev.redirectedRequestId,
    request: { url: ev.url, method: ev.method || "GET", headers: ev.headers || {} },
  });
}

const sentFor = (sent, method, id) => sent.some((s) => s.method === method && s.params.requestId === id);

test("popup: a main-frame navigation off the fixture is refused AND the popup is closed", async () => {
  const h = harness();
  const policy = await h.ready;
  let closed = false;
  const popup = fakePage({ opener: {}, closed: () => { closed = true; } });
  await policy.attachPage(popup);

  pause(h.handlers, { id: "p1", url: "http://evil.test/away" });
  await tick();

  assert.ok(sentFor(h.sent, "Fetch.failRequest", "p1"), "the off-origin popup navigation is failed");
  assert.equal(closed, true, "the popup is closed, not left sitting on an error page");
  assert.deepEqual(h.blocked.map((b) => [b.kind, b.method]), [["http", "GET"]]);
});

test("popup: the run's own page (no opener) is never closed when a navigation is refused", async () => {
  const h = harness();
  const policy = await h.ready;
  let closed = false;
  const page = fakePage({ opener: null, closed: () => { closed = true; } });
  await policy.attachPage(page);

  pause(h.handlers, { id: "m1", url: "http://evil.test/away" });
  await tick();

  assert.ok(sentFor(h.sent, "Fetch.failRequest", "m1"));
  assert.equal(closed, false, "the run's own page stays open so the run can carry on");
});

test("redirect: an allowed origin that 302s off-origin is not followed into that origin", async () => {
  const h = harness();
  const policy = await h.ready;
  let closed = false;
  const popup = fakePage({ opener: {}, closed: () => { closed = true; } });
  await policy.attachPage(popup);

  // First hop: the fixture answers 302.
  pause(h.handlers, { id: "r1", url: `${O}/start` });
  await tick();
  assert.ok(sentFor(h.sent, "Fetch.continueRequest", "r1"), "the approved first request is continued");

  // Second hop: Chrome pauses the redirect target as a new paused request.
  pause(h.handlers, { id: "r2", url: "http://evil.test/landing", redirectedRequestId: "r1" });
  await tick();

  assert.ok(sentFor(h.sent, "Fetch.failRequest", "r2"), "the off-origin hop is failed, not followed");
  assert.ok(!sentFor(h.sent, "Fetch.continueRequest", "r2"), "the off-origin hop is never continued");
  assert.equal(closed, true, "a popup that tried to leave is closed");
});

test("inline: a top-level data:/blob: document is refused even when the decide hook drops isNavigation", async () => {
  for (const url of ["data:text/html,<script>alert(1)</script>", `blob:${O}/abc`]) {
    const h = harness();
    const policy = await h.ready;
    await policy.attachPage(fakePage());

    pause(h.handlers, { id: "d1", url, resourceType: "Document" });
    await tick();

    assert.ok(sentFor(h.sent, "Fetch.failRequest", "d1"), `${url} must be failed as a top-level document`);
    assert.ok(!sentFor(h.sent, "Fetch.continueRequest", "d1"), `${url} must not be continued`);
  }
});

test("inline: a data: image subresource is still allowed (only top-level documents are refused)", async () => {
  const h = harness();
  const policy = await h.ready;
  await policy.attachPage(fakePage());

  pause(h.handlers, { id: "i1", url: "data:image/png;base64,AA", resourceType: "Image" });
  await tick();

  assert.ok(sentFor(h.sent, "Fetch.continueRequest", "i1"), "an inline image is not a document and still loads");
});

test("token mode: the page's own Authorization header never leaves the approved origin, nor rides beside the token", async () => {
  const h = harness({ decide: undefined, token: "TOKEN", allowlist: [O] });
  const policy = await h.ready;
  await policy.attachPage(fakePage());

  const headers = { authorization: "Bearer page", accept: "*/*" };
  pause(h.handlers, { id: "off", url: "http://other.test/api", resourceType: "Fetch", headers });
  pause(h.handlers, { id: "own", url: `${O}/api`, resourceType: "Fetch", headers });
  await tick();

  const sentHeaders = (id) => h.sent.find((s) => s.params?.requestId === id).params.headers;
  assert.deepEqual(sentHeaders("off"), [{ name: "accept", value: "*/*" }]);
  assert.deepEqual(sentHeaders("own"), [{ name: "accept", value: "*/*" }, { name: "Authorization", value: "Bearer TOKEN" }]);
});

// A journey's guard, without a browser: a fake context that records the route handler, and a fake route
// that answers it. This is where the guard's own decisions are seen, not a page's.
function journeyContext() {
  const routes = [];
  return {
    routes,
    route: (pattern, handler) => routes.push({ pattern, handler }),
    routeWebSocket: () => {},
    addInitScript: async () => {},
    pages: () => [],
    on: () => {},
    newCDPSession: async () => ({ on: () => {}, send: async () => {} }),
  };
}

function fakeRoute({ url, method = "GET", isNavigation = false, status = 200, location = "", frame = null }) {
  const calls = [];
  return {
    calls,
    request: () => ({
      url: () => url,
      method: () => method,
      isNavigationRequest: () => isNavigation,
      headers: () => ({}),
      frame: () => frame,
    }),
    continue: async () => { calls.push("continue"); },
    abort: async () => { calls.push("abort"); },
    fetch: async () => {
      calls.push("fetch");
      return { status: () => status, headers: () => (location ? { location } : {}) };
    },
    fulfill: async () => { calls.push("fulfill"); },
  };
}

test("journey guard: the rule is told which requests are navigations", async () => {
  const seen = [];
  const context = journeyContext();
  await installJourneyGuard(context, {
    fixtureOrigin: O,
    decide: ({ url, method, isNavigation }) => { seen.push({ url, method, isNavigation }); return { action: "continue" }; },
  });
  const handler = context.routes[0].handler;

  await handler(fakeRoute({ url: `${O}/`, isNavigation: true }));
  await handler(fakeRoute({ url: `${O}/app.js`, isNavigation: false }));

  assert.deepEqual(seen.map((s) => s.isNavigation), [true, false], "the rule is told a document from a subresource");
});

test("journey guard: the redirect hop of a navigation is decided as a navigation", async () => {
  const seen = [];
  const context = journeyContext();
  await installJourneyGuard(context, {
    fixtureOrigin: O,
    decide: ({ url, method, isNavigation }) => { seen.push({ url, method, isNavigation }); return { action: "continue" }; },
  });

  await context.routes[0].handler(fakeRoute({ url: `${O}/start`, isNavigation: true, status: 302, location: `${O}/landed` }));

  const hop = seen[seen.length - 1];
  assert.equal(hop.url, `${O}/landed`, "the hop is the redirect target");
  assert.equal(hop.isNavigation, true, "the hop of a navigation is a navigation too");
});

test("journey guard: a popup sent round in circles is stopped, and one beside it is not", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });
  const [first, second] = [0, 1].map(() => ({ page: () => ({}) }));
  const go = async (frame, status = 302) => {
    const route = fakeRoute({ url: `${O}/round`, isNavigation: true, status, location: status === 302 ? "/round" : "", frame });
    await context.routes[0].handler(route);
    return route.calls[1];
  };
  const took = [];
  for (let i = 0; i < 20; i++) took.push(await go(first), await go(second));
  assert.deepEqual(took, Array(40).fill("fulfill"));

  assert.equal(await go(second, 200), "fulfill", "the second one lands");
  assert.equal(await go(first), "abort", "which does not start the first one's count again");
  assert.equal(await go(second), "fulfill", "and the second may be redirected afresh");
  assert.equal(await go(first), "fulfill", "as may the first, once it was stopped");
});

test("journey guard: a top-level inline document is refused when the rule is told it is a navigation", async () => {
  const context = journeyContext();
  const blocked = [];
  await installJourneyGuard(context, {
    fixtureOrigin: O,
    onBlock: (b) => blocked.push(b),
    decide: ({ url, method, isNavigation }) => decideFixtureRequest({ url, method, isNavigation, fixtureOrigin: O, allowWrites: false }),
  });

  const route = fakeRoute({ url: "data:text/html,<script>alert(1)</script>", isNavigation: true });
  await context.routes[0].handler(route);

  assert.ok(route.calls.includes("abort"), "the inline document is refused, not loaded");
  assert.equal(blocked.length, 1, "the refusal is recorded");
});

// uat_journey.cjs cannot be imported (it runs its journey on load), so its own hook is pinned by its text.
// The whitespace is stripped first, so reformatting the file cannot break this check; the guard's side of the
// contract is proved for real above.
test("journey: uat_journey.cjs hands the fixture rule the navigation flag", () => {
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(path.resolve(__dirname, "..", "..", "uat_journey.cjs"), "utf8").replace(/\s+/g, "");
  assert.ok(
    src.includes("decide:({url,method,isNavigation})=>decideFixtureRequest({url,method,isNavigation,"),
    "uat_journey.cjs must pass isNavigation to decideFixtureRequest"
  );
});

function trackedRoute({
  url,
  method = "GET",
  isNavigation = true,
  status = 200,
  location = "",
  frame = null,
  fetchError = null,
  fulfillError = null,
  disposeError = null,
} = {}) {
  const events = [];
  const fulfilledWith = [];
  let disposes = 0;
  const response = {
    status: () => status,
    headers: () => (location ? { location } : {}),
    dispose: async () => {
      disposes += 1;
      events.push("dispose");
      if (disposeError) throw disposeError;
    },
  };
  return {
    events,
    fulfilledWith,
    disposes: () => disposes,
    request: () => ({
      url: () => url,
      method: () => method,
      isNavigationRequest: () => isNavigation,
      headers: () => ({}),
      frame: () => frame,
    }),
    continue: async () => { events.push("continue"); },
    abort: async (reason) => {
      events.push(`abort:${reason}:start`);
      await Promise.resolve();
      events.push(`abort:${reason}:end`);
    },
    fetch: async () => {
      events.push("fetch");
      if (fetchError) throw fetchError;
      return response;
    },
    fulfill: async (opts) => {
      fulfilledWith.push(opts);
      events.push("fulfill:start");
      await Promise.resolve();
      events.push("fulfill:end");
      if (fulfillError) throw fulfillError;
    },
  };
}

test("journey guard: plain fulfil disposes the fetched response once, after fulfil settles", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });

  const route = trackedRoute({ url: `${O}/page`, status: 200 });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.ok(route.fulfilledWith[0].response);
  assert.deepEqual(route.events, ["fetch", "fulfill:start", "fulfill:end", "dispose"]);
});

test("journey guard: refused redirect hop disposes the fetched response once, after abort settles", async () => {
  const context = journeyContext();
  const blocked = [];
  await installJourneyGuard(context, {
    fixtureOrigin: O,
    onBlock: (b) => blocked.push(b),
    decide: ({ url }) => (url === `${O}/start` ? { action: "continue" } : { action: "abort", reason: "off fixture" }),
  });

  const route = trackedRoute({ url: `${O}/start`, status: 302, location: "http://evil.test/away" });
  const popup = fakePage({ opener: {}, closed: () => route.events.push("popup:close") });
  route.request = () => ({
    url: () => `${O}/start`,
    method: () => "GET",
    isNavigationRequest: () => true,
    headers: () => ({}),
    frame: () => ({ page: () => popup }),
  });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.equal(blocked.length, 1);
  assert.deepEqual(route.events, ["fetch", "abort:aborted:start", "abort:aborted:end", "popup:close", "dispose"]);
});

test("journey guard: attached page redirect disposes the fetched response once, after fulfil settles", async () => {
  const context = journeyContext();
  const policy = await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });
  const page = fakePage();
  await policy.attachPage(page);

  const route = trackedRoute({ url: `${O}/start`, status: 302, location: `${O}/next`, frame: { page: () => page } });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.ok(route.fulfilledWith[0].response);
  assert.deepEqual(route.events, ["fetch", "fulfill:start", "fulfill:end", "dispose"]);
});

test("journey guard: twenty-hop limit disposes every fetched response once, after abort settles", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });
  const frame = { page: () => ({}) };

  for (let i = 0; i < 20; i++) {
    const hop = trackedRoute({ url: `${O}/round`, status: 302, location: "/round", frame });
    await context.routes[0].handler(hop);
    assert.equal(hop.disposes(), 1);
    assert.deepEqual(hop.events, ["fetch", "fulfill:start", "fulfill:end", "dispose"]);
  }

  const stopped = trackedRoute({ url: `${O}/round`, status: 302, location: "/round", frame });
  await context.routes[0].handler(stopped);

  assert.equal(stopped.disposes(), 1);
  assert.deepEqual(stopped.events, ["fetch", "abort:failed:start", "abort:failed:end", "dispose"]);
});

test("journey guard: refresh redirect disposes the fetched response once, after fulfil settles", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });

  const route = trackedRoute({ url: `${O}/start`, status: 302, location: `${O}/next`, frame: { page: () => ({}) } });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.equal(route.fulfilledWith[0].headers.refresh, `0;url=${O}/next`);
  assert.deepEqual(route.events, ["fetch", "fulfill:start", "fulfill:end", "dispose"]);
});

test("journey guard: error while handling fetched response disposes it once and aborts", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, {
    fixtureOrigin: O,
    decide: ({ url }) => {
      if (url === `${O}/start`) return { action: "continue" };
      throw new Error("boom");
    },
  });

  const route = trackedRoute({ url: `${O}/start`, status: 302, location: `${O}/next` });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.deepEqual(route.events, ["fetch", "dispose", "abort:failed:start", "abort:failed:end"]);
});

test("journey guard: fetch failure has nothing to dispose and aborts", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });

  const route = trackedRoute({ url: `${O}/page`, fetchError: new Error("fetch failed") });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 0);
  assert.deepEqual(route.events, ["fetch", "abort:failed:start", "abort:failed:end"]);
});

test("journey guard: fulfil rejection disposes the fetched response once, then aborts", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });

  const route = trackedRoute({ url: `${O}/page`, status: 200, fulfillError: new Error("fulfill failed") });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.deepEqual(route.events, ["fetch", "fulfill:start", "fulfill:end", "dispose", "abort:failed:start", "abort:failed:end"]);
});

test("journey guard: dispose rejection does not turn a good answer into an abort", async () => {
  const context = journeyContext();
  await installJourneyGuard(context, { fixtureOrigin: O, decide: () => ({ action: "continue" }) });

  const route = trackedRoute({ url: `${O}/page`, status: 200, disposeError: new Error("dispose failed") });
  await context.routes[0].handler(route);

  assert.equal(route.disposes(), 1);
  assert.deepEqual(route.events, ["fetch", "fulfill:start", "fulfill:end", "dispose"]);
});
