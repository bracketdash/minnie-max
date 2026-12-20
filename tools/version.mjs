// Write a version into every file that shows it: node tools/version.mjs 7.1.0
// release-it runs this after it bumps package.json (see .release-it.json), and
// `npm test` checks that the files agree.
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version || "")) {
  console.error("Usage: node tools/version.mjs <x.y.z>");
  process.exit(1);
}
const [major] = version.split(".");
const VER = String.raw`\d+\.\d+\.\d+(?:-[\w.]+)?`;

const edits = {
  "minnie-max.js": [
    [new RegExp(`MinnieMax v${VER}`), `MinnieMax v${version}`],
    [new RegExp(`static version = "${VER}";`), `static version = "${version}";`],
  ],
  "minnie-max-controls.js": [
    [new RegExp(`MinnieMax controls v${VER}`), `MinnieMax controls v${version}`],
    [new RegExp(`const VERSION = "${VER}";`), `const VERSION = "${version}";`],
  ],
  "minnie-max.d.ts": [
    [new RegExp(`Type definitions for MinnieMax ${VER}`), `Type definitions for MinnieMax ${version}`],
  ],
  "minnie-max-controls.d.ts": [
    [
      new RegExp(`Type definitions for MinnieMax controls ${VER}`),
      `Type definitions for MinnieMax controls ${version}`,
    ],
  ],
};
// CDN links pin the major version: minnie-max@7
for (const file of ["README.md", "docs/index.html", "docs/guide.html"]) {
  edits[file] = [
    [/minnie-max@\d+(?![\d.])/g, `minnie-max@${major}`],
    [new RegExp(`&quot;${VER}&quot;`, "g"), `&quot;${version}&quot;`],
    [new RegExp(`\`"${VER}"\``, "g"), `\`"${version}"\``],
  ];
}

for (const [file, list] of Object.entries(edits)) {
  const url = new URL("../" + file, import.meta.url);
  let text = readFileSync(url, "utf8");
  const before = text;
  for (const [find, replace] of list) text = text.replace(find, replace);
  if (text !== before) writeFileSync(url, text);
  console.log(`${text === before ? "same   " : "updated"} ${file}`);
}
