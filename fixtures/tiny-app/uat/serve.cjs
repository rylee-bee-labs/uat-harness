"use strict";
const fs = require("node:fs");
const { UAT_STATE_DIR, UAT_STATE, UAT_PORT, UAT_NONCE } = process.env;
const file = UAT_STATE_DIR + "/count";
let count = UAT_STATE === "quiet" ? 0 : 1;
fs.writeFileSync(file, String(count));

require("node:http").createServer((req, res) => {
  if (req.url === "/.well-known/uat-fixture") {
    return res.end(JSON.stringify({ fixture_id: "tiny-counter", nonce: UAT_NONCE }));
  }
  if (req.method === "POST" && req.url === "/add") {
    fs.writeFileSync(file, String(++count));
    return res.end(String(count));
  }
  res.setHeader("Content-Type", "text/html");
  if (req.url === "/broken") {
    res.statusCode = 500;
    return res.end("<h1>Counter unavailable</h1>");
  }
  res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width">
    <title>Counter</title><style>body{font:24px system-ui;text-align:center}button{font:inherit;padding:16px}
      #extra{display:none} html[style*="dark"] #extra{display:block;background:white;color:black}
      #extra button{padding:0;width:60px;height:20px;font:14px system-ui}
      #short{width:60px;overflow:hidden;white-space:nowrap} #box{height:60px;overflow:hidden} #box div{height:60px;overflow:auto}</style>
    <script>document.documentElement.style.colorScheme = localStorage.theme || "light"</script>
    <main><h1>Counter</h1><p>${count}</p><button>Add one</button><div id="extra"><button>More</button><p id="short">Words that run out of room</p>
      <div id="box"><div tabindex="0" role="region" aria-label="Notes">One<br>Two<br>Three<br>Four</div></div></div>
      <span style="position:absolute;width:1px;height:1px;overflow:hidden">Said, not shown</span>
      <span style="position:absolute;inset:0;clip-path:inset(50%);pointer-events:none">Said over the top</span>
      <p style="width:40px;height:16px;margin:0;overflow:hidden;white-space:nowrap;clip-path:inset(50%)">Said where it stands</p></main>
    <script>
      document.querySelector('button').onclick = async () => {
        const response = await fetch('/add', {method:'POST'});
        document.querySelector('p').textContent = await response.text();
      };
    </script></html>`);
}).listen(Number(UAT_PORT), "127.0.0.1");
