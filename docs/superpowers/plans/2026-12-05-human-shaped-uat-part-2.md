# Human-shaped UAT, part 2: proof before an offer, a tested tester, three pilots

> Status: Current (2026-12-05): the owner chose "Start with the note" (O1 guidance, O2 Phase B after the first
> pilot, O3 the model newcomer stays parked); task A1 lands with this plan. It extends the approved design
> (`docs/superpowers/specs/2026-10-28-human-shaped-uat-design.md`) and reconciles its Phase 1 plan
> (`docs/archive/superpowers/plans/2026-10-28-journey-phase1.md`). Reviewed by the estate's plan council on
> 2026-12-05 (five lenses on five model families, then an independent council) and by three perspective reviewers;
> their confirmed gaps are folded in once, and the record is `2026-12-05-human-shaped-uat-part-2.council.md` beside
> this plan.
> Nothing else is built or authorized here: no spend, no gate change, no deploy, no new repo, mission or standing
> lane.

## Recommendation (short)

Start with **proof before an offer**: before an agent asks the owner to look at a screen or a playable build, it
attaches a one-page receipt saying what was checked on that exact build, by what, and what was not. The checks
already exist; the receipt makes them part of the offer. Try it by hand on the next three offers, with no new tool
and no enforcement. Measure the testers on planted defects next, only if the owner wants the numbers now. Keep the
model newcomer parked, as the owner decided on 2026-11-04.

**Why a second document and not a section of the Phase 1 plan.** That plan is a model-driven build (deck, persona,
settings, body, model client, player, verifier, trial loop) that was never built and whose model half was tried and
parked (below). This plan starts somewhere else: the process step where an agent offers work to the owner. It drops
no approved design decision; section 6 says which ones it defers and why.

**Older plans this one builds on:**
- The design (2026-10-28, owner-approved). Still current, every decision in it included.
- Its Phase 1 plan. PR #46 (b965c0f8) built a smaller slice than the plan: a scripted, look-only newcomer on one
  Project Home journey. Tasks 2, 3, 10 and 11 are done in substance; 4 and 9 in part; 1, 5, 6, 7, 8 and 13 not done.
  **The design's Phase 1 acceptance (a model newcomer, three goals, three trials) remains unmet** while the model
  line is parked.
- A four-gate model plan (2026-11-04, kept outside this repo; its council was Codex, MiniMax, GLM and Kimi). Gate 0,
  the leak tests, landed as #60 to #63. Gate 1, a local vision-model player on the demo fixture, did not pass: the
  best of five small local models reached the goal in 1 of 3 fresh trials, a bigger model did no better, and the
  scripted run passed every time. The likely fault was the harness's two-step answer format, unproven. The owner
  parked the line on 2026-11-04: the scripted run plus the owner's own walkthrough stay the approach. Gates 2 and 3
  never started. The player is on an unpushed local branch.
- The estate decision of 2026-10-30 (decision 29, quoted in `docs/research/domain-driver-replay.md`): every game and
  product gets an agent player inside its UAT cycle; a game owns its adapter and tapes under `uat/`; this repo stays
  the canonical UAT home and lends six exports; a verdict has separate rows (legality, solvability with `sees`,
  usability, accessibility, performance, save and reload, physical device), and a physical device is UNKNOWN until a
  person checks it.
- `docs/research/domain-driver-replay.md`: no generic domain-driver runtime API; the product owns rules, oracles and
  tapes; this repo owns the guarded real browser and the evidence; extract only wiring a second consumer repeats.

## 1. What went wrong, in evidence

| Case (2026-11 to 12) | What a person met | Kind | Did an existing tool catch it? |
|---|---|---|---|
| Project Home "Threadways" mockup 2 | Filter chips and a key at 40 px and two links at 32 px (under the sweep's 44 px line; the estate's floor is 24 px); two scroll areas with nothing a keyboard can focus (no keyboard way in) | accessibility | Yes. The sweep (`uat.py`, 16 screens, both widths, axe) found all of it in 35 minutes, but it ran after the owner's look was asked for. |
| The same mockup | A merge in a shared repo counted for the wrong project; approved-but-unbuilt ideas read 0 (the store it read records no decisions); "0 broken" while 4 were unchecked; no fixture with a stale project | data truth | No UI check can see this. Mockup 3 found it by reading the source records, and recovered 16 approved-but-unbuilt ideas. |
| Meet Cute prototype | The solver passed; the owner found the controls hard to figure out | discoverability | No. A solver proves a puzzle can be solved, not that a first-timer finds pin, hold and pull. |
| A studio film | A boot and a pair of glasses came loose or clipped in rendered frames | craft | Partly. Per-frame hand-to-prop measures and contact sheets were added after. |
| The Stage, slice 1 | Small controls; two records of what Stop did disagreed (a reviewer's note, not re-measured here) | accessibility, correctness | The sweep would size the controls; the disagreement needed a second, independent record. |

Six kinds of problem, and they need different checkers: **correctness, discoverability, accessibility, craft,
delight and data truth.** No single tool or role covers all six, and delight is the owner's alone.

## 2. What already exists

| Piece | State | Where | Owner |
|---|---|---|---|
| Sweep: real mouse, touch and typing, axe, both widths, read-only by default, redact then promote | BUILT, RUN (used on both Threadways mockups) | `uat.py`, `uat_driver.cjs` (00dc7005, 3d5e5053) | this repo |
| Journey: scripted look-only newcomer, one Project Home journey, hidden oracle with `verified_by`, coverage receipt | BUILT, RUN once (`docs/examples/ph-journey-report-2026-10-30.md`); Project Home-specific, two fixed steps | `uat_journey.cjs`, `lib/journey/`, `journeys/project-home/` (b965c0f8) | this repo |
| Fixture identity and nonce, static serving below a root, every-hop guard with a self-test each run, fail-closed private/shareable split, `findUnsafe` | BUILT, hardened | `lib/journey/fixture-server.cjs`, `lib/netpolicy.cjs`, `lib/journey/finalize.cjs`, `lib/journey/report.cjs`; #46, #60 to #63, #70 | this repo |
| Unit and browser tests | BUILT, green: 85 of 85 unit tests on 2026-12-05; CI runs Chromium E01 to E03, J01, J02 | `tests/` | this repo |
| Persona cards | A one-line card contract; one persona embedded in the journey | `contracts/personas/README.md`; `journeys/project-home/quick-glance.json` | this repo |
| Six-export game-deck seam | BUILT, pinned; one consumer: Haunted Card Table's `uat/replay.mjs` | #48 (78ef3f1f), `tests/unit/library-seam.test.cjs` | this repo; the game owns its adapter |
| Agent player adapter and tapes for one game | BUILT (first adopter of decision 29) | Haunted Card Table `uat/` (2026-10-31) | that game |
| Deterministic browser walks per product | BUILT, RUN on every change | Project Home `tests/ui/` (50), felt-rpg `tests/ui/` (11, none for The Stage yet); run by the estate's preflight | each product |
| WebKit for a repo's own walk | BUILT (a Playwright container); the harness's guard is Chromium-only (CDP) | the estate's `pw-run --engine webkit` | estate tooling |
| Local vision-model player | BUILT, RUN, NOT PASSED, PARKED (2026-11-04) | an unpushed branch; five small local models | this repo, parked |
| A page with 8 planted visual defects | BUILT for a model bake-off, unused by UAT | agent-platform `skills/offload/bakeoff/vision/defects.html` | agent-platform |
| Film meters: flashes, cuts, black frames, stills; contact sheets; per-frame prop contact | BUILT, RUN | studio `tools/puppet/director/video-check.mjs` and the film tools | studio |
| Visual-first instructions for agents ("look at it", "prove each UI change with visual UAT") | WRITTEN; not tied to the offer | agent-platform `skills/frontend-design/`, `skills/studio-way/`, `skills/webapp-testing/`, and agent memory | agent-platform |
| A look card: the step where an agent asks the owner to look | BUILT | the estate's mission CLI (`--kind look`) | agent-platform |
| Fresh trials, a judge fallback, friction taxonomy, NOT VERIFIED, retest, deck format, settings and spend policy, body interface, draft issues, doctor/init/plan/explain, machine-local `UAT_FIXTURE_ORIGINS` | MISSING (approved in the design, not built) | design D5, D9 (judge), D11, D14, D17, D19, D20, section 10.1 | none yet |

## 3. Why mockup 2 escaped

1. **The step that failed was the offer, not a tool.** Before the owner's look, mockup 2 had the agent's own
   screenshot pass and a 30-second first-view test on one screen. Fixes made after that test were not re-tested.
   The sweep that found everything was run only after the owner answered.
2. **The rule existed but was not where the work happens.** "Prove each UI change with visual UAT" lived in agent
   memory. The skill an agent loads for UI work names the per-repo walks and "look at the screenshots", not the
   sweep; and nothing at the look card asks what was checked.
3. **Data truth had no checker.** The UI was fine where its numbers were wrong. Only a check that reads the source
   records (who touched which files, the decision ledger) can catch misattribution or an omitted approval.
4. **No fixture held the hard state** (a stale project), so the stale path was never shown, by any tool.

So the first fix is process: make the existing checks part of the offer, and add the one missing checker (data
truth) inside the product that owns the data.

## 4. The workflow, mapped to what exists

| Step (proposed) | Who or what | Exists? |
|---|---|---|
| 1. Intent: the person's goal and what evidence will show it | the agent, in the task brief | yes, as practice |
| 2. Build the smallest change | the agent or a worker | yes |
| 3. Look at the real rendered frames or screens before functional acceptance | visual inspector: the agent looks; contact sheets; clip checks | yes, by hand |
| 4. Play it without instructions | naive newcomer: goal only | scripted only; the model player is parked |
| 5. Verify with separate evidence | outcome verifier (D9: the product's oracle, `verified_by`); a product-owned data-truth check | oracle yes; judge and truth check missing |
| 6. Refine, and retest the affected paths on the exact offered build | the same checks, re-run by hand | by hand; recorded in the receipt |
| 7. Offer, with a receipt | the look card plus an offer receipt | card yes; receipt missing |

Five roles, not five models: **visual inspector** (composition, clipping, craft), **interaction tester** (real tap,
keyboard, focus, recovery: the sweep and the walks), **naive newcomer** (goal only), **independent verifier**
(D9's outcome verdict, plus data truth as a separate product-owned check), **experience critic** (readability of
feeling and comedy; advisory notes only, never a substitute for the owner's delight). The critic and the visual
inspector are one agent look with one rubric: the critic's notes are a separate list beside the findings, never a
verdict, so two agents never give opinions on the same frames.

## 5. Phases and tasks

Smallest first. Each phase can end the line. Owners are repos; "agent" means the estate's agents, with Claude
reviewing and verifying; flat-plan workers build where the work is well specified.

### Phase A: proof before an offer (process; no new harness code)

- **A1. The offer receipt.** One page per offered build, in `docs/offer-receipt.md` with one synthetic example.
  - **Verdict rows:** decision 29's seven, word for word: legality; solvability, with `sees` (a game records it
    twice: `sees: oracle` for its solver and `sees: player` for visible play); usability; accessibility;
    performance; save and reload; physical device (UNKNOWN until a person checks it). Then three rows decision 29
    does not have: **craft**, **data truth**, and **delight** (always "the owner's"). Each row is PASS, FAIL,
    UNKNOWN, NOT RUN (reason) or NOT VERIFIED (reason), with the check that produced it; craft alone lists
    findings instead (below). A row that does not apply
    says NOT RUN (does not apply) with the reason: a product with no rules engine has no legality check; a screen
    that saves nothing has no save and reload. No blanket green badge.
  - **Two rows say exactly what they cover.** Usability records reachability (the sweep and the walks) apart from
    discoverability (a goal-only first use, by a newcomer or by a person who did not build it); with neither,
    discoverability is NOT RUN and the receipt says so. Accessibility names its floor: a target under 24 px is a
    FAIL (the estate's floor, WCAG 2.2 AA), and the sweep's stricter 44 px line is reported as a note.
  - **Craft lists findings, never a score or a PASS.** Each finding names the frame, what and where; with none, it
    says "none found" and names the frames it looked at. It is judged on named viewport shots at 1:1 (the journey's
    `shot()`, device scale 1, `uat_journey.cjs:122,152`) taken in the states the change touches, without the marks
    assist. The sweep's frames are full pages taken at load, before any input (`uat_driver.cjs:353,552`), so with
    only those, craft is NOT VERIFIED (no state reached, frames downscaled). The look is done by an agent that did
    not build the change, or the row says "self-review".
  - **The look's rubric is in the template.** Look at: a blank or partial render, clipping and overflow, cut-off or
    overlapping text, missing or placeholder art, a stretched aspect, a missing focus ring. Never judge: taste,
    delight, voice, or whether the words are good. The receipt says what nobody looked at.
  - **It opens with three lines:** what failed, what was not run, and what only a person can check (delight, a real
    phone, a real screen reader).
  - **The six kinds of problem** (section 1) are a separate short section that maps each kind to its rows, so a
    reader can see which kind went unchecked.
  - **Coverage fields** (the design's coverage receipt): engine and version, viewport, input mode, physical or
    simulated (emulated touch and synthetic key presses are simulated), assist, model and tier (or "none"), fixture
    identity; a real screen reader, a physical device and 400% zoom are UNKNOWN until a person checks them; plus
    the build's identity (commit and a sha256 of the offered files), friction counts where a journey ran, known
    gaps, times, and the reviewer who looked.
    Target and private evidence are written as placeholders (`<fixture origin>`, `<private evidence dir>`), never
    live ports or machine paths.
  - **Retest:** recorded by hand. The agent re-runs the same commands on the fixed build and lists them with their
    results; no retest command is built here.
  - Acceptance: `node --test tests/unit/offer-receipt.test.cjs`. The test reads `docs/offer-receipt.md`, asserts
    each of the ten row names appears exactly once in the template and once in the example, asserts each rubric
    item appears, and asserts that `findUnsafe` (`lib/journey/report.cjs`) and the screenshot-path rule
    (`SCREENSHOT_PATH_RE`, `lib/journey/finalize.cjs:33`) find nothing in the file.
  - Cost: about an hour of agent time. Depends on: nothing.
- **A2. Put it where the work happens.** One step added to each of agent-platform's `skills/frontend-design/SKILL.md`
  ("Checking it"), `skills/studio-way/SKILL.md` ("Show") and `skills/webapp-testing/SKILL.md`: before a look card on
  UI or playable work, run the sweep on the exact build and write the receipt; the card links the receipt, or says
  which rows were NOT RUN and why. The card shows the build first and the receipt beneath it, so the owner forms a
  first impression before the receipt can steer where to look.
  - Acceptance, in agent-platform: `grep -l 'offer receipt' skills/frontend-design/SKILL.md skills/studio-way/SKILL.md skills/webapp-testing/SKILL.md` lists all three.
  - Lands through agent-platform's usual review lane; the skills are live once it merges, with no install step.
    Depends on: A1. A2 puts the words where the work happens; it does not prove agents follow them. A4 is that
    measure.
- **A3. Only if owner choice O1 picks enforcement.** The look-card command asks for `--receipt URL`, with
  `--no-receipt "why"` as the escape and the reason shown on the card. An agent-side check only: no CI gate, no merge
  gate; findings stay non-gating. First inventory the callers: `git grep -n -e '--kind look'` across agent-platform
  and its skills. Acceptance: `python3 -m pytest -q tests/test_mission_look_receipt.py` in agent-platform (a look
  card with neither flag is refused; one with either is accepted).
- **A4. Use it by hand on the next three offers.** Automate (a small `uat receipt` that hashes the offered files and
  gathers the run summaries) only if the three hand-made receipts share the same shape, per the extraction rule in
  `docs/research/domain-driver-replay.md`.
  - Acceptance: three receipts exist and their look cards link them. An offer that goes out without one is counted;
    it is the evidence for O1's enforcement.

### Phase B: test the tester (before trusting any role)

The council found that the plan's first version asked existing runners to do things they cannot: the journey is a
fixed Project Home walk, no newcomer runner exists, and no truth checker exists. Phase B now builds only two small
pieces and leaves the journey and the newcomer out.

- **B0. Two small prerequisites.**
  - Serve the planted pages with the existing fixture server (`startFixtureServer` serves static files below a root
    and proves its identity); no new server.
  - A synthetic truth checker, `fixtures/planted/truth.cjs`: it reads a page's shown numbers and the synthetic
    source records beside them, and reports each mismatch (a merge counted for the wrong project, an approval left
    out, stale data shown as healthy). It is the pattern a product copies for its own truth check (C1).
  - Acceptance: `node --test tests/unit/planted-truth.test.cjs` (the checker finds each planted data defect and
    nothing on its clean twin).
- **B1. Planted web fixtures, synthetic and public-safe.** One page per defect, each with a clean twin. First batch,
  one per kind of problem: a 20 px target (under the 24 px floor); a focus trap; an instruction that misleads while
  the goal is on screen; a false success ("Saved" with no change, so the outcome oracle disagrees); an approved idea
  left out of a synthetic ledger; a blank or clipped render. Second batch, only when a pilot needs it: a control
  covered by another element; a scroll area no keyboard can reach; a shared-repo merge counted for the wrong
  project; stale data shown as healthy; an error with no way back. The pages are written fresh: agent-platform's
  8-defect page sits in a private repo, so it is an idea list only and is never copied here.
  - **Sealing.** Served pages live in `fixtures/planted/site/`; the answer key is
    `fixtures/planted/answers/manifest.json`, outside the served root, never given to a role, and its sha256 is
    written into `fixtures/planted/RESULTS.md` before any role runs. Roles get the served origin and the goal, never
    the repo path.
  - **Goal format:** the manifest's own JSON (goal, the planted place, the kind of problem, the role expected to
    catch it). Journeys keep `journeys/<product>/<id>.json`; games keep their goals in their own `uat/`.
  - Acceptance: `node --test tests/unit/planted-manifest.test.cjs` (every defect has a twin and a kind; the twin
    differs only at the planted place, by a DOM diff; the answers folder is not under the served root).
  - Cost: a flat-plan worker builds the pages; an agent checks them.
- **B2. Run the roles that exist, blind.** The sweep over every page and twin (three repeats, to measure flake); the
  visual inspector (an agent that built none of the pages, given the goal and 1:1 viewport shots only, run twice
  on the same frames to measure how often it agrees with itself); the outcome oracle and the truth checker. The journey is not a planted-page runner and is left out. The newcomer is left out unless owner choice
  O3 reopens it, which adds B2b.
  - Record per role and defect: found, missed, false alarm on the twin, time, and cost (read from each worker run's own record; the harness has no meter, so with no record it is UNKNOWN).
  - Targets, sealed before the first run: the deterministic checks find every defect of the kinds they claim, with
    no false alarm on a twin (anything less is a harness bug, fixed before going on). The visual inspector's
    numbers are reported as they are; no target until a baseline exists.
  - Acceptance: `fixtures/planted/RESULTS.md` holds the table, and
    `sha256sum fixtures/planted/answers/manifest.json` matches the hash recorded in it before the runs.
- **B2b. Only if O3 reopens the newcomer.** Build the newcomer runner from the parked player and the journey's guard
  (Phase 1 plan tasks 5, 6 and 8: browser body, model client and player, trial loop), with the 2026-11-04 fix (ask
  "is the goal on screen?" apart from "which control?") under a new seal; then three fresh trials per planted goal.
- **B3. Film fixtures, deferred until a film offer carries a receipt.** In studio, on dummy rigs only (never a
  film's own data): one defect the meters should catch (a prop that comes loose) and one only an eye catches (a
  foot landing a frame late). The receipt records the contact sheet's sampling interval, since anything between
  samples is invisible to it. Same manifest, seal and report. Owner: studio.
- **B4. Read the results.** Each role keeps a receipt row only for the kinds of problem it is shown to catch. A role
  that catches nothing the deterministic layer and the visual look missed does not go into the receipt.

### Phase C: three pilots, each on work already planned (one vertical slice each)

- **C1. Project Home, Threadways inside the app** (when that build starts). A cold return after five days: what
  needs the owner and what is optional, the last personal thread, approvals and sidings, and no false claims where
  the data cannot tell.
  - New: a **product-owned truth check** in Project Home. The frozen fixture is a captured snapshot with its sha256 in
    the receipt; every count on the screen maps to record ids in that snapshot (a merge is attributed by the files it
    touched; approvals come from the decision ledger).
  - The truth check covers only the counts the pilot's screens show, so it changes when they do and no more.
  - Run against the frozen fixture only, never the live service: a known read in the product records a visit, so a
    GET can still change state.
  - The journey's oracle gives the outcome verdict (D9); the truth check is its own row. Receipt before the look card.
- **C2. The Stage, its next slice.** Give two directions, watch the actor and the partner react, stop and recover.
  - First, a Stage walk in felt-rpg `tests/ui/` (none exists; slices 1 and 2 used one-off walks), owned by felt-rpg.
  - The visual inspector reads real frames (a clip on a paused clock, a contact sheet, the clip checks); the
    interaction tester runs the walk and the keyboard path. Receipt before the look card.
- **C3. Meet Cute, only when it is next worked on.** A first-time player sees the goal only and must find pin, hold
  and pull. Solvability is recorded twice (`sees: oracle` for the solver, `sees: player` for visible play), with
  keyboard and touch. The newcomer runs here only if B2b exists and B4 kept it.
- Film integrity is an extension of B3 with the studio's meters, not a new engine.
- Each pilot reports: defects found before the offer, defects the owner found after it, minutes the receipt added,
  cost, and whether the retest after a fix passed.

### Phase D: later, and only on evidence

The receipt script (after A4); WebKit in journeys (when a pilot needs Safari's engine; walks already have it, but
the harness's guard is Chromium's CDP, so WebKit needs its own containment design first); the model newcomer (only
if B2b and one pilot show it adds findings); more personas, as one-line cards (only if a pilot needs two).

## 6. What this plan defers, keeps and changes (no approved decision is dropped)

- **Deferred, still approved, not needed by this plan:** D5's deck format and `uat deck lint` (this plan's goals use
  the journey JSON, the planted manifest and each game's `uat/`); D20's per-product settings and spend policy
  (nothing here spends money; if a paid or cloud model is ever proposed, D20's settings come first); D14's body
  interface (until a second surface needs it); D19's labelled draft issues (nothing auto-files; drafts stay as the
  design describes them); Phase 4's `doctor`, `init`, `plan` and `explain`, the demo product and dogfood; the
  adoption layers.
- **Kept as a precondition:** section 10.1's machine-local `UAT_FIXTURE_ORIGINS` authorization. The built harness is
  stricter today (a journey cannot name any target it did not start), and nothing in this plan needs an outside
  target; the list must exist before anything ever loosens that.
- **Kept, distinct:** D9's outcome verifier (the product's oracle, `verified_by`, and player-verifier disagreement as
  a finding). Its judge fallback is a model, so it stays parked with the model line; with no oracle, the outcome row
  is NOT VERIFIED (no oracle). Data truth is a separate, product-owned check.
- **Parked, unchanged:** the model player and Gates 2 and 3 of the 2026-11-04 plan. Reopening is owner choice O3.
- **Changed:** fresh trials (D11) apply only to the newcomer, and only after B2b; friction (D17) is counted in
  journeys and labelled by hand (product, model, actuation or harness), with no taxonomy code.
- **Fixed in the repo when this lands:** the Phase 1 plan's status line. The ROADMAP still lists #13, which closed on
  2026-10-28; its block is generated, so the docs generator's own publish lane refreshes it, never a hand edit.

## 7. Measures, budget, stop and rollback

- **Before (the baseline):** Threadways mockup 2: 0 sweep runs before the offer; accessibility and data-truth
  problems found after it. Mockup 3: the full sweep before the offer, and the owner answered "Looks good".
- **After (each pilot):** defects found before the offer; defects the owner finds after it (the main measure, to
  go down); planted-defect detection and false alarms per role; minutes the receipt adds per offer; cost; flake
  rate of deterministic checks (target 0); retest success.
- **Budget:** no paid tiers. Local GPU and flat plans first; agent time within the day's usual share. A receipt may
  add up to 45 minutes to an offer: one run of the checks on the screens the change touched, plus writing it (the
  mockup 2 sweep of 16 screens took 35). A retest after a fix re-runs only the screens the fix touched (`uat.py`
  takes a list of URLs) and is timed apart.
- **Stop:** the newcomer stops if, across B2b and one pilot, it catches nothing the other roles missed. If a first
  receipt (not its retest) adds more than 45 minutes on two offers, make the checks cheaper before cutting a row. If the owner finds a problem a receipt row claimed to
  cover, fix that check before adding any role.
- **Rollback:** everything here is documents, skills text, fixtures, two small checkers and, only under O1's
  enforcement, one agent-side command option. Reverting their PRs undoes it. No product, CI gate or deploy changes.

## 8. Gates, unchanged, and the choices only the owner makes

- **Unchanged:** CI and merge gates; findings stay non-gating (AGENTS.md); read-only defaults; screenshots and raw
  evidence stay private; this public repo holds only synthetic data, with no private art, paths or tokens; no
  spend; no new repo, mission, standing lane, dashboard or notification.
- **Existing gates this plan meets:** agent-platform's review lane (A2, A3).
- **O1.** The receipt rule: guidance in the skills, or the look-card command asks for a receipt (with a stated
  escape). **Chosen 2026-12-05: guidance** ("Start with the note"). A3 waits until A4 shows offers going out
  without a receipt.
- **O2.** Run Phase B now, or after the first pilot. **Chosen: after the first pilot.**
- **O3.** The model newcomer: stay parked (the 2026-11-04 decision), or reopen it with its known fix (B2b).
  **Chosen: stays parked.**

## 9. Questions the council was asked

1. Architecture, reuse and minimalism: what duplicates something the estate has; what to remove; where the receipt
   lives.
2. Visual and creative craft: can an agent's look at frames be a receipt row, and what makes it worse?
3. Accessibility, HCI and ordinary input: is the sweep's floor right; what does emulation miss?
4. QA, measurement and oracle rigor: is the planted design sound; is an agent newcomer calibrated enough; what
   would overfit?
5. Privacy and security: what could leak or touch a live service?
6. Resource, cost and operations: is 45 minutes fair; which parts should a cheaper worker do?

## 10. UNKNOWN

- Whether any agent newcomer is calibrated: never measured on planted defects; Gate 1 says the local ones are not.
- The detail of the Stage slice 1 Stop disagreement: a reviewer's note, not re-measured here.
- Whether the owner's look time goes down with receipts: only the pilots can show it.
- Physical phones and real screen readers: UNKNOWN until a person checks, as decision 29 says.
- The look-card command's callers (A3) and Project Home's snapshot format (C1): outside this repo; checked before
  those tasks start.
