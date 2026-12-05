# Offer receipt

> Status: Current (2026-12-05): task A1 of `docs/superpowers/plans/2026-12-05-human-shaped-uat-part-2.md`; the
> owner chose to start with it as guidance. Its shape is checked by `tests/unit/offer-receipt.test.cjs`.

An offer receipt is one page an agent attaches when it asks the owner to look at a build: a screen, a page, a
playable build or a clip. It says what was checked on that exact build, by what, and what was not. It is evidence,
not pass/fail, and it never gates a merge.

**When.** Before a look card on UI or playable work. Run the checks on the exact build first, then write the receipt.
The card shows the build first and links the receipt beneath it, so the owner forms a first impression before the
receipt can steer where to look.

**How to fill it in.**
- Copy the template below. Every verdict row is filled in, and none is deleted.
- A verdict is PASS, FAIL, UNKNOWN, NOT RUN (reason) or NOT VERIFIED (reason), with the check that produced it.
  Craft is the exception: it lists findings and never says PASS.
- A row that does not apply says NOT RUN (does not apply) with the reason. A product with no rules engine has no
  legality check, and a screen that saves nothing has no save and reload.
- Write targets and private evidence as placeholders, such as `<fixture origin>` and `<private evidence dir>`, never
  as live ports or machine paths. Screenshots stay private, so no screenshot name or path appears here.
- A retest after a fix re-runs only the screens the fix touched, and its time is recorded apart from the first
  receipt.
- Budget: up to 45 minutes for one run of the checks on the screens the change touched, plus writing this page. If
  a first receipt goes over on two offers, make the checks cheaper before cutting a row.

## Template

**First three lines**
- Failed: `<the rows that failed, or "none">`
- Not run: `<each row that was not run or not verified, with its reason>`
- Only a person can check: delight, a real phone, a real screen reader `<and anything else>`

**The build**
- Offered: `<one line: what the owner is asked to look at>`
- Build: `<repo>` at `<commit>`; offered files sha256 `<hash>`
- Fixture: `<fixture id>` at `<fixture origin>`; data `<synthetic, or a frozen snapshot and its sha256>`
- Built by: `<agent>`; craft look by: `<another agent, or "self-review">`

**Verdict rows**

| Row | Verdict | Check that produced it | Notes |
|---|---|---|---|
| legality | `<verdict>` | `<check>` | a product with no rules engine: NOT RUN (does not apply) |
| solvability | `sees: oracle`: `<verdict>`; `sees: player`: `<verdict>` | `<solver>`; `<visible play>` | a game records both; a screen with no puzzle: NOT RUN (does not apply) |
| usability | reachability: `<verdict>`; discoverability: `<verdict>` | the sweep and the walks; a goal-only first use | discoverability is NOT RUN unless a newcomer, or a person who did not build it, tried it |
| accessibility | `<verdict>` | the sweep: axe and hit areas | a target under 24 px is a FAIL (the estate's floor, WCAG 2.2 AA); under 44 px is a note (the sweep's stricter line) |
| performance | `<verdict>` | `<check>` | |
| save and reload | `<verdict>` | `<check>` | a screen that saves nothing: NOT RUN (does not apply) |
| physical device | UNKNOWN until a person checks it | none | |
| craft | `<number>` findings, listed below | an agent look at 1:1 viewport shots | only the sweep's load-time frames: NOT VERIFIED (no state reached, frames downscaled) |
| data truth | `<verdict>` | the product's own truth check | every count on screen maps to record ids in the snapshot |
| delight | the owner's | none | never claimed by an agent |

**Craft findings**
- Frames: `<number>` named viewport shots at 1:1, at `<viewports>`, in `<the states the change touches>`; marks
  assist: none.
- Look at: a blank or partial render; clipping and overflow; cut-off or overlapping text; missing or placeholder
  art; a stretched aspect; a missing focus ring.
- Never judge: taste, delight, voice, or whether the words are good.
- Findings, one line each: `<frame>`, `<what>`, `<where>`; or "none found".
- Critic's notes (feeling and comedy; notes, never a verdict): `<optional>`
- Nobody looked at: `<what was not looked at>`

**The six kinds of problem**

Correctness: legality, solvability and the outcome oracle. Discoverability: usability. Accessibility:
accessibility and physical device. Craft: craft. Delight: delight. Data truth: data truth. Unchecked here:
`<kinds>`.

**Coverage** (the design's coverage receipt)
- Engine: `<engine and version>`, simulated. Desktop `<width by height>` (`<mouse, keyboard>`). Phone `<width by
  height>` (touch emulation).
- Input: simulated (emulated touch and synthetic key presses).
- Newcomer: `<none, scripted, or model and tier>`. Marks assist: `<none or on>`. Reduced motion: `<on or off>`.
- Physical phone: **UNKNOWN, not observed.**
- Real screen reader (NVDA, JAWS, VoiceOver): **UNKNOWN, not observed.**
- 400% zoom: **UNKNOWN, not observed.**
- A person doing it: **UNKNOWN, not observed.**
- Live data and sign-in: **not used, by design.**
- Friction counts: `<counts, if a journey ran>`. Known gaps: `<list>`. Times: checks `<minutes>`, writing
  `<minutes>`.

**Retest after a fix** (by hand): `<each command re-run on the fixed build, on the screens the fix touched, with its
result and minutes>`

## Example (synthetic)

A made-up offer: a demo app's settings page gains a "Quiet hours" switch.

**First three lines**
- Failed: none.
- Not run: legality, solvability, performance and data truth (no rules engine, no puzzle, no performance check, no
  counts on screen); discoverability (no newcomer, and nobody who did not build it tried it).
- Only a person can check: delight, a real phone, a real screen reader.

**The build**
- Offered: the settings page with the new "Quiet hours" switch.
- Build: `demo-app` at `0123abc`; offered files sha256 `5d41402abc4b2a76b9719d911017c592ae2b6c8d0e1f2a3b4c5d6e7f8091a2b3`
- Fixture: `demo-app-settings` at `<fixture origin>`; data synthetic.
- Built by: builder agent; craft look by: a second agent that did not build it.

**Verdict rows**

| Row | Verdict | Check that produced it | Notes |
|---|---|---|---|
| legality | NOT RUN (does not apply: no rules engine) | none | |
| solvability | NOT RUN (does not apply: no puzzle) | none | |
| usability | reachability: PASS; discoverability: NOT RUN (no newcomer; nobody who did not build it tried it) | `uat.py` on the settings screen, both widths | |
| accessibility | PASS at the 24 px floor | `uat.py`: axe and hit areas | note: the "What counts as quiet?" link is 32 px tall, under the sweep's 44 px line |
| performance | NOT RUN (no check exists for this page) | none | |
| save and reload | PASS | the demo's own walk: turn quiet hours on, reload, still on | |
| physical device | UNKNOWN until a person checks it | none | |
| craft | 1 finding, listed below | a second agent's look at 4 viewport shots at 1:1 | |
| data truth | NOT RUN (does not apply: the page shows no counts) | none | |
| delight | the owner's | none | |

**Craft findings**
- Frames: 4 named viewport shots at 1:1, at desktop 1280 by 800 and phone 390 by 844, with the switch off and on;
  marks assist: none.
- Look at: a blank or partial render; clipping and overflow; cut-off or overlapping text; missing or placeholder
  art; a stretched aspect; a missing focus ring.
- Never judge: taste, delight, voice, or whether the words are good.
- Findings: phone, switch on; the helper text under the switch is cut off after one line; below the switch.
- Critic's notes: the moon icon reads as "quiet" at both sizes.
- Nobody looked at: dark mode; the message shown when saving fails.

**The six kinds of problem**

Correctness: the walk's reload check. Discoverability: not run. Accessibility: the sweep. Craft: one finding.
Delight: the owner's. Data truth: does not apply. Unchecked here: discoverability.

**Coverage**
- Engine: Chromium 153, simulated. Desktop 1280 by 800 (mouse, keyboard). Phone 390 by 844 (touch emulation).
- Input: simulated (emulated touch and synthetic key presses).
- Newcomer: none. Marks assist: none. Reduced motion: on.
- Physical phone: **UNKNOWN, not observed.**
- Real screen reader (NVDA, JAWS, VoiceOver): **UNKNOWN, not observed.**
- 400% zoom: **UNKNOWN, not observed.**
- A person doing it: **UNKNOWN, not observed.**
- Live data and sign-in: **not used, by design.**
- Friction counts: no journey ran. Known gaps: dark mode was not shot; the save-failure message was not shown.
  Times: checks 12 minutes, writing 9 minutes.

**Retest after a fix** (by hand): after the helper-text fix, `python3 uat.py <fixture origin>/settings` on the
settings screen only, with 0 problems; the phone shot with the switch on now shows the whole helper text. 6 minutes.
