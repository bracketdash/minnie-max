# MinnieMax

A minimalist JavaScript look-ahead engine and control bar for two-player, turn-based games with no hidden information or dice. You describe the rules; MinnieMax suggests the best move, keeps the game history (saved between visits) and gives players a control bar: a row for each player (*Manual*, or MinnieMax at *Low*, *Mid* or *High*, so people can play against it or watch it play itself), a *Highlight best move* checkbox, *New Game* and *Undo Move*.

![The MinnieMax logo](./logo.png)

**[Try it and read the guide on the MinnieMax site.](https://bracketdash.github.io/minnie-max/)**

One file, no dependencies, no build step. It works as a plain `<script>` and in Node. Open [`demo.html`](./demo.html) for a complete, small game: Tic-Tac-Toe with the best move highlighted and every square labeled win, draw or lose.

## Getting started

```html
<div class="minniemax"></div>
<script src="minnie-max.js"></script>
<script>
  new MinnieMax({
    el: document.querySelector(".minniemax"), // where the control bar goes
    localStorageKey: "my-game",               // where the game is saved

    // The rules. Player 1 moves first.
    initialState: { /* your starting position, as plain data */ },
    getMoves: ({ state, player }) => [ /* every legal move */ ],
    getNextState: ({ state, player, move }) => ({ state: nextState, player: nextPlayer }),
    getStateScore: ({ state, player }) => 0, // how good this is for `player`
    isGameOver: ({ state }) => false,

    // Runs at the start and after every change: draw the board, then ask for advice.
    onChange: ({ minnie }) => {
      draw(minnie.getState());
      if (!minnie.shouldShowBestMove()) return; // "Highlight best move" is off, or MinnieMax is to move
      minnie.getScoredMoves().then((moves) => {
        if (moves && moves.length) highlight(moves[0].move); // moves[0] is the best
      });
    },
  });
</script>
```

When a player moves, work out the next step and push it: `minnie.pushState(next.state, next.player)`. That saves the game and runs `onChange` again.

## How it thinks

MinnieMax plays minimax: it assumes both players pick their best move at every step, so a move is worth what's left after the opponent's best reply. Your `getStateScore` scores the positions where it stops looking (the game is over, or it has looked as far ahead as it's going to). It scores each one as the player's score minus their opponent's.

How far ahead it looks comes from the **effort**: Low, Mid or High (`"low"`, `"medium"` or `"high"` in code), a time limit of 450, 900 or 4600 milliseconds. MinnieMax looks 1 move ahead, then 2, then 3, and so on, and keeps the deepest answer it finished in time. It stops sooner if every line has reached the end of the game, since looking further would change nothing. It works in slices of about 10 milliseconds (`MinnieMax.sliceTime`), and between slices it lets the page handle taps, timers and drawing, so the page never freezes while it thinks, even partway through a pass. So the same effort looks further ahead late in a game, and on a faster device. A player MinnieMax plays has their own effort, chosen in their row of the control bar; suggestions for players on Manual think at Mid unless the config says otherwise.

Every move gets a full search, so every score is exact for the depth, not just the best one. An app can label each move as a win, a loss, a draw, or how good. Alpha-beta pruning skips lines that can't change a score.

Four things make it smarter or faster:

- **Prefer quick wins.** `getStateScore` gets `movesRemaining`, the look-ahead left when the game ended. Add it to a win's score so a win in two beats a win in six.
- **List likely good moves first** in `getMoves` (the center first, captures first). Pruning skips more that way, and equal scores keep your order.
- **Name positions with `getStateKey`**, so a position reached by different move orders is worked out once. It also lets MinnieMax try the best move from the shallower pass first, which often makes each pass several times faster, so it gets further in the same time.
- **Make the scorer and the rules quick.** Every position it saves time on is time to look a move further ahead.

## API

### `new MinnieMax(config)`

The rules:

| Config | | |
| --- | --- | --- |
| `getMoves({ minnie, state, player })` | required | Every legal move for `player`, as an array. A move can be anything: a number, a string, an object. |
| `getNextState({ minnie, state, player, move })` | required | `{ state, player }` after the move: the new state, and who moves next. Give the same player back for an extra turn. If a turn is split into steps that different players decide (in Quarto, one player picks the piece and the other places it), name each step's decider. |
| `getStateScore({ minnie, state, player, movesRemaining, lastPlayer })` | required | How good `state` is for `player`, as a number; higher is better. `lastPlayer` made the move that led here. |
| `isGameOver({ minnie, state })` | | `true` once the game is over. Without it, the game ends when the player to move has no moves. |
| `initialState` | | The position a new game starts from. Required for the control bar; `minnie.initialState` can be changed later, to start a different variant. |
| `getStateKey({ minnie, state, player })` | | A string that names the position with `player` to move, such as `state.board.join("") + player`. Two positions with the same key must play out the same. |

The rest:

| Config | Default | |
| --- | --- | --- |
| `el` | none | The element the control bar is drawn in (inside a shadow root). Leave it out for no control bar. |
| `localStorageKey` | none | Where the game history is saved. Leave it out to save nothing. |
| `p1`, `p2` | `"manual"` | Who plays each side at first: `"manual"` (a person) or `"low"`, `"medium"` or `"high"` (MinnieMax, thinking that hard). Players change them in the control bar; choices saved from there win over these. |
| `effort` | `"medium"` | How hard suggestions for a player on Manual think, and searches with no control bar: `"low"`, `"medium"` or `"high"`. |
| `efforts` | `MinnieMax.efforts` | This game's time for each effort, in milliseconds, for any you want to change: `{ high: 8000 }` gives High 8 seconds and keeps the others. The defaults are `{ low: 450, medium: 900, high: 4600 }`. |
| `maxMovesAhead` | `Infinity` | The most moves (turns, counting both players) a search looks ahead, however much time is left. Handy in tests, with an effort of `Infinity` milliseconds, to look exactly so many moves ahead. |
| `minMoveTime` | `333` | The least time, in milliseconds, MinnieMax takes over a move of its own, even when its search is done sooner, so people can follow the game. `0` plays each move as soon as it's worked out. |
| `playAs` | `true` | Whether the control bar shows its P1 and P2 rows, so someone can play against MinnieMax or watch it play itself. P1 is player 1, who moves first. Set it to `false` to leave them out. |
| `highlight` | `true` | Whether *Highlight best move* starts ticked. Once someone ticks or unticks it, their choice is saved and wins. |
| `isValidState({ minnie, state, player })` | | Checks each saved step when a game loads. Steps it rejects (or throws on) are dropped; if none are left, a new game starts. MinnieMax already drops steps that aren't `{ state, player }` with `player` 1 or 2. |
| `onChange({ minnie })` | | Runs once at the start, then after every change to the game, `p1`, `p2`, `effort` or `highlight`, from your code or from the control bar. Draw everything here. |
| `onReady({ minnie })` | | Runs once, after the saved game is loaded and the control bar is drawn, before the first `onChange`. |

### Asking for advice

**`getScoredMoves(state, player)`** returns a Promise of every legal move with its score, best first: `[{ move, score, depth }]`. `depth` is how many moves ahead it looked: as far as it got in the time, or less when the game always ends sooner. The time is `getTimeLimit(player)`: that player's own effort when MinnieMax plays them, and `effort` when they're on Manual.

- With no arguments, it scores the current step.
- A finished game has no moves to suggest, so it gets `[]`.
- Every 10 milliseconds or so (`MinnieMax.sliceTime`) the page gets a turn, so taps, timers and drawing are never held up while it thinks. If the game, `p1`, `p2`, `effort` or `highlight` changes before the search finishes, the search stops at its next turn and it gets `null`. Ignore that answer; `onChange` asks again for the new position.
- If one of your functions throws, the Promise rejects with that error.
- The thinking orb in that player's row of the control bar glows until it's done, so it's easy to see whether it's thinking for P1 or P2.

### Playing against MinnieMax

The control bar has a row for each player, **P1** (player 1, who moves first) and **P2**. Each row offers **Manual**, where a person plays that side, or **Low**, **Mid** or **High** under an "AI" label, where MinnieMax plays it, thinking that hard. So both on Manual is the trainer (MinnieMax only advises), one on an effort plays against you, and both on an effort play each other while you watch, each at its own effort. Every game gets the same two rows, so there's nothing to set up, and they can be changed at any time, even mid-game. Each row has its own thinking orb.

The effort is the most it thinks over a move of its own, not the least: once its search is done it moves, though never in less than a third of a second (`minMoveTime`), so its moves are easy to follow and its orb has time to light. The choices are saved beside the game, under its key plus `-p1` and `-p2`.

On its turn, MinnieMax works out its best move, looking as far ahead as that player's effort allows, and plays it with `pushState`, so `onChange` runs as for any move. If the game changes first (an undo, a new game, a move of yours, a different choice), it drops that move. With extra turns, it keeps going while it's still its turn.

Your page only has to stay out of its way:

- `minnie.isAiTurn()` is `true` while MinnieMax is working out its move (it's MinnieMax's turn, and the game isn't over). Don't take moves from the board then, and don't ask for advice.
- `minnie.isDrawByRepetition()` is `true` once the same position, with the same player to move, has come up three times. The game is a draw then: treat it as over, and say so. See "Going round in circles" below.
- `minnie.p1` and `minnie.p2` are each `"manual"`, `"low"`, `"medium"` or `"high"`. Set them from your own code if you like; that saves them, updates the control bar and runs `onChange`. `minnie.isAi(player)` says whether MinnieMax plays that player.
- `minnie.aiPlayer` (read only) is the players it plays as one number: `0` for neither, `1` or `2`, or `3` for both.
- `minnie.shouldShowBestMove()` is `true` when the control bar's *Highlight best move* checkbox is ticked and the player to move is on Manual, whether the other side is Manual or MinnieMax. Ask it before asking for advice, and show the best move (and anything else you show about each move, such as win and lose labels) only when it's `true`. Ticking or unticking the checkbox runs `onChange` and saves the choice; while MinnieMax plays both sides the checkbox is grayed out. `minnie.highlight` reads or sets it from code.
- Undo Move (and `undo()`) goes back to your last turn, taking MinnieMax's reply back too. While it plays both sides there's no turn of yours to go back to, so Undo Move waits.

With `playAs: false` there are no rows in the control bar, but `p1` and `p2` still work from code.

### Going round in circles

In some games pieces can move back and forth, so the same position can come up again and again (Quixo, Boop). Two players who each think a move is their best can then swap the same two moves forever, and watching MinnieMax play itself (an effort in both rows) never ends. So MinnieMax keeps a draw rule like chess's, and steers its own play away from it:

- **The third time is a draw.** Once the current position, with the same player to move, has come up three times in the game, `isDrawByRepetition()` is `true`, `getScoredMoves()` gets `[]`, and MinnieMax plays no more moves of its own. Undo or New Game carries on from there.
- **MinnieMax doesn't make that move itself.** When its best move would bring a position up for the third time, MinnieMax plays one of its other moves instead, picked at random, so a game it's playing carries on rather than ending in a draw. Only when every move would do it does the draw stand. Its suggestions are unchanged: a player who wants the draw can still take it.
- **Going back scores as a draw.** Scoring the current step, a line that leads back to a position the game has already been in scores 0, a draw, so a player who's ahead looks for another way, and a player who's behind may be glad of it. Of two moves with the same score, the one that goes somewhere new comes first.

Only positions reached by moves count: a step that isn't a legal move from the one before it (a board set up or edited by hand, a turn handed over, a new variant) starts the count again. Positions are told apart by `getStateKey` (with the player to move) when the game has one, and by the whole state otherwise. `MinnieMax.repeatsForDraw` is the 3. A game whose positions can never come back, such as Connect Four, never meets either rule.

### The game

| | |
| --- | --- |
| `getState()` | The current step, `{ state, player }`, with `player` to move. |
| `pushState(state, player)` | Adds a step, saves, and runs `onChange`. |
| `replaceState(state, player)` | Swaps the current step for another (to fix the board, or hand over the turn), saves, and runs `onChange`. |
| `undo()` | Goes back one step, as Undo Move does; playing against MinnieMax, back to your last turn. Returns `false` if there was nothing to undo. |
| `p1`, `p2`, `isAi(player)`, `aiPlayer`, `isAiTurn()` | Who plays each side, whether MinnieMax plays a player, which players it plays as one number (read only), and whether it's working out its move now. See above. |
| `highlight`, `shouldShowBestMove()` | Whether *Highlight best move* is ticked (set it from code if you like; that saves it, updates the checkbox and runs `onChange`), and whether to show the best move now: ticked, with a player on Manual to move. |
| `isDrawByRepetition()` | Whether the current position has come up three times, which makes the game a draw. See above. |
| `newGame()` | Starts again from `initialState`, as New Game does. |
| `history` | Every step so far, oldest first. Read it freely; change it with the methods above. |
| `effort` | How hard suggestions for a player on Manual think: `"low"`, `"medium"` or `"high"`. Setting it runs `onChange`. |
| `timeLimit` | The effort's time, in milliseconds (read only). |
| `getTimeLimit(player)` | How long a search for that player thinks, in milliseconds: their own effort's time when MinnieMax plays them, `timeLimit` when they're on Manual. |
| `efforts`, `maxMovesAhead`, `minMoveTime` | This game's times for each effort, its most moves ahead, and the least time it takes over a move. Change them whenever you like. |
| `MinnieMax.efforts` | The default times: `{ low: 450, medium: 900, high: 4600 }`. |
| `MinnieMax.repeatsForDraw` | How many times one position can come up before the game is a draw: 3. |
| `MinnieMax.sliceTime` | How long, in milliseconds, a search works before it gives the page a turn: 10. Shorter is smoother; longer thinks a little faster. |
| `MinnieMax.memoSize` | How many positions a search remembers with `getStateKey` before it starts forgetting the oldest (it keeps up to twice this many): 131072. This keeps memory use, and the browser's clean-ups, small. |
| `MinnieMax.version` | The version, such as `"6.2.1"`. |

The rules you passed in are on the instance too (`minnie.getNextState(...)`, `minnie.isGameOver(...)`), so your page and the engine share one copy.

States are saved with `JSON.stringify`, so keep them to plain data. The control bar takes its colors from the [Hatchlings design system](https://github.com/bracketdash/hatchlings/tree/main/design)'s `--hl-*` custom properties when the page has them, and neutral ones otherwise. Its parts can also be styled with `::part(button)` (New Game and Undo Move), `::part(players)` (both rows), `::part(player)` (each row), `::part(choice)` (the choices in them; Manual is also `::part(manual)`), `::part(ai-label)` (the "AI" label over Low, Mid and High), `::part(orb)` (each row's thinking orb) and `::part(highlight)` (the *Highlight best move* checkbox and its label).

## Without a page

Leave out `el` and `localStorageKey`, and the engine runs anywhere, Node included:

```js
const MinnieMax = require("./minnie-max.js");
const engine = new MinnieMax({ effort: "high", getMoves, getNextState, getStateScore, isGameOver });
engine.getScoredMoves(state, 1).then((moves) => console.log(moves[0]));
```

That's how the tests run, and how a game's own tests can check the advice. To check it against a plain search at an exact depth, take away the time limit and cap the depth instead: `{ maxMovesAhead: 6, efforts: { medium: Infinity } }` looks exactly 6 moves ahead however long it takes.

## Tests

```
node test.js
```

They check the engine against a plain minimax with no pruning on random games (extra turns, early ends and dead ends included), and cover the efforts, giving the page its turns, saving, playing against MinnieMax, *Highlight best move* and the draw by repetition.

## Version history

Every release's notes are on [GitHub](https://github.com/bracketdash/minnie-max/releases). In short:

- **6:** a row for each player (Manual, Low, Mid or High), each with its own thinking orb; *Highlight best move* (6.1); it never freezes the page while it thinks (6.2).
- **5:** an effort (a time limit) in place of a fixed depth; the draw by repetition (5.2).
- **4:** play against MinnieMax, and an engine that works without a page.
- **3:** alpha-beta pruning, exact scores for every move, extra turns, Node support and tests.

## Example projects

All part of [Hatchlings](https://github.com/bracketdash/hatchlings):

- [Boop Helper](https://bracketdash.github.io/hatchlings/apps/boop/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/boop))
- [Checkers Helper](https://bracketdash.github.io/hatchlings/apps/checkers/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/checkers))
- [Connect Four Helper](https://bracketdash.github.io/hatchlings/apps/connect-four/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/connect-four)): forced wins counted in moves, checked against a brute-force search
- [Dots and Boxes Helper](https://bracketdash.github.io/hatchlings/apps/dots-and-boxes/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/dots-and-boxes)): extra turns for every box taken, endgames checked against a brute-force search
- [Gobblet Gobblers Helper](https://bracketdash.github.io/hatchlings/apps/gobblet/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/gobblet)): moves as objects (from the hand or the board, which size, where to)
- [Gomoku Helper](https://bracketdash.github.io/hatchlings/apps/gomoku/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/gomoku)): up to 225 places to go, cut down to the dozen most promising
- [Hex Helper](https://bracketdash.github.io/hatchlings/apps/hex/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/hex)): a swap move for the second player
- [Mancala Helper](https://bracketdash.github.io/hatchlings/apps/mancala-helper/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/mancala-helper)): extra turns
- [Pentago Helper](https://bracketdash.github.io/hatchlings/apps/pentago/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/pentago)): a big branching factor (up to 288 moves a turn), kept down by listing moves that lead to the same board once
- [Quarto Helper](https://bracketdash.github.io/hatchlings/apps/quarto/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/quarto)): a turn in two steps (place, then give), each named for the player who decides it
- [Quixo Helper](https://bracketdash.github.io/hatchlings/apps/quixo/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/quixo)): a quick fallback for when the search runs short
- [Reversi Helper](https://bracketdash.github.io/hatchlings/apps/reversi/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/reversi)): a pass move for a player with nowhere to go
- [Squadro Helper](https://bracketdash.github.io/hatchlings/apps/squadro/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/squadro))
- [Tic-Tac-Toe Helper](https://bracketdash.github.io/hatchlings/apps/tic-tac-toe/) ([source](https://github.com/bracketdash/hatchlings/tree/main/apps/tic-tac-toe)): exact win, draw and lose labels for every square
