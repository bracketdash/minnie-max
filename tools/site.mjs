// Build the GitHub Pages site in _site/: npm run site.
//
// docs/ becomes the site's root, with the library files beside it. In the repo the pages link
// the library one folder up (../minnie-max.js, so they work straight from disk); here those
// links lose one ../ to match.
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");
const LIBRARY = [
  "minnie-max.js",
  "minnie-max.mjs",
  "minnie-max.d.ts",
  "minnie-max-controls.js",
  "minnie-max-controls.mjs",
  "minnie-max-controls.d.ts",
  "custom-elements.json",
];

rmSync(OUT, { recursive: true, force: true });
cpSync(join(ROOT, "docs"), OUT, { recursive: true });
for (const file of LIBRARY) cpSync(join(ROOT, file), join(OUT, file));

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

let rewritten = 0;
for (const file of walk(OUT).filter((f) => f.endsWith(".html"))) {
  const before = readFileSync(file, "utf8");
  const after = before.replace(
    /((?:\.\.\/)+)(minnie-max(?:-controls)?\.(?:js|mjs|d\.ts)|custom-elements\.json)\b/g,
    (m, ups, name) => ups.slice(3) + name,
  );
  if (after !== before) {
    writeFileSync(file, after);
    rewritten++;
  }
}

writeFileSync(join(OUT, ".nojekyll"), "");
console.log(`Built ${relative(ROOT, OUT)}/ (${rewritten} pages relinked).`);
