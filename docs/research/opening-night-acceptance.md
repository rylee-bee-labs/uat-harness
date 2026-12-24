# Opening Night | Acceptance across apps and games

> Status: Current (2026-12-24): a proposal. Nothing here is built or authorized, and it changes no runtime, policy or
> CI. It adds one shared evidence record to the plan in force,
> [Human-shaped UAT, part 2](../superpowers/plans/2026-12-05-human-shaped-uat-part-2.md), which keeps its own order and
> owner decisions. Testing the testers on planted defects stays that plan's Phase B; the qualification cases below test
> only the record. The model newcomer stays parked (owner, 2026-11-04), so "goal-only" below means a person until that
> changes.

A player can win in the rules engine, yet get stuck because no tap makes the winning move. An app can save a draft and still leave the returning writer unable to find it. Ask three questions separately. Is the outcome possible? Can someone reach it through the interface? Can they discover it without being told where to press?

**First decision.** Pilot one shared evidence record using existing commands. Keep the product in charge of expected behavior. Keep the harness on demand and findings advisory. Start with one app and one card game. Require a second app before generalizing the journey driver.

## What to keep and where to change it

| Existing piece | Boundary | Proposed change |
| --- | --- | --- |
| [Browser driver](../../uat.py) and [agent reference](../agent-reference.md) | Real inputs, two viewport checks, axe and evidence collection | Report which inputs and viewports actually ran. Keep emulation distinct from hardware. |
| [Journey runner](../../uat_journey.cjs) and [report](../../lib/journey/report.cjs) | The scripted walk and verdict currently understand an inbox and who is waiting. Unreached evidence can be unknown. | First wrap the existing summary. Later move these questions to a product-owned verifier, keeping the original fixture as a compatibility test. |
| [Game replay design](domain-driver-replay.md) and [library contract test](../../tests/unit/library-seam.test.cjs) | Products own the rules, legal actions, tapes and player strategy. The harness lends seven functions: the build a runner served, the fixture server and its identity check, two request guards, the fixture's request decision and the artifact finalizer. | Keep those exports stable. Share setup only after a second game repeats it. |
| [Artifact finalization](../../lib/artifacts.cjs) and [offer receipt](../offer-receipt.md) | Private staging, redaction before promotion and a human-facing account of the exact build | Generate a draft of the existing receipt from approved fields. Show the build first. Keep craft as observations and delight with the owner. |

The caller schedules commands and owns any release policy. A product can fail its rules tests. A harness finding alone never changes its exit policy. A nightly coordinator can retain evidence from successful checks when another check stops, provided it labels the run incomplete. No new daemon, model dependency or universal game engine.

## The smallest interoperable record

Before launch, freeze a list of requested check IDs and required combinations of build, role, input and device. Give each combination a unique ID. Record the build digest, fixture revision, driver version, environment, test budget and permitted effects. Match results back to this list, never to a count of files found afterward.

For each attempt retain the check ID, attempt ID, seed or tape when applicable, elapsed time, observation source, expected condition, observed result and evidence reference. Identify a reference by an opaque local ID. Keep replay instructions and sensitive captures private. A successful retry gets a new attempt and preserves the original failure. Contradictory results require investigation.

| Dimension | Rule |
| --- | --- |
| Execution | Record the runner's own completion and exit code. A successful report writer only proves it wrote a report. |
| Coverage | List requested, attempted, conclusive and missing IDs. Reject duplicate IDs, unexpected rows and wrong-build evidence. Explain every exclusion. |
| Check verdict | PASS or FAIL needs evidence for that exact question. UNKNOWN means insufficient facts. NOT RUN means the check did not execute. NOT VERIFIED means the claim lacks the required independent or fidelity check. Preserve reasons. |
| Discovery | Record scripted, goal-only, or human. An enumerated list of legal actions can itself give hints. Log access to hidden state separately for the player, explorer and verifier. |
| Assessment | Keep confirmed regressions, exploratory leads and human questions separate. Never average away a known failure. An absent or partial run cannot assert readiness. |

### Worked example • illustrative data only

A synthetic game build completes its rules replay. The tape's taps for the same move do not make it. The last device check never starts. The report writer still exits successfully. The correct receipt preserves **both** the failure and the gap.

```json
{
  "schema": "opening-night-proposal/1",
  "build": "fixture-card-v1",
  "fixture": "two-piles-3",
  "driver": "demo-1",
  "requested": ["rules", "touch", "device"],
  "execution": {"report_exit": 0, "coverage": "partial"},
  "rows": [
    {"id":"rules","attempt":1,"verdict":"PASS","sees":"oracle","discovery":"scripted","evidence":"ev1","reason":"Move 7 accepted by the rules."},
    {"id":"touch","attempt":1,"verdict":"FAIL","sees":"player","discovery":"scripted","evidence":"ev2","reason":"The tape's taps for move 7 did not make the move."},
    {"id":"device","attempt":1,"verdict":"NOT RUN","reason":"Physical device unavailable."}
  ],
  "conclusive": ["rules", "touch"],
  "unresolved": ["device"]
}
```

Receipt preview, with the build shown above it

> **Failed** · Move 7 works in the rules, but the taps recorded for it did not make it.
>
> **Not run** · Physical device unavailable. Two of three questions have evidence.
>
> **Only a person can check** · Does the interaction make sense on the device?

The touch executor sees the interface and follows a prescribed tape. A pass would show that the move can be reached, and nothing about whether a newcomer finds it. A failure shows that these taps did not work, never that no taps could. The fixture ID is a teaching placeholder. A real run must bind to the exact artifact digest.

### Qualification cases for the first implementation

| Change to the example | Required result |
| --- | --- |
| Omit the device row entirely | Preserve the requested denominator, report missing evidence and incomplete coverage. |
| Repeat the rules row in place of touch | Reject the duplicate and identify the missing touch check. |
| Substitute evidence from yesterday's build | Reject it as proof for today's build. |
| Change the executor to read hidden cards | Remove any player-only claim. Keep the diagnostic result. |
| Simulate a redaction failure | Withhold the affected run's artifacts, including partial screenshots and traces. |
| Supply a successful retry after the touch failure | Show both attempts and flag inconsistent behavior. |
| Run a healthy twin with all three checks witnessed | No false alarm. No automatic claim of delight or overall acceptance. |

## Investigation that earns its cost

1. Reproduce the exact build and seed from a clean fixture. Record the first divergence between expected state and observed UI. If it varies, measure reproductions over attempts before shrinking.
2. Vary one factor at a time. Compare controller with keyboard, phone with wide screen, fresh with restored state, and current with the last known good build. Keep unrelated settings fixed.
3. Remove chunks of the action sequence and replay. Preserve prerequisites and require the same failure signature. Report the shortest confirmed tape found within budget, without promising a global minimum.
4. Hand back the failing step, a private before/after view, the evidence source, affected inputs and one replay command. A reviewer replays the proposed fix against the original case and nearby healthy cases.
5. Escalate interpretation only when needed. Give a fresh reviewer a goal without the answer key. Keep model impressions distinct from reproduced facts. A timed-out search establishes no proof that a level is impossible.

## Guardrails for deeper testing

Keep existing journeys look-only against a fixture started by the harness. Verify target identity and self-test request and WebSocket policies before interaction. A failed guard means NOT RUN. A read-only method filter alone cannot make a live endpoint safe. Never relax these defaults to exercise saves.

State-changing trials belong in separate product-owned disposable environments with synthetic roles, resettable storage, no live credentials and no external effects. Test isolation with a planted private clue and a healthy twin. Never expose hidden answers to the goal-only actor. Keep raw data local. Redaction failure withholds the full affected bundle. Do not send captures to outside reviewers by default.

## Pilot order and stop rules

| Slice | Concrete proof | Stop or revise when |
| --- | --- | --- |
| 1. Record existing runs | Translate one newcomer summary and one game replay into the receipt. Test all qualification cases offline. | A missing check becomes a pass, a failed run publishes evidence unsafely, or a consumer must rewrite its domain logic. |
| 2. Second app | Use one product verifier per app. A new fixture asks the user to find an unfinished task after an interruption. Keep the original inbox walk working. | Adding a third goal requires a product name or arbitrary executable code in the shared verifier. |
| 3. Second game | Compare a card replay with a spatial game. Preserve seeded exploration, player-only observations, first divergence and private replay. | A correct internal state hides an unreachable interaction or a privileged bot earns newcomer credit. |
| 4. Broader pilots | Add multiplayer separation, strategy comparisons across matched seeds and an editor round trip. Test keyboard, controller, zoom, reduced motion, muted cues and interrupted input where supported. | Missing hardware or unsupported inputs silently count as covered. |
| 5. Adoption | Register a new product by declaring existing commands, supported inputs, fixture, expected checks and evidence mapping. Publish a small example beside the driver. | A new installation or central scheduler is required just to run a local check. |

Start with fast checks on touched paths. Rotate exploration and device combinations overnight. Reserve full, independent acceptance for releases. Begin serially on the existing runner. Measure CPU seconds, peak memory, elapsed time, artifact bytes and time to first actionable finding before increasing concurrency. Cache only when build inputs, fixture, driver, environment and scope match. Never recycle an old human judgment.

**A+ targets for review, not measured results or merge gates.** Catch every planted critical defect and at least 95% of all eligible planted defects. Replay at least 99% of failures classified as deterministic. Keep false blocking recommendations below 1% of healthy controls. Require an explicit outcome for every critical journey, evidence for every conclusive result and zero private artifact leaks. Freeze cases and their healthy twins before tuning, hold back unseen cases, report counts and exclusions by product and input. Small samples stay provisional. For example, zero false alarms in 100 independent healthy trials still allows about 3% at a one-sided 95% confidence bound.

## Research translated into experiments

- [Playwright trace viewer](https://playwright.dev/docs/trace-viewer) · Inspect the first divergent action in a private trace. Check with a deliberately obscured control.
- [Hypothesis stateful testing](https://hypothesis.readthedocs.io/en/latest/stateful.html) · Generate short sequences against a reference model. Start with edit, cancel and undo.
- [W3C accessibility evaluation](https://www.w3.org/WAI/test-evaluate/) · Pair automated checks with real assistive technology and people. Preserve unanswered questions.
- [Inspector](https://arxiv.org/abs/2207.08379) · Explore a canvas using pixels only. Compare with an instrumented walk on the same map.
- [Google Testing Blog on coverage](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html) · Change one behavior in a disposable fixture and verify the expected check notices it.
- [Go-Explore](https://arxiv.org/abs/1901.10995) · Return to less-visited states before exploring further. Count distinct meaningful states within a fixed action budget.
- [Zeller and Hildebrandt on delta debugging](https://www.st.cs.uni-saarland.de/papers/tse2002/) · Reduce a reproducible input sequence while preserving the original symptom.
- [NIST SP 800-142](https://csrc.nist.gov/pubs/sp/800/142/final) · Cover interaction pairs across inputs and viewports, then add explicit high-risk combinations.
- [Maestro](https://docs.maestro.dev/get-started/what-is-maestro) · Trial a separate mobile driver on one disposable app. Compare with a physical-device walk before expanding.
- [A Survey on Metamorphic Testing](https://idus.us.es/items/a8835a99-987a-4841-8f14-a4a824507ebd) · When exact output is unknown, compare related runs. A theme change should preserve saved data.
