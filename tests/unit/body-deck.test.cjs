"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDeck, introduction, walks } = require("../../lib/body/deck.cjs");

test("the walker sees just this goal and persona, never the outcome, oracle or next goal", () => {
  const [goal, next] = parseDeck(`---
personas: [phone-first-timer, daily-owner]
---
# A deck
## G1 · First
Find the count.
Tell me what you saw.
  **You'll know it worked when:** hidden outcome
**Oracle:** hidden-check
**State:** quiet
**Start:** /hidden
## G2 · Second
Hidden second task
**Persona:** keyboard-only
**You'll know it worked when:** enough
`.replaceAll("\n", "\r\n"));
  assert.equal(goal.text, "Find the count.\nTell me what you saw.");
  assert.equal(goal.outcome, "hidden outcome");
  assert.equal(goal.oracle, "hidden-check");
  assert.equal(goal.persona, "phone-first-timer");
  assert.equal(goal.start, "/hidden");
  assert.equal(goal.state, "quiet");
  assert.equal(next.persona, "keyboard-only");
  const text = introduction(goal);
  assert.match(text, /Find the count/);
  assert.doesNotMatch(text, /hidden|oracle|worked when|second|keyboard-only/i);
});

test("reject incomplete goals and paths in executable names", () => {
  assert.throws(() => parseDeck("## G1 · Title\nDo it"));
  assert.throws(() => parseDeck("## .. · Title\nDo it\n**You'll know it worked when:** yes"), /Invalid name/);
  assert.throws(() => parseDeck("## G1 · Title\nDo it\n**You'll know it worked when:** yes\n**Oracle:** ../other"));
});

test("tiny deck lists both walks with their defaults", () => {
  assert.deepEqual(walks("fixtures/tiny-app").map(g => [g.id, g.persona, g.state]), [
    ["G1", "phone-first-timer", "full"], ["G2", "daily-owner", "full"],
  ]);
});
