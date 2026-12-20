// Run every check: npm test (or node tests/run.mjs).
//
//   1. The browser tests (tests/controls.html and tests/playset.html) in headless Chrome.
//   2. Accessibility: axe-core's WCAG 2.2 AA and best-practice rules on each docs page,
//      light and dark, phone and desktop. Any script error or missing file on those
//      pages fails as well.
//   3. The engine's checks (tests/engine.test.js) and the Node checks (tests/*.test.mjs).
//
// Node 22+ serves the repo itself and drives Chrome over the DevTools protocol, so the
// only package it uses is axe-core. Chrome is found at the usual places, or set CHROME
// to its path. Exits with code 1 if any check fails.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  res.end(readFileSync(file));
});

let failed = false;

async function browser() {
  const chromePath = findChrome();
  if (!chromePath) throw new Error("Chrome not found: set CHROME to its path.");
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const profile = mkdtempSync(join(tmpdir(), "minniemax-tests-"));
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  try {
    // Chrome writes the port it picked into the profile. A busy CI machine can take a while to start it.
    let url;
    const until = Date.now() + 30000;
    while (!url && Date.now() < until) {
      try {
        const cdp = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0].trim();
        url = (await (await fetch(`http://127.0.0.1:${cdp}/json`)).json()).find(
          (t) => t.type === "page",
        )?.webSocketDebuggerUrl;
      } catch {}
      if (!url) await sleep(200);
    }
    if (!url) throw new Error("Chrome didn't start within 30 seconds.");
    const ws = new WebSocket(url);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let id = 0;
    const pending = new Map();
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
    });
    const send = (method, params = {}) =>
      new Promise((res) => {
        const i = ++id;
        pending.set(i, res);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    const evaluate = async (expression) =>
      (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const problems = [];
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.method === "Runtime.exceptionThrown")
        problems.push(
          m.params.exceptionDetails.exception?.description?.split("\n")[0] || m.params.exceptionDetails.text,
        );
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error")
        problems.push(m.params.entry.text + (m.params.entry.url ? " " + m.params.entry.url : ""));
    });
    await send("Runtime.enable");
    await send("Log.enable");

    // A phone, then a computer: the panes and header behave differently on each.
    const runs = [
      ["controls, phone", 375, 812, "controls.html"],
      ["controls, desktop", 1440, 820, "controls.html"],
      ["with Playset", 1440, 820, "playset.html"],
    ];
    for (const [label, width, height, page] of runs) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: `http://127.0.0.1:${port}/tests/${page}?t=${Date.now()}` });
      let r = null;
      for (let i = 0; i < 60 && !r; i++) {
        await sleep(250);
        r = await evaluate("JSON.stringify(window.testResults || null)")
          .then((v) => v && JSON.parse(v))
          .catch(() => null);
      }
      if (!r) {
        failed = true;
        console.log(`TIME browser (${label}): didn't finish`);
        continue;
      }
      if (r.failed) failed = true;
      console.log(
        `${r.failed ? "FAIL" : "ok  "} browser (${label}, ${width}px): ${r.passed} passed, ${r.failed} failed${r.failed ? "\n     " + r.failures.join("\n     ") : ""}`,
      );
    }

    // Accessibility on the docs pages.
    const axe = readFileSync(join(ROOT, "node_modules", "axe-core", "axe.min.js"), "utf8");
    const pages = [
      "docs/index.html",
      "docs/guide.html",
      "docs/examples/index.html",
      "docs/examples/tic-tac-toe.html",
      "docs/examples/connect-four.html",
      "docs/examples/nim.html",
    ];
    const views = [
      ["light", 1440, 820],
      ["dark", 1440, 820],
      ["light", 375, 812],
      ["dark", 375, 812],
    ];
    const AXE = {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      resultTypes: ["violations"],
    };
    for (const page of pages) {
      const found = new Map();
      for (const [scheme, width, height] of views) {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        problems.length = 0;
        await send("Page.navigate", { url: `http://127.0.0.1:${port}/${page}?t=${Date.now()}` });
        for (let i = 0; i < 40 && !(await evaluate("document.readyState === 'complete' && !!window.MinnieMax")); i++)
          await sleep(100);
        await evaluate(
          `document.documentElement.dataset.psTheme = document.documentElement.dataset.theme = "${scheme}"; new Promise((r) => setTimeout(r, 300))`,
        );
        await evaluate(axe);
        const run = async (what) => {
          const v = JSON.parse(
            await evaluate(
              `axe.run(document, ${JSON.stringify(AXE)}).then((r) => JSON.stringify(r.violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 4) }))))`,
            ),
          );
          for (const x of v) {
            const key = x.id;
            if (!found.has(key)) found.set(key, { ...x, where: new Set() });
            found.get(key).where.add(`${scheme} ${width}px${what}`);
          }
        };
        await run("");
        // Then with the help window open, if the page has one.
        if (
          await evaluate(
            `(() => { const h = document.querySelector("ps-help"); if (!h) return false; h.open(); return true; })()`,
          )
        ) {
          await sleep(600); // the window fades in: wait for its real colors
          await run(", help open");
          await evaluate(`document.querySelector("ps-help").close()`);
        }
        for (const p of problems) {
          if (!found.has(p)) found.set(p, { id: "page error", help: p, nodes: [], where: new Set() });
          found.get(p).where.add(`${scheme} ${width}px`);
        }
      }
      if (found.size) failed = true;
      const list = [...found.values()].map(
        (x) =>
          `${x.id}: ${x.help}\n       ${[...x.where].join("; ")}${x.nodes.length ? "\n       " + x.nodes.join(" | ") : ""}`,
      );
      console.log(
        `${found.size ? "FAIL" : "ok  "} axe ${page}: ${found.size ? found.size + " problems\n     " + list.join("\n     ") : "no problems in light, dark, phone or desktop"}`,
      );
    }
  } finally {
    chrome.kill();
    server.close();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  }
}

try {
  await browser();
} catch (e) {
  failed = true;
  console.log("FAIL browser: " + e.message);
}

const engine = spawnSync(process.execPath, [join(ROOT, "tests", "engine.test.js")], { encoding: "utf8" });
console.log(`${engine.status ? "FAIL" : "ok  "} engine: ${engine.stdout.trim().split("\n").pop()}`);
if (engine.status) {
  failed = true;
  console.log(engine.stdout + engine.stderr);
}

const tests = readdirSync(join(ROOT, "tests"))
  .filter((f) => f.endsWith(".test.mjs"))
  .map((f) => join(ROOT, "tests", f));
const node = spawnSync(process.execPath, ["--test", ...tests], { encoding: "utf8" });
const summary = (node.stdout.match(/^[#ℹ] (pass|fail) \d+$/gm) || []).map((l) => l.slice(2)).join(", ");
console.log(`${node.status ? "FAIL" : "ok  "} node: ${summary}`);
if (node.status) {
  failed = true;
  console.log(node.stdout);
}

process.exitCode = failed ? 1 : 0;
