// Playwright glue that applies lib/policy.cjs to a browser context. Kept apart
// from the pure decisions so the latter stay unit-testable without a browser.
//
// Two implementations, one policy:
//
//  * Unauthenticated runs use context.route: it handles direct requests (abort
//    non-GET in read-only mode, allow GET) cheaply.
//
//  * Authenticated runs use a raw Chromium CDP `Fetch` session. This is the
//    only mechanism that sees REDIRECT HOPS: `context.route` invokes the handler
//    for the first request only, so a 302 from the approved origin to an
//    off-origin host was followed by the browser with the Authorization header
//    still attached (measured). CDP `Fetch.requestPaused` fires again for the
//    redirected request (with `redirectedRequestId`), so the allowlist is
//    re-evaluated at every hop and an off-allowlist hop is failed, not followed.
"use strict";

const { decideRequest, safePath, isInlineNavigation } = require("./policy.cjs");

function withoutAuthorization(headers) {
  const out = Object.assign({}, headers);
  let had = false;
  for (const key of Object.keys(out)) {
    if (key.toLowerCase() === "authorization") {
      delete out[key];
      had = true;
    }
  }
  return { headers: out, had };
}

async function installRouteRequestPolicy(context, { allowlist = [], token = "", readOnly = true, onBlock } = {}) {
  const authConfigured = !!token;
  return context.route("**/*", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = String(req.method() || "GET").toUpperCase();
    const isNavigation = typeof req.isNavigationRequest === "function" ? req.isNavigationRequest() : false;
    let decision;
    try {
      decision = decideRequest({ url, method, isNavigation, allowlist, authConfigured, readOnly });
    } catch (_) {
      return route.abort("failed");
    }
    if (decision.action === "abort") {
      if (onBlock) onBlock({ kind: "http", method, path: safePath(url), reason: decision.reason });
      return route.abort("aborted");
    }
    if (authConfigured) return route.continue(); // here only to refuse: CDP sets or strips the header
    const stripped = withoutAuthorization(req.headers());
    if (stripped.had) return route.continue({ headers: stripped.headers });
    return route.continue();
  });
}

function cdpHeaderList(headers) {
  return Object.entries(headers).map(([name, value]) => ({ name, value: String(value) }));
}

// Spec 10.1: a popup that tries to leave the fixture is CLOSED, not left on an
// error page. Only a page with an opener is a popup; the run's own page (and a
// page a test made with newPage()) has none and must stay open.
async function closeBlockedPopup(page) {
  if (!page || typeof page.opener !== "function") return;
  try {
    const opener = await page.opener();
    if (opener && typeof page.close === "function") await page.close();
  } catch (_) { /* best effort: the request is already failed */ }
}

async function installCdpRequestPolicy(context, { allowlist = [], token = "", readOnly = true, onBlock, decide } = {}) {
  const authConfigured = !!token;

  async function handlePaused(cdp, ev, page) {
    const url = ev.request.url;
    const method = String(ev.request.method || "GET").toUpperCase();
    const isNavigation = ev.resourceType === "Document";
    let decision;
    try {
      // `decide` (optional) swaps the decision, e.g. the journey's fixture-bound rule; the plumbing stays shared.
      decision = decide
        ? Object.assign({ credential: false }, decide({ url, method, isNavigation }))
        : decideRequest({ url, method, isNavigation, allowlist, authConfigured, readOnly });
    } catch (_) {
      return cdp.send("Fetch.failRequest", { requestId: ev.requestId, errorReason: "Failed" }).catch(() => {});
    }
    // A top-level data:/blob: document is not the fixture (it has no origin the
    // fixture can be), so refuse it even when a custom `decide` hook was not
    // handed `isNavigation`. Inline subresources keep working.
    if (isInlineNavigation(url, isNavigation)) {
      decision = { action: "abort", reason: "inline scheme cannot be a top-level document" };
    }
    if (decision.action === "abort") {
      if (onBlock) onBlock({ kind: "http", method, path: safePath(url), reason: decision.reason });
      const failed = cdp.send("Fetch.failRequest", { requestId: ev.requestId, errorReason: "Aborted" }).catch(() => {});
      if (isNavigation) await closeBlockedPopup(page);
      return failed;
    }
    const { headers } = withoutAuthorization(ev.request.headers);
    if (decision.credential) headers["Authorization"] = `Bearer ${token}`;
    try {
      await cdp.send("Fetch.continueRequest", { requestId: ev.requestId, headers: cdpHeaderList(headers) });
    } catch (_) {
      // Never leave a request hanging: fall back to continuing untouched. The
      // request then carries no injected token, so this cannot leak one.
      await cdp.send("Fetch.continueRequest", { requestId: ev.requestId }).catch(() => {});
    }
  }

  // Must be awaited before the page's first navigation: Fetch interception only
  // sees requests issued after Fetch.enable. `context.on("page")` covers popups
  // best-effort; an unintercepted request simply carries no injected token.
  const attachments = new WeakMap();

  async function attachPage(page) {
    if (attachments.has(page)) return attachments.get(page);
    const pending = (async () => {
      const cdp = await context.newCDPSession(page);
      let chain = Promise.resolve();
      cdp.on("Fetch.requestPaused", (ev) => {
        chain = chain.then(() => handlePaused(cdp, ev, page)).catch(() => {});
      });
      await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
    })();
    attachments.set(page, pending);
    return pending;
  }

  context.on("page", (page) => { attachPage(page).catch(() => {}); });
  for (const page of context.pages()) await attachPage(page);
  return { attachPage };
}

// Public entry: pick the mechanism that can enforce the policy correctly.
// Attach every page with the returned `attachPage` BEFORE its first navigation.
async function installRequestPolicy(context, options = {}) {
  // A popup can send before CDP attaches. Only CDP can safely add a token across redirects.
  await installRouteRequestPolicy(context, options);
  if (options.token) return installCdpRequestPolicy(context, options);
  return { attachPage: async () => {} };
}

// E02: WebSockets are not covered by context routing. In read-only mode this
// intercepts the handshake and never connects to the real server (no
// `connectToServer()`), so every page->server message is captured and dropped
// -- a write can be recorded but never forwarded. When read-only is off the
// route is not installed at all and WebSockets behave normally.
async function installWebSocketPolicy(context, { readOnly = true, onBlock } = {}) {
  if (!readOnly) return;
  return context.routeWebSocket("**/*", (ws) => {
    const path = safePath(ws.url());
    ws.onMessage((message) => {
      const bytes = Buffer.isBuffer(message) ? message.length : Buffer.byteLength(String(message));
      if (onBlock) onBlock({ kind: "websocket", method: "WS", path, bytes });
    });
  });
}

// A journey's whole guard, for one context bound to one fixture. CDP Fetch re-checks every hop on an attached page, but
// a popup can send its first request before it can be attached (tests/j02-escape.spec.cjs shows window.open and
// target=_blank reaching a decoy with CDP alone). context.route sees those first requests, so both are on: route for
// anything started before CDP attaches, CDP for redirect hops. A page that ends up off the fixture is closed.
async function installJourneyGuard(context, { decide, fixtureOrigin, onBlock } = {}) {
  const attached = new WeakSet(); // the run's own pages, never a popup
  const frameOf = (req) => { try { return req.frame(); } catch (_) { return null; } }; // a popup's first request has none yet
  const pageOf = (req) => frameOf(req)?.page();
  const moves = new WeakMap(); // frame -> redirects in a row; popups open side by side do not share it
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = req.url();
    const method = String(req.method() || "GET").toUpperCase();
    let decision;
    // isNavigation tells the rule whether this request is a top-level document: the rule refuses an inline
    // data:/blob: document but allows the same scheme as a subresource, so it cannot answer without this flag.
    try { decision = decide({ url, method, isNavigation: req.isNavigationRequest() }); } catch (_) { return route.abort("failed"); }
    if (decision.action === "abort") {
      if (onBlock) onBlock({ kind: "http", method, path: safePath(url), reason: decision.reason });
      return route.abort("aborted");
    }
    if (!req.isNavigationRequest()) return route.continue();
    // A navigation's redirect is checked here too, because a popup's first hop can beat CDP as well.
    // Fetching it here loses the browser's marks. Apps go by the two that say "somebody opened this page". Which site
    // asked, and whether a person did (sec-fetch-site and -user), can't be told here, so both stay away, as in an old browser.
    const headers = { ...req.headers(), "sec-fetch-dest": frameOf(req)?.parentFrame?.() ? "iframe" : "document", "sec-fetch-mode": "navigate" };
    return route.fetch({ maxRedirects: 0, headers }).then(async (res) => {
      try {
        const location = res.status() >= 300 && res.status() < 400 ? res.headers().location : "";
        const frame = frameOf(req);
        if (!location) { moves.delete(frame); return await route.fulfill({ response: res }); }
        const next = new URL(location, url).href;
        // The hop of a navigation is a navigation too, so the rule is told the same thing about it.
        const hop = decide({ url: next, method: "GET", isNavigation: true });
        if (hop.action === "abort") {
          if (onBlock) onBlock({ kind: "http", method: "GET", path: safePath(next), reason: hop.reason });
          return await route.abort("aborted").then(() => closeBlockedPopup(pageOf(req)));
        }
        // The browser follows a redirect without asking here again. CDP sees each hop only on a page attached before its
        // first request. Any other gets an empty page that moves on, so its next hop is a new request, checked here.
        if (attached.has(pageOf(req))) return await route.fulfill({ response: res });
        const count = (moves.get(frame) || 0) + 1;
        if (count > 20) { moves.delete(frame); return await route.abort("failed"); } // where a browser stops following too
        if (frame) moves.set(frame, count);
        return await route.fulfill({ headers: { refresh: `0;url=${next}` } });
      } finally {
        // Release after Playwright finishes reading res; ignore dispose errors so good answers and earlier errors stand.
        if (typeof res?.dispose === "function") try { await res.dispose(); } catch (_) {}
      }
    }).catch(() => route.abort("failed").catch(() => {}));
  });
  // Service workers are blocked by the context option. A shared worker has no such option and no route or CDP session
  // here, so it reached a decoy in J02: journeys run without it.
  await context.addInitScript("delete globalThis.SharedWorker;");
  const policy = await installCdpRequestPolicy(context, { onBlock, decide });
  await installWebSocketPolicy(context, { readOnly: true, onBlock });
  context.on("page", (page) => {
    const closeIfAway = () => {
      const url = page.url();
      if (!url || url === "about:blank" || url.startsWith(`${fixtureOrigin}/`)) return;
      if (onBlock) onBlock({ kind: "page", method: "OPEN", path: safePath(url), reason: "fixture: closed a page off the fixture" });
      page.close().catch(() => {});
    };
    page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) closeIfAway(); });
    closeIfAway();
  });
  return { attachPage: async (page) => { await policy.attachPage(page); attached.add(page); } };
}

module.exports = { installRequestPolicy, installWebSocketPolicy, installRouteRequestPolicy, installCdpRequestPolicy, installJourneyGuard };
