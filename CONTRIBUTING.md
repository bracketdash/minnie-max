# Contributing to MinnieMax

Thanks for helping. MinnieMax is small on purpose: one engine, one control bar, and nothing a game doesn't need.

## Ground rules

- **Plain files.** `minnie-max.js` and `minnie-max-controls.js` are written by hand and shipped as they are: no build step, and no dependencies for people who use MinnieMax. The dev tools (Prettier, axe, the manifest analyzer, TypeScript, release-it) are dev dependencies only.
- **The engine never touches the page.** No `document`, no elements, no CSS in `minnie-max.js`: a test checks. Anything people see or tap goes in the controls.
- **The controls only use the engine's public API.** If the bar needs something, the engine gets a method or an event for it, so anyone's own controls can do the same.
- **Nothing depends on Playset.** MinnieMax works alone. With Playset on the page it registers as plugins and reads Playset's `--ps-*` colors, and that's all.
- **Real controls.** Buttons and checkboxes, usable from the keyboard, readable in light and dark, at 375px wide.
- **The search stays honest.** A change to the engine keeps its answers equal to a plain minimax at the same depth: the tests compare them.

## Working on it

```sh
npm install
npm start              # the docs at http://localhost:8080/docs/, and tests/
npm test               # browser tests and axe checks in headless Chrome, then the engine and package checks
npm run check:types    # type-check the definitions and the framework typings
npm run format         # Prettier; CI runs format:check
```

The tools need Node 22 or newer and Chrome (set `CHROME` to its path if it isn't found). `node tests/engine.test.js` runs the engine's tests alone, with nothing installed.

The repo:

| Path                                                | What it is                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `minnie-max.js`, `minnie-max.mjs`                   | The engine, and its ES module wrapper                                                      |
| `minnie-max-controls.js`, `minnie-max-controls.mjs` | The control bar element, `bindSeats`, and its wrapper                                      |
| `minnie-max.d.ts`, `minnie-max-controls.d.ts`       | Their types, written by hand                                                               |
| `custom-elements.json`, `types/`                    | Generated from the JSDoc in `minnie-max-controls.js` by `npm run analyze`; don't edit them |
| `docs/`                                             | The site, published to GitHub Pages: home page, guide and examples                         |
| `tests/`                                            | The engine's tests, the browser tests, the package and type checks, and the runner         |
| `tools/`                                            | The dev server, the Pages build, the typings and the version script                        |

When you add or change something:

1. Update the code. For the element, keep its JSDoc (`@attr`, `@csspart`, `@cssprop`) up to date and run `npm run analyze`.
2. Update the types in the `.d.ts` beside it.
3. Document it in the guide (`docs/guide.html`).
4. Add checks: `tests/engine.test.js` for the engine, `tests/controls.html` for the bar, `tests/playset.html` for anything to do with Playset. When you fix a bug, add the check that would have caught it.
5. Add a line under "Unreleased" in `CHANGELOG.md`.

CI fails if Prettier would change anything, if `custom-elements.json` or `types/` are out of date, if the types don't check, or if any test or axe check fails.

## Releasing

```sh
npm run release            # asks which version; or: npm run release -- minor
```

release-it runs every check, bumps the version in `package.json`, writes it into the files that show it (`tools/version.mjs`), moves the "Unreleased" notes in `CHANGELOG.md` under the new version, commits, tags `vX.Y.Z`, pushes and makes the GitHub release. It doesn't publish to npm, since npm asks for a code from an authenticator. After the release, run `npm publish`, signed in with `npm login`. jsDelivr and unpkg pick the new version up from npm by themselves. The release needs a clean `main` and a `GITHUB_TOKEN` (`GITHUB_TOKEN=$(gh auth token) npm run release`). Add `--dry-run` to see what it would do.

## Writing style

Plain, friendly American English, short sentences. Docs say why, not only what. MinnieMax is "it".
