# AGENTS.md — uat-harness

A general-purpose real-browser UAT driver: point it at any URL and it clicks, taps and types for real (Playwright),
runs axe-core and writes findings a human reads: `python3 uat.py URL [--out DIR]`. Evidence-gathering, not a gate.
**Public repo**: everything tracked must be safe to publish. This is the canonical UAT home (port behaviour here,
never fork it). It does not own any repo's own Playwright suite, or CI wiring (`ci-harness`).

## Verify (run it: what CI runs)

```sh
npm ci && npx playwright install --with-deps chromium
npm run check && npm test
```

CI uses Node 22. `npm run check` is syntax only. `npm test` runs the browser-free unit tests, then the Playwright
fixtures (E01 token scoping, E02 read-only, E03 redaction, J01 and J02 journey mode). Before claiming a behaviour
change works, run the smoke test and read `report.md` (recipe: `docs/agent-reference.md`, "Commands").

## Do not touch

- Redaction stays inside the driver, before promotion; a scrub failure withholds everything (fail closed).
- Findings are never pass/fail: only a run that could not finish exits non-zero (an unreachable page, a timeout, a
  failed redaction). Read-only is the default (`UAT_READONLY`): never point it at live mutating endpoints. Journeys
  run only against a fixture the harness started, look-only.
- `@playwright/test` and `axe-core` stay in `dependencies` (consumers install this repo as a package).
- The click and navigation rules in the driver's comments: read them before editing (`docs/agent-reference.md`, "Load-bearing rules").
- `tests/unit/library-seam.test.cjs` pins the seven exports other repos' UAT commands borrow: changing one reaches them.
- Look and grid share the readiness check. A still screen with a pending reply is unmeasured.
- Run output (`uat-out/`, `runs/`) is never committed. Tracked files carry no secrets, hostnames, real ports, LAN IPs
  or absolute machine paths; examples use `http://127.0.0.1:PORT/`.

## Release and repo gates

- Deploy: none; consumers install it as a package. A merge publishes it (public repo), so check the diff first.
- Repo-specific owner gates: changing visibility, adding telemetry, or any network call beyond the target URL.
- Estate git, trailer, review-lane and owner-ask rules: `~/.agents/ONBOARDING.md` and Play-Nice `contracts/everyone/FLOOR.md`.

## Depth

File map, every command and env var, outputs, journey mode, tests and the load-bearing rules in full:
`docs/agent-reference.md`.
