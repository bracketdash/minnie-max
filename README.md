# MinnieMax

[![Test](https://github.com/bracketdash/minnie-max/actions/workflows/test.yml/badge.svg)](https://github.com/bracketdash/minnie-max/actions/workflows/test.yml)

A look-ahead engine for two-player, turn-based games with no hidden information or dice. You describe the rules in a few small functions; MinnieMax suggests the best move, plays either side or both, and keeps the game's history, saved between visits. A control bar element comes with it, for players to choose who plays each side.

<img src="docs/assets/logo.webp" alt="The MinnieMax logo" width="240" />

**[Try it on the MinnieMax site](https://bracketdash.github.io/minnie-max/)** · [Guide](https://bracketdash.github.io/minnie-max/guide.html) · [Examples](https://bracketdash.github.io/minnie-max/examples/)

- **Two small files, no dependencies, no build step.** About 14 KB gzipped for the engine and 7 for the control bar. A page that uses them works opened straight from disk.
- **The engine stands alone.** `minnie-max.js` never touches the page, so it runs in a browser, in Node or in a worker, with your own controls or none.
- **The control bar is a web component.** `<minnie-max-controls>` works on a plain page and in any framework, with real buttons and a real checkbox, in light and dark.
- **It plays well with [Playset](https://bracketdash.github.io/playset/).** With Playset on the page, MinnieMax is two Playset plugins, and the control bar takes Playset's look. Playset is optional: MinnieMax doesn't need it.
- **Typed.** TypeScript definitions, a custom elements manifest and template typings for React, Vue and Svelte come with it.

## Getting started

Download [`minnie-max.js`](https://raw.githubusercontent.com/bracketdash/minnie-max/main/minnie-max.js) and [`minnie-max-controls.js`](https://raw.githubusercontent.com/bracketdash/minnie-max/main/minnie-max-controls.js) and put them next to your page. Or link them through jsDelivr: `https://cdn.jsdelivr.net/npm/minnie-max@7/minnie-max.js` and `https://cdn.jsdelivr.net/npm/minnie-max@7/minnie-max-controls.js`.

```html
<minnie-max-controls></minnie-max-controls>

<script src="minnie-max.js"></script>
<script src="minnie-max-controls.js"></script>
<script>
  const minnie = new MinnieMax({
    el: document.querySelector("minnie-max-controls"), // the control bar
    localStorageKey: "my-game", // where the game is saved

    // The rules. Player 1 moves first.
    initialState: {/* your starting position, as plain data */},
    getMoves: ({ state, player }) => [/* every legal move */],
    getNextState: ({ state, player, move }) => ({ state: nextState, player: nextPlayer }),
    getStateScore: ({ state, player }) => 0, // how good this is for `player`
    isGameOver: ({ state }) => false,

    // Runs at the start and after every change: draw the board, then ask for advice.
    onChange: ({ minnie }) => {
      draw(minnie.getState());
      minnie.getSuggestions().then((moves) => {
        if (moves) highlight(moves[0].move); // moves[0] is the best; null when there's nothing to show
      });
    },
  });
</script>
```

When a player moves, work out the next step and push it. That saves the game and runs `onChange` again:

```js
const next = minnie.getNextState({ ...minnie.getState(), move });
minnie.pushState(next.state, next.player);
```

That's a whole game: MinnieMax plays whichever side the control bar says, at Low, Mid or High effort, and New Game and Undo Move work. The [Tic-Tac-Toe example](docs/examples/tic-tac-toe.html) is this in one small page.

### With npm

```sh
npm install minnie-max
```

```js
import MinnieMax from "minnie-max";
import "minnie-max/controls"; // defines <minnie-max-controls>; leave it out for the engine alone
```

`require("minnie-max")` works too.

## The engine alone

Leave out `el` and the second script, and nothing is drawn. Everything the control bar does is a line of the engine's:

```js
const minnie = new MinnieMax({ ...rules, p2: "high", onChange: draw });

newGameButton.onclick = () => minnie.newGame();
undoButton.onclick = () => minnie.undo();
levelSelect.onchange = () => (minnie.p2 = levelSelect.value); // "manual", "low", "medium" or "high"

minnie.on("change", () => (undoButton.disabled = !minnie.canUndo()));
minnie.on("thinking", () => spinner.classList.toggle("on", minnie.isThinking()));
```

In Node, the same engine scores positions for tests, bots or tools:

```js
const MinnieMax = require("minnie-max");
const engine = new MinnieMax({ effort: "high", getMoves, getNextState, getStateScore, isGameOver });
engine.getScoredMoves(state, 1).then((moves) => console.log(moves[0])); // { move, score, depth }
```

## The control bar

```html
<minnie-max-controls sides="Red,Blue"></minnie-max-controls>
```

A row for each player (_Manual_, or MinnieMax at _Low_, _Mid_ or _High_, with an orb that glows while it thinks), a _Highlight best move_ checkbox, _New Game_ and _Undo Move_. Pass it as `el`, or set its `engine` property. Its colors are `--minniemax-*` custom properties, its pieces are `::part()`s, and its words can be changed with `labels`. See [The control bar](https://bracketdash.github.io/minnie-max/guide.html#the-control-bar) in the guide.

## With Playset

[Playset](https://github.com/bracketdash/playset) is a UI kit for games and puzzles. Load both on a page, in any order, and MinnieMax registers itself as two plugins:

```html
<link rel="stylesheet" href="playset.css" />
<script src="playset.js" defer></script>
<script src="minnie-max.js" defer></script>
<script src="minnie-max-controls.js" defer></script>
```

| Plugin               | File                     | What it adds                                                       |
| -------------------- | ------------------------ | ------------------------------------------------------------------ |
| `minniemax`          | `minnie-max.js`          | `Playset.MinnieMax`, the engine                                    |
| `minniemax-controls` | `minnie-max-controls.js` | `Playset.MinnieMaxControls`, the element. It requires `minniemax`. |

The control bar takes Playset's colors, corners and theme with nothing to set up. Or skip the bar and use Playset's own `<ps-seats>`: `MinnieMax.bindSeats(minnie, seats)` ties them to a game. The [Four in a Row](docs/examples/connect-four.html) and [Nim](docs/examples/nim.html) examples show both.

For buttons beside your board, Undo, Edit board and handing over the turn, `MinnieMax.bindTools(minnie, { undo, edit, turn })` runs your own, with or without Playset. [The guide](https://bracketdash.github.io/minnie-max/guide.html#the-buttons) has the options.

## Documentation

- **[The guide](https://bracketdash.github.io/minnie-max/guide.html)**: how it thinks, every option and method, playing against it, draws by repetition, the control bar, Playset, Node, TypeScript, and coming from version 6.
- **[Examples](https://bracketdash.github.io/minnie-max/examples/)**: Tic-Tac-Toe (MinnieMax alone), Four in a Row (with Playset) and Nim (the engine with Playset's controls). Each is one page; view its source.
- **[Changelog](CHANGELOG.md)** and **[contributing](CONTRIBUTING.md)**.

The docs are plain pages in [`docs/`](docs/), so they work from a clone too: open `docs/index.html`.

## Tests

```sh
npm install
npm test
```

That runs the control bar's checks in headless Chrome (alone and with Playset), axe accessibility checks on every docs page in light and dark, the engine's tests (including a comparison of its answers against a plain minimax) and the package checks. `node tests/engine.test.js` runs the engine's tests alone, with nothing to install.

## License

[MIT](LICENSE)
