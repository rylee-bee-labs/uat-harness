// The driver's forms pass, end to end against a local page.
"use strict";

const { test, expect } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runDriver } = require("./helpers/run.cjs");
const { startHttpServer } = require("./helpers/servers.cjs");

test("forms: each form is filled and sent, untyped fields included, after a submit left the page", async () => {
  const app = await startHttpServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(["one", "two"].map((n) => `<form action="/${n}"><input name="q" aria-label="${n}"><button>Send</button></form>`).join(""));
  });
  const sent = [];
  app.server.on("request", (req) => { if (/q=/.test(req.url)) sent.push(req.url); });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "uat-forms-"));
  const res = await runDriver(`${app.origin}/`, out, { UAT_MAX_ELEMENTS: "1" });
  app.close();

  expect(res.status, res.stderr).toBe(0);
  expect(JSON.parse(res.stdout).counts.formsFilled).toBe(2);
  expect(sent).toEqual(expect.arrayContaining(["/one?q=UAT+test+input", "/two?q=UAT+test+input"]));
});
