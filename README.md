# MinnieMax

A minimalist JavaScript look-ahead engine and control bar for two-player, turn-based games with no hidden information or dice. You describe the rules; MinnieMax suggests the best move, keeps the game history (saved between visits) and gives players *Think N moves ahead*, *New Game* and *Undo Move* controls.

![Minnie Max](./logo.png)

One file, no dependencies, no build step. It works as a plain `<script>` and in Node.

## What's new in version 3

**A second way to choose moves: `mode: "minimax"`.** It assumes both players play their best, so a move is only as good as the opponent's best reply to it.

|  | `"average"` (the default) | `"minimax"` (new) |
| --- | --- | --- |
| How a move is scored | Plays out every line of play to the depth and averages the scores at the end | Each player picks their best move at every step; the score is what's left after best play on both sides |
| Strengths | Forgiving of a rough scoring function; good at "usually works out" moves | Never walks into a forced loss it can see; looking far enough ahead, it plays perfectly |
| Weakness | Can rank a move that hands the opponent a win above a safe one, if most replies to it go well | Trusts the scoring function at the edge of its look-ahead, so a rough one can mislead it |
| Speed | Visits every line of play | Skips lines that can't change the answer (alpha-beta pruning), and with `getStateKey` works out each position once |

The default is unchanged, so apps written for version 2 behave exactly as before. To switch, add `mode: "minimax"` to the config; the same `getStateScore` works in both modes.

Also new:

- **`getStateKey`** (optional, minimax only) names a position, so one reached by different move orders is worked out once.
- **Every top-level score is exact** in minimax mode (not just the best one), so an app can label each move: win, lose, draw or how good.
- **Extra turns** work: the engine always follows the player `getNextState` hands back, in both modes.
- **Node**: `require("./minnie-max.js")`. The engine runs without a page (see [Without a page](#without-a-page)).
- **`MinnieMax.version`** gives the version, such as `"3.0.1"`.
- **Styling** picks up the [Hatchlings design system](https://github.com/bracketdash/hatchlings/tree/main/design)'s `--hl-*` custom properties when they're there, with neutral fallbacks when they aren't. Light and dark themes both work.

## Getting started

```html
<div class="minniemax"></div>
<script src="minnie-max.js"></script>
<script>
  new MinnieMax({
    el: document.querySelector(".minniemax"),
    localStorageKey: "my-game",
    initialMovesAhead: 4,
    initialState: { /* your starting position */ },
    getMoves: ({ state, player }) => [ /* every legal move */ ],
    getNextState: ({ state, player, move }) => ({ state: nextState, player: nextPlayer }),
    getStateScore: ({ state, player }) => 0, // higher is better for `player`
    isGameOver: ({ state }) => false,
    onChange: ({ minnie }) => {
      const { state, player } = minnie.getState();
      // draw the board, then ask for advice:
      minnie.getScoredMoves(state, player).then((moves) => { /* moves[0].move is the best */ });
    },
  });
</script>
```

Player 1 moves first. States are saved with `JSON.stringify`, so keep them to plain data.

## API

### `new MinnieMax(config)`

**Config object properties:**

- `el`:  
  Required. Element the control bar is drawn in (inside a shadow root).

- `localStorageKey`:  
  Required. Key to use for localStorage.

- `initialMovesAhead`:  
  Required. How many moves (turns, counting both players) to look ahead. Players can change it with the control bar; it's `minnie.movesAhead` after that.

- `initialState`:  
  Required. The starting game state, used for a new game. You can change `minnie.initialState` later (to start a different variant, for example).

- `getMoves({ minnie, state, player })`:  
  Required. Returns an array of all legal moves for the given player and state. In minimax mode, listing the likeliest good moves first makes pruning faster; equal scores keep this order.

- `getNextState({ minnie, state, player, move })`:  
  Required. Returns `{ state, player }` after applying the move: the new state and who moves next (the same player for an extra turn). In minimax mode this must be the player who really decides the next move, since the search picks the best move for them. If a turn is split into steps that different players decide (in Quarto, one player gives a piece and the other places it), name each step's decider.

- `getStateScore({ minnie, state, player, movesRemaining, currPlayer })`:  
  Required. Returns a numeric score for the given state from the given player's side. The engine scores a position as this player's score minus their opponent's. `movesRemaining` is how much look-ahead was left when the position was reached: add it to a win's score to prefer quicker wins. `currPlayer` is the player who just moved.

- `isGameOver({ minnie, state })`:  
  Required. Returns `true` if the game is over in the given state.

- `mode`:  
  Optional. `"average"` (the default) or `"minimax"`. See [What's new](#whats-new-in-version-3).

- `getStateKey({ minnie, state, player })`:  
  Optional, minimax only. Returns a string that names the position (with `player` to move), such as `state.board.join("") + player`. Two positions with the same key must play out the same.

- `onChange({ minnie })`:  
  Optional. Fires after a change to `movesAhead` or the game state from the control bar (Think N moves ahead, New Game, Undo Move).

- `onReady({ minnie })`:  
  Optional. Fires after the control bar has been mounted.

### `getScoredMoves(state, player): Promise<Array<{ move, score }>>`

Returns a Promise that resolves to every legal move for the given state and player, each with a numeric score, best first. The thinking orb in the control bar glows until it resolves.

### `getState(): { state, player }`

Returns the current game state.

### `pushState(state, player)`

Adds the given state and player to the game history and stores it in `localStorage`. It doesn't fire `onChange`, so redraw and ask for new advice yourself afterwards.

### `movesAhead`, `initialState`, `history`

The current look-ahead, the state a new game starts from, and the list of `{ state, player }` steps so far.

### `MinnieMax.version`

The version, such as `"3.0.1"`.

## Without a page

The control bar needs a page; the engine doesn't. Call `getScoredMoves` on a plain object holding the game's functions:

```js
const MinnieMax = require("./minnie-max.js");
const engine = { movesAhead: 6, mode: "minimax", getMoves, getNextState, getStateScore, isGameOver };
MinnieMax.prototype.getScoredMoves.call(engine, state, 1).then((moves) => console.log(moves[0]));
```

This is how the tests run, and how a game's own tests can check the advice.

## Tests

```
node test.js
```

Checks both modes on small game trees (including one where the average picks a trap and minimax avoids it), solves Nim exactly with and without the position memo, and checks extra turns.

## Version history

- **3.0.1:** fixes minimax mode on a plain object (the [Without a page](#without-a-page) use), which failed with "_minimaxScores is not a function".
- **3.0.0:** minimax mode, `getStateKey`, Node support, `MinnieMax.version`, design-system styling, tests.
- **2.1.0:** `currPlayer` for `getStateScore`.
- **2.0.0 and earlier:** the averaging engine and the control bar.

## Example projects

All part of [Hatchlings](https://github.com/bracketdash/hatchlings), and all in minimax mode:

- [Boop Helper](https://bracketdash.github.io/hatchlings/apps/boop/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/boop))
- [Mancala Helper](https://bracketdash.github.io/hatchlings/apps/mancala-helper/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/mancala-helper)): extra turns
- [Quarto Helper](https://bracketdash.github.io/hatchlings/apps/quarto/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/quarto)): a turn in two steps (place, then give), each named for the player who decides it
- [Quixo Helper](https://bracketdash.github.io/hatchlings/apps/quixo/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/quixo)): a time limit, with a quick fallback
- [Squadro Helper](https://bracketdash.github.io/hatchlings/apps/squadro/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/squadro))
- [Tic-Tac-Toe Helper](https://bracketdash.github.io/hatchlings/apps/tic-tac-toe/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/tic-tac-toe)): exact win, draw and lose labels for every square
