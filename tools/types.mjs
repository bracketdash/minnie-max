// Make the framework typings in types/ from custom-elements.json: `npm run analyze`.
//   types/jsx.d.ts     React, Preact, Solid and other JSX
//   types/vue.d.ts     Vue
//   types/svelte.d.ts  Svelte
// The generators get a trimmed copy of the manifest: no read-only members (they
// aren't props), and each event typed by its detail, since they add CustomEvent<…>.
import { readFileSync, writeFileSync } from "node:fs";
import { generateJsxTypes } from "custom-element-jsx-integration";
import { generateVuejsTypes } from "custom-element-vuejs-integration";
import { generateSvelteTypes } from "custom-element-svelte-integration";

const manifest = JSON.parse(readFileSync(new URL("../custom-elements.json", import.meta.url), "utf8"));

for (const mod of manifest.modules) {
  mod.declarations = (mod.declarations || []).filter((d) => d.customElement);
  for (const el of mod.declarations) {
    el.members = (el.members || []).filter((m) => !m.readonly && m.kind === "field");
    for (const ev of el.events || []) {
      const detail = /^CustomEvent<([\s\S]*)>$/.exec(ev.type?.text || "");
      if (detail) ev.type = { text: detail[1] };
      else delete ev.type;
    }
  }
}

const options = { outdir: "./types", hideLogs: true };
generateJsxTypes(manifest, { ...options, fileName: "jsx.d.ts" });
generateVuejsTypes(manifest, { ...options, fileName: "vue.d.ts" });
generateSvelteTypes(manifest, { ...options, fileName: "svelte.d.ts" });

// Fix up the Svelte file, which the generator writes for Svelte 4 and a JSX setup:
// add Svelte 5's onchange beside on:change, drop the JSX references (Svelte has no
// JSX namespace), and make svelteHTML global so it reaches Svelte's own.
const sveltePath = new URL("../types/svelte.d.ts", import.meta.url);
let svelte = readFileSync(sveltePath, "utf8")
  .replace(/^(\s*)"on:([\w-]+)"\?: (.*)$/gm, '$1"on:$2"?: $3\n$1on$2?: $3')
  .replace(/JSX\.Element/g, "unknown")
  .replace(/JSX\.CSSProperties/g, "string")
  .replace(
    /^declare namespace svelteHTML \{([\s\S]*?)^\}/m,
    (m, body) => `declare global {\n  namespace svelteHTML {${body.replace(/^/gm, "  ").trimEnd()}\n  }\n}`,
  );
writeFileSync(sveltePath, svelte);

console.log("Wrote types/jsx.d.ts, types/vue.d.ts and types/svelte.d.ts.");
