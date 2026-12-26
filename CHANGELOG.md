# Changelog

All notable changes to MinnieMax are written here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and MinnieMax uses [semantic versioning](https://semver.org/).

Versions before 7.0.0 are described in the [GitHub releases](https://github.com/bracketdash/minnie-max/releases).

## [Unreleased]

## [7.3.0] - 2026-12-26

### Added

- **`MinnieMax.bindTools(minnie, options)`** runs the buttons a page has beside its board: Undo, handing the turn over, Edit board / Done, and Clear. They're your own elements. They say the right thing, turn off when they can't be used, and Done always works when nothing was changed. It's in `minnie-max-controls.js`. [The guide](https://bracketdash.github.io/minnie-max/guide.html#the-buttons) shows how.
- **`onChange` says what changed.** `before` is the step a new one was just added to, so a page knows when to animate a move, and it's `null` after Undo, New Game, a setting or a reload. `stepped` is true whenever the game is at another step. Functions added with `on("change")` get them too.
- **`suggest(draw)`**: draws the board now, and again with the best moves once they're ready.
- **`isPast(state)`**: has the game already moved on from this state? For a `getMoves` that lists only the most promising moves, which has to list them all for those.
- **`isEdited`**: is the board being edited different from how it started?

## [7.2.0] - 2026-12-23

### Added

- **`forceHighlight`** keeps _Highlight best move_ on: its checkbox is ticked and grayed out, and `highlight` is always `true`. Give it `true`, or a sentence saying why, which the control bar shows as a tooltip and behind a small "?" that works by tap and by keyboard. The player's own choice is kept for when it's off again.

## [7.1.0] - 2026-12-23

### Added

- **`getSuggestions()`**: the moves to show on the board now, best first, or `null` when there are none to show: _Highlight best move_ is off, it's MinnieMax's turn, the game is over, or it changed while MinnieMax was thinking. One call in place of the checks a page used to write around `getScoredMoves()`, which works as before.
- **Editing the board.** `startEditing()` gives the page a draft to change (also at `editing`), and `stopEditing()` puts it into the game as a step Undo can take back. The game waits meanwhile, and a move, Undo or New Game drops the draft. `cancelEditing()` drops it too, and `switchTurn()` gives the turn to the other player, in the draft or in the game. [The guide](https://bracketdash.github.io/minnie-max/guide.html#editing-the-board) has an example.
- **`MinnieMax.readScore(entry, winScore)`** says whether a scored move wins, loses or neither, and how many moves away that is.

## [7.0.2] - 2026-12-23

### Fixed

- `import { plugin, version, labels } from "minnie-max/controls"` works. The types listed them, but the ES module didn't export them.

### Changed

- **The docs site's theme switch has a system mode**: it moves through light, dark and system (follow the device), which is where everyone starts, and a tooltip says the mode and what a tap does next ("Light mode — click for dark"). The examples get the same from Playset's `<ps-theme-toggle>`.

## [7.0.1] - 2026-12-20

### Changed

- **MinnieMax is on npm**: `npm install minnie-max`. The docs now install from npm, and their CDN links use jsDelivr's npm address (`cdn.jsdelivr.net/npm/minnie-max@7/…`).

### Changed

- The site: long links wrap on phones instead of widening the page, and the home page leaves the reference to the guide instead of repeating it.

## [7.0.0] - 2026-12-20

### Changed

- **MinnieMax is now two files.** `minnie-max.js` is the engine alone: it never touches the page, so it runs the same in a browser, in Node and in a worker. The control bar moved to `minnie-max-controls.js`. A page that passes `el` loads both, the engine first; without the second file, `el` throws an error that says so.
- **The control bar's colors are `--minniemax-*` custom properties**, such as `--minniemax-accent` and `--minniemax-surface`, in place of `--hl-*`. With none set, the bar has its own light and dark colors, following the page's `color-scheme`.
- The repo is laid out as a package: the site is in `docs/`, the tests in `tests/`. `demo.html` is now `docs/examples/tic-tac-toe.html`.

### Added

- **`<minnie-max-controls>`**, the control bar as a custom element. Pass it as `el` or set its `engine` property. It has `sides` (the players' names), `labels` (its words), `hide-players` and `hide-highlight`, and `::part()` names for styling. `el` still takes any other element, as before.
- **Events on the engine.** `on("change", fn)` and `on("thinking", fn)`, with `off()`, so any number of parts of a page can follow a game.
- **`isThinking(player)` and `canUndo()`**, for building your own controls.
- **Playset plugins.** On a page with [Playset](https://bracketdash.github.io/playset/), the engine is the `minniemax` plugin (`Playset.MinnieMax`) and the control bar is `minniemax-controls` (`Playset.MinnieMaxControls`). The bar takes Playset's `--ps-*` colors, and `MinnieMax.bindSeats(minnie, seats)` ties a `<ps-seats>` element to a game. Playset stays optional.
- **A package.** `package.json` with `minnie-max` and `minnie-max/controls` entry points, ES module wrappers, TypeScript definitions (`MinnieMax<State, Move>`), a custom elements manifest, and template typings for React, Vue and Svelte.
- A guide and two more examples on the site: Four in a Row (with Playset) and Nim (the engine with Playset's controls).
- An MIT license file.
- Tooling: Prettier, browser tests for the control bar, axe checks on the docs, type checks, CI, a Pages build and release-it.

### Removed

- `logo.png`. The site's `docs/assets/logo.webp` is the logo.

### Upgrading from 6

1. Add `<script src="minnie-max-controls.js"></script>` after `minnie-max.js` on pages that pass `el`.
2. Rename any `--hl-*` properties you set for the bar to `--minniemax-*`.

Nothing else changes: the config, the methods, saved games and saved choices are the same.

[Unreleased]: https://github.com/bracketdash/minnie-max/compare/v7.3.0...HEAD
[7.3.0]: https://github.com/bracketdash/minnie-max/compare/v7.2.0...v7.3.0
[7.2.0]: https://github.com/bracketdash/minnie-max/compare/v7.1.0...v7.2.0
[7.1.0]: https://github.com/bracketdash/minnie-max/compare/v7.0.2...v7.1.0
[7.0.2]: https://github.com/bracketdash/minnie-max/compare/v7.0.1...v7.0.2
[7.0.1]: https://github.com/bracketdash/minnie-max/compare/v7.0.0...v7.0.1
[7.0.0]: https://github.com/bracketdash/minnie-max/compare/v6.2.1...v7.0.0
