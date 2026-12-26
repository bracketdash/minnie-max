// Checks that run without a page: the package, the modules and the files agreeing.
//   node --test tests/node.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(join(ROOT, file), "utf8");
const pkg = JSON.parse(read("package.json"));

test("every file shows the package's version", () => {
  const MinnieMax = require("../minnie-max.js");
  assert.equal(MinnieMax.version, pkg.version);
  assert.ok(read("minnie-max.js").startsWith(`/*! MinnieMax v${pkg.version}:`));
  assert.ok(read("minnie-max-controls.js").startsWith(`/*! MinnieMax controls v${pkg.version}:`));
  assert.ok(read("minnie-max-controls.js").includes(`const VERSION = "${pkg.version}";`));
  assert.ok(read("minnie-max.d.ts").startsWith(`// Type definitions for MinnieMax ${pkg.version}\n`));
  assert.ok(read("minnie-max-controls.d.ts").startsWith(`// Type definitions for MinnieMax controls ${pkg.version}\n`));
  const major = pkg.version.split(".")[0];
  for (const file of ["README.md", "docs/index.html", "docs/guide.html"]) {
    const pins = read(file).match(/minnie-max@[\d.]+/g) || [];
    assert.ok(pins.length > 0, file + " has CDN links");
    for (const pin of pins) assert.equal(pin, "minnie-max@" + major, file);
  }
});

test("the package lists files that exist, and installs without a build", () => {
  for (const file of pkg.files) assert.ok(existsSync(join(ROOT, file)), file);
  const targets = Object.values(pkg.exports).flatMap((t) => (typeof t === "string" ? [t] : Object.values(t)));
  for (const file of [pkg.main, pkg.module, pkg.types, pkg.customElements, ...targets]) {
    assert.ok(existsSync(join(ROOT, file)), file);
  }
  assert.equal(pkg.dependencies, undefined, "nothing to install with it");
  assert.equal(pkg.workspaces, undefined);
  for (const script of ["prepare", "prepack", "install", "postinstall"]) assert.equal(pkg.scripts[script], undefined);
});

test("the engine works as a module, with the same class", async () => {
  const MinnieMax = require("../minnie-max.js");
  const mod = await import("../minnie-max.mjs");
  assert.equal(mod.default, MinnieMax);
  assert.equal(mod.MinnieMax, MinnieMax);
  const nim = new mod.default({
    getMoves: ({ state }) => [1, 2, 3].filter((n) => n <= state),
    getNextState: ({ state, player, move }) => ({ state: state - move, player: player === 1 ? 2 : 1 }),
    getStateScore: ({ state, player, lastPlayer }) => (state === 0 && lastPlayer === player ? 100 : 0),
    isGameOver: ({ state }) => state === 0,
    maxMovesAhead: 8,
    efforts: { medium: Infinity },
  });
  assert.equal((await nim.getScoredMoves(5, 1))[0].move, 1, "from 5, take 1 and leave 4");
});

test("the controls load without a page, and do nothing there", async () => {
  const MinnieMax = require("../minnie-max.js");
  const controls = require("../minnie-max-controls.js");
  assert.equal(controls.version, pkg.version);
  assert.equal(controls.MinnieMaxControls, null, "no element without a DOM");
  assert.equal(MinnieMax.mount, controls.mount);
  assert.equal(MinnieMax.bindSeats, controls.bindSeats);
  assert.equal(MinnieMax.bindTools, controls.bindTools);
  const rules = { getMoves: () => [], getNextState: () => ({}), getStateScore: () => 0 };
  assert.throws(() => new MinnieMax({ ...rules, el: {} }), /el must be an element on the page/);
  const mod = await import("../minnie-max-controls.mjs");
  assert.equal(mod.mount, controls.mount);
  assert.equal(mod.default, null);
  assert.equal(mod.version, pkg.version);
  assert.equal(mod.plugin, controls.plugin);
  assert.deepEqual(mod.labels, controls.labels);
});

test("with Playset, both are plugins", () => {
  const MinnieMax = require("../minnie-max.js");
  const controls = require("../minnie-max-controls.js");
  const Playset = require("playset");
  assert.ok(Playset.has("minniemax") && Playset.has("minniemax-controls"));
  assert.equal(Playset.MinnieMax, MinnieMax);
  assert.equal(Playset.plugins.minniemax.version, pkg.version);
  assert.deepEqual(controls.plugin.requires, ["minniemax"]);
  assert.match(pkg.peerDependencies.playset, /^\^1\./);
  assert.equal(pkg.peerDependenciesMeta.playset.optional, true, "Playset is optional");
});

test("the engine never touches the page", () => {
  const engine = read("minnie-max.js");
  for (const word of ["querySelector", "innerHTML", "attachShadow", "customElements", "HTMLElement"]) {
    assert.ok(!engine.includes(word), word);
  }
});

test("the bar's colors are its own or Playset's", () => {
  const walk = (dir) =>
    readdirSync(join(ROOT, dir)).flatMap((name) => {
      const path = dir ? dir + "/" + name : name;
      if (["node_modules", ".git", "_site", "package-lock.json"].includes(name)) return [];
      return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
    });
  const text = walk("").filter((f) => /\.(js|mjs|ts|json|html|css|md|yml)$/.test(f));
  assert.ok(text.length > 20);
  for (const file of text) {
    if (file === "tests/node.test.mjs") continue;
    const other = read(file).match(/--(?!minniemax-|ps-|_)[a-z]+-(?:accent|surface|line-strong)\b/g);
    assert.equal(other, null, file);
  }
});
