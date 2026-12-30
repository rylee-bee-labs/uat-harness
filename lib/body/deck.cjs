"use strict";
const fs = require("node:fs");
const path = require("node:path");

function read(file) {
  return fs.readFileSync(file, "utf8");
}

function name(value) {
  if (!/^[\w-]+[.\w-]*$/.test(value)) throw Error("Invalid name");
  return value;
}

function markdown(source) {
  const text = source.replaceAll("\r\n", "\n").trim();
  const header = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!header) return [{}, text];
  const fields = Object.fromEntries(header[1].split("\n").filter(Boolean).map(line => {
    const pair = line.match(/^([\w-]+):\s*(.*)$/);
    if (!pair) throw Error("Invalid front matter");
    return pair.slice(1);
  }));
  return [fields, text.slice(header[0].length).trim()];
}

function parseDeck(source) {
  const [meta, body] = markdown(source);
  const sections = body.split(/^##[ \t]+/m).slice(1);
  if (!sections.length) throw Error("Empty deck");
  return sections.map(section => {
    const [heading, ...lines] = section.split("\n");
    const [, id, title] = heading.match(/^(\S+)\s+·\s+(.+)$/) || [];
    const first = lines.findIndex(line => line.trimStart().startsWith("**"));
    const text = lines.slice(0, first).join("\n").trim();
    const fields = Object.fromEntries(lines.slice(first).flatMap(line => {
      const match = line.trim().match(/^\*\*([^:]+):\*\*\s*(.*)$/);
      return match ? [match.slice(1)] : [];
    }));
    const outcome = fields["You'll know it worked when"] || fields["You’ll know it worked when"];
    if (!id || !text || !outcome || text.includes("**")) throw Error("Invalid goal");
    const persona = fields.Persona || meta.persona || meta.personas?.match(/[\w-]+/)?.[0] || "phone-first-timer";
    return { id: name(id), title, text, outcome, oracle: fields.Oracle && name(fields.Oracle),
      persona: name(persona), state: fields.State || meta.state, start: fields.Start || "/" };
  });
}

function settings(app) {
  return JSON.parse(read(path.join(app, "uat/settings.json")));
}

function walks(app, config = settings(app)) {
  const dir = path.join(app, "uat/decks");
  const goals = fs.readdirSync(dir).filter(f => f.endsWith(".md")).sort()
    .flatMap(f => parseDeck(read(path.join(dir, f))));
  if (new Set(goals.map(g => g.id)).size !== goals.length) throw Error("Duplicate walk");
  for (const goal of goals) goal.state ??= config.states[0];
  return goals;
}

function character(persona) {
  const [fields, text] = markdown(read(path.join(__dirname, "../../personas", name(persona) + ".md")));
  return { ...fields, text };
}

function introduction(goal) {
  const who = character(goal.persona);
  return [goal.text, goal.persona + " — " + who.text,
    "Use node uat_body.cjs with one verb. Open each PNG before acting.",
    "see [--marks] | type WORDS | key Tab | back | wait 2 | note WORDS",
    who.hands === "keyboard" ? "Keys only." : "tap X Y | tap NUMBER | hold X Y | drag X Y X2 Y2 | scroll down|up|left|right [px] | pick WORDS (from an open list)",
    goal.id ? "" : "go /path", "done ANSWER | giveup REASON"].filter(Boolean).join("\n");
}

module.exports = { parseDeck, walks, settings, character, introduction };
