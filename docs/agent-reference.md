# Agent reference — uat-harness

Reference detail split out of [`AGENTS.md`](../AGENTS.md) so that file can stay short enough for an
agent session to read in full every time. `AGENTS.md` carries the front page (test command, what not to
touch, merge, how to ask); the load-bearing rules in full and the which-file-for-which-change map are below.

## Which file to open for which change

Full inventory is the next section.

- `uat_driver.cjs`: all Playwright work (inventory, real mouse/touch/typing, axe, report). Stages,
  redacts and finalizes artifacts (fail closed). Any behaviour change.
- `lib/policy.cjs`, `lib/netpolicy.cjs`: origin-allowlist decisions (pure); Playwright glue for
  auth scoping, read-only block and WebSocket policy.
- `lib/redact.cjs`, `lib/artifacts.cjs`: in-driver redaction (plain files + ZIP entries) and
  hidden-staging finalization, both fail closed.
- `uat.py`: thin wrapper. Withholds incomplete staging, re-scans as defence in depth.
- `tests/`: browser-free unit tests; E01/E02/E03 Playwright fixtures (canary tokens only); J01/J02/J03 journey-mode fixtures.
- `uat_journey.cjs`, `lib/journey/`, `journeys/<product>/`: journey mode (Phase 1): a scripted newcomer
  walks a LOCAL fixture, look-only, and writes a plain-language report. Any journey change.
- `contracts/`, `contract-map.json`: templates, and the map from axe rules to contract clauses. Docs only.
- `tests/unit/library-seam.test.cjs`: pins the seven exports a game's own UAT command borrows (fixture server and identity check, CDP and WebSocket guards, fixture decision, finalizer, the build a runner served; see `docs/research/domain-driver-replay.md`). Changing one reaches other repos.
- `uat-out/`, `runs/`: run output (gitignored). Never commit.

## Load-bearing rules

1. **Read the driver's comments before touching click/navigation logic.** `uat_driver.cjs`
   carries two hard-won comments (the mouse-coordinate lesson and the navigation/re-inventory
   lesson) explaining the code's shape.
2. **Keep `scrollIntoViewIfNeeded()` + a fresh `boundingBox()` before each click/tap; keep
   `page.goto(url, {waitUntil:"domcontentloaded"})` as the return-to-page (never
   `page.goBack()`); re-run the element inventory fresh every iteration.** Lose any of these and every
   element after the first real navigation looks "dead" when the site is fine.
3. **Keep redaction inside the driver, before promotion.** `lib/redact.cjs` scrubs a bearer token
   from plain files and inside `trace-*.zip`; `lib/artifacts.cjs` redacts the hidden
   `<out>/.staging/` tree and only then promotes it. Traces record request headers, so the token
   is what CI would upload. A scrub failure must withhold everything (fail closed).
   `redact_artifacts()` in `uat.py` stays defence in depth, not the primary guard.
4. **Findings are never pass/fail.** Only a run that could not finish exits non-zero: an unreachable
   page, unresolvable deps, a timeout, or a failed redaction. Do not add a threshold that turns
   findings into an exit code.
5. **Read-only stays the default** (`UAT_READONLY` unset/1 aborts every non-GET HTTP request,
   blocks service workers, and drops WebSocket messages). This blocks methods/channels, not server
   mutation, so never point this at live mutating endpoints. Use `UAT_READONLY=0` only for targets
   you may mutate.
6. **`@playwright/test` and `axe-core` stay in `dependencies`, not `devDependencies`.** Consumers
   install this repo as a package (`npm install github:rylee-bee-labs/uat-harness`), and npm skips a
   dependency's devDependencies.
7. **Public-safe tracked files.** No secrets, tokens, hostnames, real ports, LAN IPs, deployment
   topology or absolute machine paths. Examples use `http://127.0.0.1:PORT/...` literally; document
   environment variables instead of paths. Never commit a run directory.
8. **Authenticated requests are policed via CDP `Fetch`, not `context.route`.** Playwright's
   route handler is NOT invoked for redirect hops (measured: a 302 to an off-origin host followed
   with the Authorization header still attached). `lib/netpolicy.cjs` uses a raw CDP
   `Fetch.requestPaused` session so the allowlist is re-checked at every hop, and an off-allowlist
   hop is failed rather than followed. Chromium-only; await the returned `attachPage(page)` before
   a page's first navigation.
9. **Journeys run only against a fixture the harness started, and are look-only.** `uat_journey.cjs`
   serves a built app on `127.0.0.1` with fictional seed data, proves it by nonce, and confines the
   browser to that origin and to reads (CDP `Fetch`, every hop; self-tested each run). The newcomer
   never presses anything that could answer, send, clear or withdraw. No flag points a journey at
   another URL; do not add one.

## Full file map

| Path | What | Open it? |
| --- | --- | --- |
| `uat_driver.cjs` | All Playwright work: dep resolution, inventory, real mouse/touch/typing, axe, report; stages artifacts, redacts tokens and finalizes (fail closed) | yes, for any behaviour change |
| `lib/policy.cjs` | Pure origin-allowlist / request decision functions (no Playwright) | when changing credential or read-only policy |
| `lib/netpolicy.cjs` | Playwright glue: per-request auth scoping, read-only block, WebSocket policy | when changing network policy |
| `lib/redact.cjs` | In-driver artifact redaction (plain files + ZIP entries), fail closed | when changing redaction |
| `lib/artifacts.cjs` | Hidden staging + redact-then-promote finalization | when changing artifact flow |
| `uat.py` | Thin wrapper: runs the driver, withholds incomplete staging, re-scans as defence in depth, prints summary | yes |
| `uat_journey.cjs` | Journey mode CLI: start fixture, choose look or a scripted keyboard newcomer, phone glance, oracle, report, finalize | yes, for any journey change |
| `lib/journey/browser.cjs` | Shared context, read-only guard and guard self-test | when changing either journey walk |
| `lib/journey/look.cjs`, `look-probe.cjs`, `look-report.cjs` | Local run and promise walk, browser measurements, comparison and public report | when changing look |
| `tests/unit/look.test.cjs`, `tests/j03-look.spec.cjs`, `tests/fixtures/look/index.html` | Comparison, privacy and one change at a time on a made-up page | when changing look |
| `lib/journey/*.cjs` | `fixture-server` (loopback app + canned API), `probes` (page measures, axe), `newcomer` (look-only press rules), `findings` (warm/cold, pure), `report` (pure + public-safety check), `source-refs` (file:line) | when changing one piece |
| `opening_night.cjs`, `lib/opening-night/*.cjs` | Opening Night: asks a frozen list of questions about one build with testers that exist, and writes one record and a draft receipt. `record` (pure: which answer counts for which question), `readers` (what a runner wrote, as answers), `receipt` (the page), `build` (which files the answer is about; a game repo's own runner borrows it) | to read a new runner, or change what counts as an answer |
| `journeys/<product>/` | A journey (`<id>.json`), its seed data (`fixture-data.cjs`), curated hard words (`jargon.json`) and what Opening Night asks (`<id>.request.json`) | to add or change a journey |
| `contract-map.json` | Maps an axe rule id to a plain-words contract clause (override with `UAT_CONTRACT_MAP`) | when mapping rules |
| `fixtures/sample.html` | The smoke-test page (undersized targets, POST button, form) | when changing the smoke test |
| `contracts/{personas,journeys,acceptance}/` | Templates + one example each | docs work only |
| `package.json` | Scripts `uat`, `check`, `test:unit`, `test:browser`, `test`; deps | rarely |
| `tests/unit/*.test.cjs` | Browser-free unit tests for the policy, netpolicy, redaction, artifact and `lib/journey/` modules (all but `probes.cjs`), the game-deck library seam, and the shape of `docs/offer-receipt.md` | when changing those decisions |
| `tests/*.spec.cjs` | Playwright acceptance fixtures: E01/E02/E03 (canary tokens only), J01 (a journey run), J02 (ways a page might escape the fixture), J03 (look) and `forms.spec.cjs` (the driver's forms pass) | when changing the guarantees |
| `.github/workflows/ci.yml` | CI: unit tests + Playwright fixtures on chromium | when changing what CI proves |
| `README.md` | Short human entry point: what this is, is it running, how to run it, where to read more | keep in sync with behaviour |
| `uat-out/`, `runs/`, `playwright-report/` | Run output (gitignored): screenshots, traces, videos, reports | to review a run; never commit |

The lockfile is committed. `npm test` runs the unit tests, then the browser fixtures. No
test skips silently.

## Commands

| Command | Defined in | Notes |
| --- | --- | --- |
| `npm run check` | `package.json` | `node --check` on the driver, the two journey commands and every `.cjs` under `lib/` and `journeys/`: syntax only, **not** the tests |
| `npm run test:unit` | `package.json` | `node --test tests/unit/*.test.cjs`: browser-free tests |
| `npm run test:browser` | `package.json` | `playwright test`: E01/E02/E03 and J01/J02/J03 fixtures (chromium) |
| `npm test` | `package.json` | unit tests then browser fixtures |
| `npm run journey -- JOURNEY.json --dist DIR [--src DIR] [--out DIR]` | `package.json` | journey mode, see below |
| `node opening_night.cjs REQUEST.json --build DIR --label TEXT --out DIR [--attempts N]` | `opening_night.cjs` | one record (`record.json`) and one draft receipt (`receipt.md`); exit 0 says the record was written, not that the build passed. A question nobody answered stays on the page as NOT RUN |
| `npm run uat -- URL OUTDIR` | `package.json` | canonical safe driver; stages + redacts even without the wrapper |
| `python3 uat.py URL [URL…] [--out DIR]` | `uat.py` | normal entry point; default out `./uat-out/<slug>-<ts>` |
| `npm install && npx playwright install chromium` | README | only if not reusing an install via `UAT_NODE_MODULES` |

`uat.py` parses nothing but `--out`: `--help` is treated as a URL (and writes a `uat-out/`
dir). Run it with no arguments to print usage.

**Smoke test (run before claiming it works):**

Install the repo's declared browser dependencies first (`npm install && npx playwright install chromium`),
then use **two terminals from this repo root** so the fixture server remains live:

```sh
# Terminal A (leave running)
python3 -m http.server PORT --bind 127.0.0.1 --directory fixtures

# Terminal B
python3 uat.py http://127.0.0.1:PORT/sample.html --out runs/smoke
```

Replace PORT with the same free local port in both commands. If you reuse
dependencies from another checkout, set `UAT_NODE_MODULES` to its *real existing
absolute path*, not a literal angle-bracket placeholder.

Expect exit 0, `findings.json` + `report.md`, undersized targets flagged (`"level": "problem"` in
`findings.json`, `PROBLEM` in `report.md`), and read-only notes (`would have sent: POST …`).

## Journey mode (Phase 1)

Human-shaped testing: a newcomer with a goal walks a product the way a person would, and the report says in
plain words whether it got there, what felt warm, and what felt cold. Spec:
`docs/superpowers/specs/2026-10-28-human-shaped-uat-design.md`. Phase 1 is the smallest slice, on purpose.

```sh
# build the product's web app first (its own repo), then:
node uat_journey.cjs journeys/project-home/quick-glance.json --dist PATH/TO/web/dist --src PATH/TO/web/src --out runs/ph
```

| Flag | Meaning |
| --- | --- |
| `--dist DIR` | The product's BUILT web app (needs `index.html`). Missing: **NOT RUN (no built app)**, exit 2. |
| `--src DIR` | Optional: the product's `web/src`, to turn findings into `file:line` references and record the revision. |
| `--out DIR` | Default `runs/<journey>-<timestamp>` (gitignored). |
| `--build-label TEXT` | Optional: names the build in the report. Without it, the report uses the `--src` revision, or says the revision was not recorded. |

What a run does, in order:

1. Starts the fixture server itself on `127.0.0.1` (a free port the OS picks) and checks its one-time nonce.
2. **Self-tests the look-only guard.** A test write and a test off-origin request must both be stopped, or the run
   is NOT RUN.
3. Walks the journey at 1280x800 with the keyboard only (a scripted newcomer; no model).
4. Checks the outcome against the seed data (the oracle).
5. Glances at a 390x844 phone with touch emulation.

Outputs under `--out`:

- `report.md` and `summary.json`: shareable, text only, and public-safety checked. A report that would print a real
  port, a machine path, a private address or a bearer token is withheld.
- `private/` (`screens/*.png`, `evidence.json`): stays on the machine.

Exit codes: `0` means the run completed (any verdict), `2` means it could not start (NOT RUN, with `-> next:`), and
`1` means the harness itself failed. Findings never set the exit code.

Phase 1 covers one product (Project Home), one journey, one scripted newcomer, one oracle, Chromium, look-only. Not
built yet:

- a model newcomer or judge, repeated trials, marks assist, personas as files
- `UAT_FIXTURE_ORIGINS` (no outside target can be named), WebKit
- `doctor`/`init`/`plan`/`explain`/`retest`, draft issues, adoption gates

The deck and oracle live under `journeys/project-home/` until they move to the product's `uat/` in a separate PR
there.

## Look

```sh
node uat_journey.cjs look FOLDER [--out DIR] [--data ROUTES.json] [--path PAGE] [--state NAME] [--main "TEXT"] [--promise FILE.json] [--against OLD_OUT_DIR]
```

Give a built folder with `index.html`. The same guarded local fixture serves the front page or
`--path`. Supply made-up responses like `{"/api/books":[]}` with `--data`. Use a public label
for `--state`. It describes the run without changing the page. Both sizes ask for reduced motion.
`--main` counts Tab presses to the text. A promise such as
`[{"see":"Shelf"},{"open":"Checked"},{"see":"Unlisted volumes"},{"back":true}]`
uses the keyboard. `open` only opens links and disclosures. A plain button could do anything, so it
needs `{"press":"Start"}`. The guard still stops every write, and the report counts them.
Each size gets up to 20 steps and 60 seconds.

Read `report.md` and `summary.json` in `runs/look-<time>` or `--out`. Keep `private/` local.
It holds `evidence.json` (with the names of controls under 24 px), first and full screenshots for both sizes and, with `--against`,
`words-that-left.md`. Compare with a separate old run. A different state, view, browser major
version, data or promise makes that comparison UNKNOWN. When a page asks for something the copy does not have, or a
script fails, that comes first under Look at: the page may be unfinished, and so may its numbers. The names are in
`evidence.json`. Blank or unloaded pages exit 2.
Look waits up to eight seconds for a stable page with no outstanding reads, excluding streams,
sockets, pings and media. A timeout on initial load exits 2 without fresh results. A timeout
after a press or back step leaves the promise NOT MEASURED. Comparisons with an unsettled
page from an older run are UNKNOWN.
Findings never change the exit code.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `UAT_NODE_MODULES` | unset | Path to an existing `node_modules` containing `@playwright/test`, `axe-core` and `adm-zip`. Resolution order: this, then `./node_modules` in this repo, then a bare `require`. Journey mode ignores it for Playwright. |
| `UAT_READONLY` | `1` (on) | `1`/unset: every non-GET HTTP request is aborted at the network layer and recorded as a `note` (`would have sent: POST /api/thing`); service workers are blocked and WebSocket messages are dropped. This blocks **HTTP methods/channels, not server mutation**: a GET endpoint with side effects still runs. The mode is stated in stderr and in the report header. `0`: real writes are allowed. |
| `UAT_CONTRACT_MAP` | `./contract-map.json` | JSON file mapping axe rule ids to plain-words contract clauses. Unmapped rules fall back to `general accessibility (no contract clause mapped for this rule)`. An explicitly-set-but-broken path is a hard stop; a missing default file just degrades. |
| `UAT_TOKEN` | unset | Optional bearer token for a walkthrough of a live, authenticated app, sent as `Authorization: Bearer …`. **Environment-only**: never written to a config, never echoed. The token is bound to an explicit scheme/host/port allowlist (see `UAT_AUTH_ORIGINS`): it is attached per-request only to the target origin, and is stripped from off-origin subresources and never sent on off-origin navigation. The driver redacts it from every artifact, **including the trace zips**, as part of finalization before the output directory is publishable. Unset means the page is visited unauthenticated. |
| `UAT_AUTH_ORIGINS` | unset | Extra approved origins for `UAT_TOKEN`, comma-separated (e.g. `https://api.example.test:8443`). Only used when `UAT_TOKEN` is set. The target URL's own origin is always included; anything not listed gets no credential. A malformed entry is a hard stop. Redirects are followed hop-by-hop with the allowlist re-checked at each hop, so an authenticated request can never be redirected off the approved origins. |
| `UAT_MAX_ELEMENTS` | `20` | Max interactive elements exercised per pass, per viewport. If the page has more, the run reports **PARTIAL COVERAGE**. |
| `UAT_TIMEOUT` | `420` | Seconds the Python wrapper waits for the driver before killing it and withholding its incomplete staging directory (fail closed). Raise for very content-heavy pages. |
| `UAT_JOURNEY_DIST`, `UAT_JOURNEY_SRC` | unset | Journey mode only: used when `--dist` or `--src` is not given. |

Deps (`@playwright/test`, `axe-core`, `adm-zip`) are declared in `package.json` and never vendored.
If `@playwright/test` does not resolve, the driver stops with the list of paths it tried and how to
fix it (`UAT_NODE_MODULES=...` or `npm install`). If only `axe-core` is missing, it warns on stderr
and skips the accessibility scan.

## What it writes

All under the `--out` directory (default `./uat-out/<slug>-<timestamp>`). Give two runs at the same time a folder each:
they would share the hidden `.staging` folder, and the one that finishes first clears it away.

| File | Contents |
| --- | --- |
| `findings.json` | Machine-readable run report: findings, counts, read-only state, coverage, artifact names |
| `report.md` | Human-readable run report: metadata table (URL, timestamp, read-only on/off, counts, coverage), `PROBLEM` and `note` findings grouped, and a "what this check does NOT prove" section |
| `desktop.png`, `mobile.png` | Full-page screenshots, both passes |
| `trace-desktop.zip`, `trace-mobile.zip` | Playwright trace. Open with `npx playwright show-trace <file>` for a step-by-step replay with DOM snapshots |
| `video-desktop/`, `video-mobile/` | Video of each pass |
| `axe-desktop.json`, `axe-mobile.json` | Raw axe-core results |

Artifacts live in `uat-out/` / `runs/` (both git-ignored). Never commit a run.

**Finalization (E03):** the driver writes everything into a hidden
`<out>/.staging/` directory first, redacts any bearer token from plain files
**and from inside the trace ZIPs**, and only then promotes the artifacts to
their real names. Only one path produces publishable artifacts, and it
always redacts. A scrub failure withholds the whole run (fail closed) and
exits non-zero. A timed-out or crashed run leaves at most
the hidden staging directory, which is not uploaded (and the Python wrapper
removes it on timeout). Do not point an artifact uploader at `.staging/`.

## Tests

```sh
npm run test:unit     # browser-free: origin-allowlist decisions, redaction, finalization
npm run test:browser  # Playwright fixtures: E01 token scoping, E02 read-only policy, E03 redaction, J01/J02 journeys
npm test              # both
```

The fixtures use obviously-fake canary tokens and disposable `127.0.0.1` servers only.
E01 runs both a desktop and an iPhone-13 context and proves an off-origin resource,
link, redirect hop and popup never receive the token while the approved origin still
authenticates. E02 proves a mutating GET still runs, service workers are blocked, and a
WebSocket write is dropped but recorded. E03 proves direct-driver, failed and timed-out
runs leave no token in plain files or trace ZIP entries and publish nothing on a scrub
failure. J01 and J02 cover journey mode: a scripted walk that sends only reads, and the ways
a page might reach off the fixture, tried against a decoy server. CI (`.github/workflows/ci.yml`) runs both
suites on every PR and every push to `main`.

## Where this fits

| Situation | Use |
| --- | --- |
| A repo with its own Playwright suite | **That suite is still the gate for that repo.** Run it (build first, every time) before saying that repo's change works. |
| Any surface with a URL and **no** dedicated suite | This driver: `python3 uat.py <url>` |
| "Does the deployed instance still make sense" | A read-only walkthrough suite with real auth, if the repo has one |
| A flow someone has clicked through once by hand | Playwright's recorder (`npx playwright codegen <url>`) turns that one walkthrough into a permanent test. Worth doing for the flows that matter most |

This driver gathers evidence; it is not a gate. Findings never fail the run, and a clean run is not
proof there is nothing left to find. Open a trace or a screenshot before calling a page done.

## Boundaries

- **Consumers:** other estate frontends, by direct package install or through `ci-harness`'s
  `reusable-uat.yml`. That workflow runs a caller-supplied command (it does not install this
  repo), exports `UAT_READONLY`, `UAT_TOKEN` and `UAT_URL`, and uploads `uat-out/` by default.
  This repo does not read `UAT_URL` (URLs are CLI args). Changing CLI args, env var names, the
  `uat-out/` default, output file names or the `findings.json` shape breaks consumers: update
  `AGENTS.md` and `README.md`, and record the companion change for `ci-harness` rather than
  editing it from here.
- **Duplicates elsewhere:** an older copy of `uat.py` / `uat_driver.cjs` lives in `hive-works`, which
  is now archived. Do not edit it from here.
- **Design brief:** the estate root's `docs/guides/agent-driven-uat.md` and decision
  `docs/decisions/uat-harness-shared-home-2026-09-28.md` (outside this repo; link, don't copy).
  They explain why agent-driven UAT means a real browser doing real interactions instead of
  synthetic clicks, and why the output is findings a human reads rather than a pass/fail bit.

## Needs Rylee's approval here

Pushing (the repo is public, so a push publishes), changing visibility, adding telemetry or any
network call beyond the target URL. General gates: the estate constitution.

## Done means

`npm run check && npm test` pass **and** the smoke test in "Commands" ran with the expected findings; for
behaviour changes, open `report.md` (and a screenshot or trace) and quote what changed. Update `AGENTS.md`
and `README.md` if env vars, outputs or commands changed.
