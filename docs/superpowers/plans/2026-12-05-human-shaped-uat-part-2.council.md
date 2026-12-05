# Council record: Human-shaped UAT, part 2

> Status: Current (2026-12-05): the council record for `2026-12-05-human-shaped-uat-part-2.md` (called PLAN.md
> below). Synthetic and public-safe: no private names, machine paths or tokens.

## What ran

1. **The estate's plan council** (`mission_panel.py plan`, agent-platform), 2026-12-05 02:05 to 02:27 UTC, on the
   plan's first version, against uat-harness `b5fcd3aa` (origin/main). Five lenses, each a read-only flat-plan
   worker, then an independent council that ruled on every lens finding. All six runs exited 0. The panel's own
   output (PLAN-PANEL.md, PLAN-COUNCIL.json, one file per lens) stays with the estate's agent state.
2. **Three perspective reviewers** on the folded plan, 2026-12-05 02:35 to 02:43 UTC (`offload research`, read-only
   snapshots of uat-harness `b5fcd3aa`). They cover the three perspectives the council's fixed lenses did not:
   visual and creative craft, accessibility and ordinary input, and cost and operations. Their briefs and answers
   stay with the estate's notes.

The author (Claude) wrote the plan, chose what to fold, and checked each cited line before folding it. The author
reviewed nothing.

## Participants

| Seat | Model family (estate worker) | Run | Verdict | Findings |
|---|---|---|---|---|
| Feasibility lens | Codex | run-wqzkzt2jklzl | APPROVE-WITH-NITS | 3 nits |
| Contracts lens | MiMo | run-lbax65qzglyt | REQUEST-CHANGES | 3 blocking, 5 nits |
| Coupling lens | DeepSeek (via Ollama) | run-stujk2kkbbfh | REQUEST-CHANGES | 4 blocking, 4 nits |
| Intent lens | Beam (via Ollama) | run-zbsgevdgkyhi | REQUEST-CHANGES | 3 blocking, 5 nits |
| Common-AI-traps lens | MiniMax | run-gkocwgihzbtg | REQUEST-CHANGES | 1 blocking, 7 nits |
| Council (rules on every finding) | Codex | run-rz62wcb7aq7m | 32 rulings | 11 CONFIRMED-BLOCKING in 5 clusters, 21 NIT; a 9-item fix list; 2 follow-ups |
| Craft perspective | MiniMax | read-only snapshot | APPROVE-WITH-NITS | 2 blocking, 2 nits, 2 ideas |
| Accessibility and ordinary input | Codex | read-only snapshot | APPROVE-WITH-NITS | 1 nit, 2 ideas |
| Cost and operations | GLM (via Ollama) | read-only snapshot | APPROVE-WITH-NITS | 1 blocking, 1 nit, 3 ideas, 1 keep |

**Limits on independence, said plainly.** The council and the feasibility lens are the same family (Codex), and so
is the accessibility reviewer; the craft reviewer and the traps lens are both MiniMax. The lenses read the plan pasted into their briefs, not a committed file, and the
panel's generated briefs had no "decisions in force" section (the tool warned). No person reviewed the plan; the
owner is the first.

## The council's confirmed gaps, and what changed

| # | Gap (lenses that found it) | Resolution in PLAN.md |
|---|---|---|
| 1 | Phase B relied on runners and checkers that do not exist: the journey is one product's fixed walk, there is no newcomer runner, and no synthetic truth checker (coupling x3) | B0 adds only what is missing: planted pages served by the existing fixture server, and a synthetic truth checker with its own unit test. The journey is out of B2. The newcomer runs only if the owner reopens it (O3, task B2b). |
| 2 | The receipt's rows were not decision 29's rows (contracts, coupling, traps) | The receipt carries decision 29's seven rows word for word, plus craft, data truth and delight (always the owner's). Games record solvability twice (`sees: oracle`, `sees: player`). The six kinds of problem are a separate map. The test checks every row name. |
| 3 | The change dropped the design's outcome verifier, D9 (contracts) | D9 stays a separate verifier: the product's oracle, `verified_by`, and disagreement reported as a finding. With no oracle the row says NOT VERIFIED (no oracle). Data truth is its own product-owned check. |
| 4 | Dropping `UAT_FIXTURE_ORIGINS` left the safety documents contradicting each other (contracts, traps) | It stays a precondition. Nothing in this plan targets a fixture the harness did not start. |
| 5 | Dropping D5's deck format and D20's spend settings went against approved decisions, and no goal format was chosen (contracts, intent) | "Dropped" became "deferred, still approved" for D5, D20, D14, D19, the Phase 4 commands and the adoption layers. Goal formats are named: journey JSON, the planted manifest, and each game's `uat/`. If a paid model is ever proposed, D20's settings come first. |

**Nits folded:**
- A1's acceptance is a runnable test (`findUnsafe` on the file, and each row name once). The receipt uses placeholders for targets and private paths, and the retest is recorded by hand.
- A2 names its three skill files. A3 names its test path and adds a caller inventory.
- The owner's choices are renamed O1 to O3, so they do not collide with the design's D1 to D3.
- The plan says the design's model-based Phase 1 acceptance is still unmet.
- ROADMAP is fixed through its source data.
- The WebKit guard caveat is noted, and so is the existing persona card contract.
- C1's frozen-snapshot contract is defined. C2 notes that The Stage has no walk yet.
- Manifest sealing: the answers sit outside the served root, with a hash taken before the runs and checked after.

## Where the author did not follow a reviewer (dissent, kept)

1. **Guidance before enforcement** (the cost reviewer would make the receipt required now). Three hand-made
   receipts should settle the receipt's shape before a tool enforces it. The owner decides (O1).
2. **No generic planted-fixture runner and no newcomer runner** (fix list item 5). The sweep already runs any list of
   URLs deterministically (`uat.py:3-4`), so B2 needs no new runner. Building a newcomer runner reopens the line the
   owner parked on 2026-11-04, so it is the owner's choice (O3), not a default in the plan.
3. **The judge fallback gets no task** (fix list item 2). A judge is a model, and the owner parked the model line,
   so the judge stays parked with it. Until then, an outcome with no oracle is NOT VERIFIED.
4. **Phase C's acceptance is a linked receipt and a short report, not one command.** Each pilot gets its command
   when it is briefed, against that product's own walk.

## The perspective reviews, and what changed

Each claim below was checked against the cited lines on uat-harness `b5fcd3aa` before it was folded.

| Perspective | Found | What changed in PLAN.md |
|---|---|---|
| Craft (MiniMax) | The sweep's frames are full pages taken at load, before any input (`uat_driver.cjs:353,552`), so a craft row resting on them would be a rubber stamp. The visual look had no fixed rubric. A PASS on craft reads as a quality verdict. A planted 30 px target is legal under the 24 px floor (`uat_driver.cjs:397`, `contract-map.json:8`). The film fixtures repeat what the meters already measure. A1's test missed screenshot paths (`lib/journey/finalize.cjs:33`). | Craft lists findings and never gives a score. It is judged on 1:1 named viewport shots of the states the change touches (`uat_journey.cjs:122,152`), or it is NOT VERIFIED, by an agent that did not build the change, or the row says self-review. The rubric lives in the template, and the test checks both it and screenshot paths. The critic's notes ride on the same look. The planted target is 20 px. Film fixtures wait for a film offer, then plant one defect the meters should catch and one only an eye catches. The card shows the build before the receipt. |
| Accessibility and ordinary input (Codex) | Emulated touch and synthetic keys are simulated, and the design's coverage receipt says so (spec lines 145-148, 341-343). The sweep's 44 px line is stricter than the 24 px floor. No planted page tests focus. Discoverability was implied by solvability. | Coverage fields label input as simulated. A real screen reader, a phone and 400% zoom are UNKNOWN until a person checks. Accessibility names the 24 px floor and reports 44 px as a note. Usability records reachability apart from discoverability, which is NOT RUN without a newcomer or a person who did not build it. A focus trap is in B1's first batch. |
| Cost and operations (GLM via Ollama) | Re-running the whole sweep as a retest would break the 45-minute budget and trip the stop rule by itself; `uat.py` already takes a list of URLs (`uat.py:3-4`). Nothing meters cost (`lib/`). A2's grep proves the words are present, not followed. Truth checks are the largest upkeep. Performance and save-and-reload have no checker. B3 and a nine-page B1 cost more than they tell. | The budget covers one check run on the touched screens plus writing the receipt. A retest re-runs only the touched screens and is timed apart. A slow receipt makes the checks cheaper before any row is cut. Cost comes from run records, or is UNKNOWN. A4 measures whether the receipt is used. A truth check covers only the counts on screen. A row that does not apply says so. B1 starts with six pages, and B3 is deferred. |

**Not folded, with the reason:**
- *Make the receipt required now* (cost). This is the owner's choice O1. The author recommends guidance first, because three hand-made receipts should settle the receipt's shape before a tool enforces it.
- *The owner labels the planted set once, so every role has a human column* (craft). That spends the owner's time. It is offered only with O3: if the newcomer is reopened, a person's walk of the same goals is the comparison.
- *Copy the bake-off defect page in as the seed* (cost). It lives in a private repo and this one is public, so the planted pages are written fresh.

## The questions the plan was asked to answer

- **What to remove?** The council pushed the other way: the first version removed too much. Approved items came
  back as "deferred, still approved". The final version leaves out the journey on planted pages, any generic
  runner, and the "exactly six rows" count. The perspective reviewers trimmed further: B1's first batch is six
  pages, not nine; film fixtures wait until a film offer carries a receipt; and the experience critic and the visual
  inspector are one agent look with one rubric.
- **Which old plan items are not worth pursuing?** The model player and its Phase 1 tasks (body, model client, trial
  loop) stay parked unless the owner reopens them. The design's Phase 4 commands, D19's draft issues and more
  personas are deferred until a pilot needs them. No reviewer argued for any of them now.
- **Is an agent newcomer calibrated enough?** No. The only measurement on record (Gate 1, 2026-11-04) reached the
  goal in 1 of 3 fresh trials, against a scripted run that passed every time. The accessibility and cost reviewers
  agree that it is not calibrated. The evidence that would show it is sealed, goal-only trials on planted defects
  with clean twins, repeated runs, and a comparison with a person's walkthrough.
- **Which tradeoffs would make testing worse?** A receipt that looks complete but stands in for a real person: a
  simulated pass written where a real screen reader or phone was not used. A stop rule that cuts rows when only the
  retest ran long. A vacuous count test. Blind runs that can read the answer key. A truth check whose counts drift
  from the screen. And from the craft review: a receipt read before the build anchors the
  owner's eye, so the card shows the build first.

## The smallest increment

A1 and A2, then A4 by hand: one receipt template with a synthetic example and its test, plus one line in each of
three skills. Then the receipt is used on the next three offers. That is about an hour of agent time plus three
receipts. No harness code, no enforcement, no spend.

## The owner's decision

2026-12-05: "Start with the note". The receipt is guidance in the skills (O1), Phase B waits for the first pilot
(O2), and the model newcomer stays parked (O3). A1 lands with this plan; A2 follows in agent-platform.
