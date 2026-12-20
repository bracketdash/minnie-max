// Builds custom-elements.json from the JSDoc in minnie-max-controls.js. Run `npm run analyze`,
// which then runs tools/types.mjs to make the framework typings from the manifest.

// Leave out the internals: members starting with "_".
const hidePrivate = () => ({
  name: "hide-private",
  packageLinkPhase({ customElementsManifest }) {
    for (const mod of customElementsManifest.modules) {
      mod.declarations = (mod.declarations || []).filter((dec) => dec.kind === "class" && dec.tagName);
      for (const dec of mod.declarations) {
        dec.customElement = true;
        dec.superclass = { name: "HTMLElement" };
      }
      mod.exports = (mod.exports || []).filter((e) => e.kind === "custom-element-definition");
      for (const dec of mod.declarations) {
        if (dec.members) dec.members = dec.members.filter((x) => !x.name.startsWith("_"));
      }
    }
  },
});

export default {
  globs: ["minnie-max-controls.js"],
  outdir: ".",
  plugins: [hidePrivate()],
};
