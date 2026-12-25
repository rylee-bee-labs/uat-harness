// The record as one short page: a draft of the offer receipt (docs/offer-receipt.md), with its ten rows. Pure.
// It fills in what a command can know and says "nobody" everywhere else. Craft and delight are never filled in.
"use strict";

const { ROWS } = require("./record.cjs");

const cell = (s) => String(s).replace(/\s+/g, " ").replace(/\|/g, "/");

// One question in one or two words. Attempts that differ are all named, in order: a later pass hides nothing.
function said(record, id) {
  const all = record.rows.filter((r) => r.id === id).map((r) => r.verdict);
  return new Set(all).size === 1 ? all[0] : all.join(", then ");
}

// What the attempts of one question say, once each and in order.
const each = (q, key) => [...new Set(q.rows.map((r) => r[key]).filter(Boolean))].join(", then ");

function render(request, record) {
  const asked = request.questions.map((q) => ({ ...q, verdict: said(record, q.id), rows: record.rows.filter((r) => r.id === q.id) }));
  const line = (q) => `${q.ask} ${q.verdict}${each(q, "reason") ? ` (${each(q, "reason")})` : ""}`;
  const failed = asked.filter((q) => q.verdict.includes("FAIL")).map(line);
  failed.push(...record.noticed.map((n) => `nobody asked, but the ${n.run} run also failed "${n.answer}" (${n.reason})`));
  const open = asked.filter((q) => !/^(PASS|FAIL)$/.test(q.verdict)).map(line);
  const list = (items) => (items.length ? items.map((x) => `\n  - ${x}`).join("") : " none");
  const L = [
    `# ${request.product}: offer receipt (draft)`, "",
    "A command wrote this draft from what the testers left behind. It is evidence, not a pass or a fail for the build.", "",
    `- Failed:${list(failed)}`,
    `- Not run or not settled:${list(open)}`,
    "- Only a person can check: delight, a real phone, a real screen reader", "",
    "**The build**", "",
    `- Offered: ${record.offered}`,
    `- Build: ${record.build.label}; ${record.build.files} files, sha256 \`${record.build.sha256}\``,
    `- Fixture: \`${record.fixture}\`; made-up data`,
    "- Built by: not recorded here; craft look by: nobody", "",
    "| Row | Verdict | Check that produced it | Notes |", "|---|---|---|---|",
  ];
  for (const row of [...ROWS.slice(0, -1), "craft", ROWS.at(-1), "delight"]) {
    const mine = asked.filter((q) => q.row === row);
    const notes = mine.map((q) => `${q.ask} ${each(q, "observed")}`.trim());
    const checks = row === "physical device" ? [] : [...new Set(mine.flatMap((q) => q.rows.map((r) => r.source)).filter(Boolean))];
    const verdict = row === "delight" ? "the owner's"
      : row === "physical device" ? "UNKNOWN until a person checks it"
        : row === "craft" ? "NOT RUN (nobody looked at the frames)"
          : mine.length ? mine.map((q) => (mine.length > 1 ? `${q.id}: ${q.verdict}` : q.verdict)).join("; ") : "NOT RUN (nobody asked)";
    L.push(`| ${row} | ${cell(verdict)} | ${cell(checks.join("; ") || "none")} | ${cell(notes.join("; "))} |`);
  }
  L.push("", "**How it was asked**", "");
  for (const q of asked) {
    const r = q.rows.find((x) => x.sees) || {};
    L.push(`- ${q.id}: ${r.sees ? `the tester sees what ${r.sees === "player" ? "a player sees" : "only the rules know"}; ${r.discovery}${r.with ? `; ${r.with}` : ""}${r.on ? `; ${r.on}` : ""}` : "nobody tried"}`);
  }
  L.push("", "**Coverage**", "",
    `- ${record.conclusive.length} of ${record.requested.length} questions settled; coverage ${record.execution.coverage}.`,
    ...record.execution.runs.map((r) => `- Run ${r.run}, attempt ${r.attempt}: ${r.ended}, exit ${r.exit}, ${r.seconds} s.`),
    ...(record.inconsistent.length ? [`- Passed once and failed once, so look into it: ${record.inconsistent.join(", ")}.`] : []),
    ...record.rejected.map((x) => `- Not counted: ${x.run}${x.answer ? `, ${x.answer}` : ""}: ${x.why}.`),
    "- Physical phone, a real screen reader, 400% zoom, a person doing it: **UNKNOWN, not observed.**",
    "- Live data and sign-in: **not used, by design.**", "",
    "**Do it again**", "",
    ...request.runs.map((r) => `- \`${r.command.join(" ")}\``), "");
  return L.join("\n");
}

module.exports = { render };
