// E04: a page whose first answer is good on a desktop and bad on a phone must be reported for the
// phone, and a page that answers the same bad status to both must be reported once, by the desktop.
"use strict";

const { test, expect } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runDriver } = require("./helpers/run.cjs");
const { startHttpServer } = require("./helpers/servers.cjs");

const PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Status fixture</title></head><body><main><h1>Status fixture</h1></main></body></html>';

// 503 to a phone (the driver's touch pass emulates an iPhone 13), 200 to anything else; `both` fails everywhere.
function startStatusServer({ both = false } = {}) {
  return startHttpServer((req, res) => {
    const phone = /iPhone/i.test(req.headers["user-agent"] || "");
    res.writeHead(both || phone ? 503 : 200, { "content-type": "text/html" });
    res.end(PAGE);
  });
}

// The driver's own status wording. The browser's console echo of a failed load is a separate finding.
const says503 = (f) => /HTTP 503/.test(f.what);
const isPhone = (f) => /mobile|touch/i.test(f.where);
const problems = (list) => list.filter((f) => f.level === "problem");

async function drive(opts) {
  const app = await startStatusServer(opts);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "uat-e04-"));
  const res = await runDriver(`${app.origin}/`, out);
  app.close();
  expect(res.status, `driver exited ${res.status}\n${res.stderr}`).toBe(0);
  return JSON.parse(fs.readFileSync(path.join(out, "findings.json"), "utf8"));
}

test("E04: a page that answers 503 only to a phone is reported as a phone load failure, desktop stays clean", async () => {
  const report = await drive();

  expect(problems(report.findings.filter(isPhone)).filter(says503).map((f) => f.where)).toEqual(["mobile load"]);
  expect(problems(report.findings.filter((f) => !isPhone(f)))).toEqual([]);
});

test("E04: a page that answers 503 to both is reported once, by the desktop load", async () => {
  const report = await drive({ both: true });

  expect(report.findings.filter((f) => !isPhone(f)).filter(says503).map((f) => f.where)).toEqual(["load"]);
  expect(report.findings.filter(isPhone).filter(says503)).toEqual([]);
});
