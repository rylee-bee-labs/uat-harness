# uat-harness backlog

> Status: Current (2026-11-02): it still tracks the game-deck line as PROCEEDING.

This file tracks work that was open in GitHub Issues here and was closed as not planned on
2026-10-07, so the issue queue could reach zero without losing the backlog. Every issue open in this
repository on 2026-10-07 is listed, newest first, whatever its size.

The issue bodies were not edited when they were closed. Everything under each heading is our own
summary.

To restart an item, reopen the linked issue or open a new one describing the change, and delete the
corresponding section here.

### #5 — Research: domain player drivers as replayable UAT evidence, without making UAT a game framework

- Issue: https://github.com/rylee-bee-labs/uat-harness/issues/5
- Opened: 2026-10-06 · Labels: none
- Status: PROCEEDING as the game-deck line only (owner decision 2026-10-30). It was tracked in [#47](https://github.com/rylee-bee-labs/uat-harness/issues/47), which closed as done on 2026-10-31.
- What the decision changed: #5 was parked on 2026-10-15, and the 2026-10-30 decision lifts that for game decks. A game repo owns its rules, tape and player, and borrows this repo's guarded browser. It does not lift the rule against a generic runtime API.

This issue asks for research: can uat-harness supply evidence for a player driver that a game or
other app owns, without learning that game's rules? It is not a build request, and nothing in it
should widen the driver's responsibilities.

It came out of a 2026-10-06 design session between Rylee and Sol on a VEFR "Pass the Controller" /
autoplay / troubleshooting idea. VEFR (a repo that is now archived) needed a player driver, plus
portable session and tape artifacts that VEFR itself owns.

- **The boundary:** uat-harness stays a general-purpose real-browser evidence collector. It must not
  learn VEFR maps, inventories, quests, combat, save formats or AI policy.
- **What the domain repo does:** drives its own app through a documented player/action seam.
- **What uat-harness supplies:** the real Chromium context, desktop and mobile surfaces, screenshots,
  video, Playwright trace, console and network evidence, and axe.
- **Artifacts:** the domain's own, such as a VEFR session capsule, action tape, or
  checkpoint/divergence report, sit beside the existing UAT artifacts rather than replace them.

Next step: nothing, until a second game repeats the same wiring. Then extract one shared function, not
a runtime API. The seam is documented in `docs/research/domain-driver-replay.md` ("Game decks") and
pinned by `tests/unit/library-seam.test.cjs`.
A proposal for one evidence record shared by app journeys and game replays, with a first slice that uses only
existing commands, is in `docs/research/opening-night-acceptance.md`.
