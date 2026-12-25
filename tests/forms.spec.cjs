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

test("forms: a submit that draws another view at the same address does not pass its forms off as the page's own", async () => {
  const form = (n) => `<form action="/${n}"><input name="q" aria-label="${n}"><button>Send</button></form>`;
  const app = await startHttpServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    // The page draws its forms a moment after it loads, the second time as well as the first.
    res.end(`<main></main><script>
      const draw = (html) => { document.querySelector("main").innerHTML = html; };
      setTimeout(() => {
        draw(${JSON.stringify(form("one") + form("two"))});
        document.forms[0].onsubmit = (e) => { e.preventDefault(); draw(${JSON.stringify(form("search") + form("letter"))}); };
      }, 350);
    </script>`);
  });
  for (const address of ["/", "/#/start"]) {
    const from = app.requests.length;
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "uat-forms-"));
    const res = await runDriver(app.origin + address, out, { UAT_MAX_ELEMENTS: "1" });

    expect(res.status, res.stderr).toBe(0);
    expect(JSON.parse(res.stdout).counts.formsFilled).toBe(2);
    expect(app.requests.slice(from).map((r) => r.path).filter((p) => p !== "/"), address).toEqual(["/two"]);
  }
  app.close();
});

test("a control just under 44 px is never said to be 44: mouse, touch and form fields", async () => {
  const app = await startHttpServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<style>button, input { box-sizing: border-box; width: 80px; height: 43.6px; margin: 0; }</style>
      <form><button>Tall</button><input type="checkbox" name="ok"></form>`);
  });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "uat-size-"));
  const res = await runDriver(`${app.origin}/`, out, {});
  app.close();

  const sizes = JSON.parse(res.stdout).findings.filter((f) => /^Hit area/.test(f.what)).map((f) => `${f.where}: ${f.what.slice(12, 19)}`);
  expect(sizes).toEqual(['button "Tall": 80x43px', 'form #0 input[checkbox] "ok": 80x43px', 'button "Tall" (touch): 80x43px']);
});
