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

## Upgrading from version 5

Version 6 swaps the "You play" and Effort rows for a row for each player, so each side MinnieMax plays can have its own effort, and each row has its own thinking orb.

- **`aiPlayer` is read only, and not in the config.** Choose who plays each side with `p1` and `p2`: `"manual"`, `"low"`, `"medium"` or `"high"`. A config with `aiPlayer` in it, or setting `minnie.aiPlayer`, throws an error that says so. Reading `minnie.aiPlayer` works as before (`0`, `1`, `2` or `3`), so pages that check it need no change.
- **`effort` is now only how hard suggestions think**, for players on Manual and for searches with no control bar. It's no longer in the control bar or saved, and a config's `effort` still works. The effort for a side MinnieMax plays is that side's own `p1` or `p2`; `getTimeLimit(player)` gives the time a search for that player gets.
- **Saved choices carry over.** A game last played with version 5 starts with the players MinnieMax played at the effort that was saved, and the rest on Manual. From then on they're saved under the key plus `-p1` and `-p2`; `-ai` and `-effort` are no longer written.
- **The control bar** has `.players` (`::part(players)`) with a `.player` row for each (`::part(player)`, `data-player` 1 or 2), each with its own `.thinking-orb`. Its choices are buttons with `data-side` (`manual`, `low`, `medium`, `high`). `.play-as`, `.effort` and `data-ai` are gone.
- **Coming from 5.0 or 5.1**, see also the next section: show a draw when `isDrawByRepetition()` is true.

## Upgrading from version 5.1

Copy in the new file, then, wherever the page decides whether the game is over, add `minnie.isDrawByRepetition()`: show that it's a draw because the same position came up three times, and take no more moves from the board (Undo and New Game still work). Games whose positions can never come back need nothing.

## Upgrading from version 4

Version 5 swaps "Think N moves ahead" and the Speed row for one Effort choice, which sets both how far MinnieMax looks (as far as it gets in the time) and how long its own moves take.

- **`movesAhead`, `timeLimit` and `aiDelay` are gone.** Take them out of the config; use `effort` (and `efforts`, to change the times) instead. `minnie.movesAhead` and `minnie.aiDelay` become `minnie.effort`. `MinnieMax.speeds` becomes `MinnieMax.efforts`.
- **`depth` still says how far it looked**, so a hint like "looking 6 moves ahead" keeps working, though the number now depends on the time.
- **Setting `minnie.effort` runs `onChange`**, as the control bar always did for its depth.
- **A search can now come back `null` partway through**, when the game changes while it thinks, not only before it starts. Pages that already ignore `null` need no change.
- **`players` can go** (since 5.1). The "You play" choice is there for every game, labeled Both, P1, P2 and Neither; `playAs: false` leaves it out.
- **Tests that need an exact depth** use `maxMovesAhead` with no time limit: `{ maxMovesAhead: 6, efforts: { medium: Infinity } }`.
- **The control bar** has an Effort row (`.effort`, `::part(effort)`) with the thinking orb beside it. The stepper (`.up`, `.down`, `.value`, `::part(value)`, `::part(depth)`) and the Speed row (`::part(speed)`) are gone. Saved speeds (the key plus `-speed`) are no longer read.

## Upgrading from version 3

Most version 3 games run unchanged. To make the most of version 4:

- **`pushState` now runs `onChange`**, and `onChange` runs once at the start. Remove any `minnie.onChange({ minnie })` calls of your own, or the board is drawn twice.
- **Stale answers are handled for you.** `getScoredMoves` resolves to `null` when the game changed before it started, so a "which request is this" counter can go. Check for `null` instead.
- **Use the methods instead of reaching in.** `minnie.history[...] = step` becomes `replaceState`. Setting `minnie.movesAhead` now updates the control bar, so code that wrote to the shadow DOM can go. Checks of the saved game in `onReady` can move to `isValidState`.
- **New names**: `movesAhead` for `initialMovesAhead` (version 5 then replaced both with `effort`), and `lastPlayer` for `currPlayer` in `getStateScore` (the old name still works).
- **The engine on its own** is `new MinnieMax({ ... })` without `el`. `MinnieMax.prototype.getScoredMoves.call(...)` no longer works.
- **A finished game** gets `[]` from `getScoredMoves`, so you don't need to check `isGameOver` before asking.
- **A home-made time limit** (like Quixo's) can go: in version 5 every search has one, set by the effort.
- **The control bar** uses real buttons now: keyboard and screen-reader friendly, with Undo Move and ▼ disabled when they can't do anything. The class names (`.up`, `.down`, `.value`, `.reset`, `.undo`, `.thinking-orb`) are the same.

## Tests

```
node test.js
```

The tests check the engine against a plain minimax with no pruning on 60 random games, which include extra turns, early ends and dead ends. They run the plain engine and the engine with `getStateKey`. They also solve Nim, and check the efforts (the time limit, Low against High, `maxMovesAhead`), that the page gets a turn every few milliseconds even during a long first pass (and that stopping for it, or forgetting positions, never changes an answer), the game history, saving and loading (full storage, no storage, broken saves), the error messages, and playing against MinnieMax: its moves, extra turns, undo, switching sides mid-game, playing both sides, each side's own effort and how long it takes over a move, saving the choices (and carrying over version 5's), *Highlight best move*, and moves dropped when the game changes first. They also check the draw by repetition, and that MinnieMax steers clear of it in its own play.

## Version history

- **6.2.1:** a fix for games with no `isGameOver`, whose game ends when the player to move has no moves: `isAiTurn()` stayed true there, so a page could lock its board on "thinking" with nothing happening. It now needs the player to move to have a move. Docs and the site brought up to date.
- **6.2.0:** MinnieMax never freezes the page while it thinks. A search used to run a whole pass (1 move ahead, 2, 3...) without a break, which on High held taps, menus and drawing for 2 to 4 seconds at a time; now it gives the page a turn about every 10 milliseconds, even partway through a pass, at a cost of a few percent in speed. A change to the game stops a search at once rather than at the end of a pass. It also remembers at most a few hundred thousand positions, which keeps memory use and the browser's clean-up pauses small. `MinnieMax.sliceTime` and `MinnieMax.memoSize` are new. Nothing changes for pages.
- **6.1.0:** a *Highlight best move* checkbox in the control bar, on its own line under the P1 and P2 rows. It's for whoever is on Manual, now also while MinnieMax plays the other side, and is grayed out while MinnieMax plays both. `highlight` (in the config and on the instance) and `shouldShowBestMove()` are new; a page that showed advice only when `aiPlayer` was 0 can ask `shouldShowBestMove()` instead. The choice is saved under the game's key plus `-highlight`.
- **6.0.1:** MinnieMax moves once its search is done, after at least a third of a second (the new `minMoveTime`), instead of waiting out its effort's whole time. The effort is now the most it thinks over a move of its own, not the least, and a row's thinking orb stays lit for the whole of MinnieMax's turn (before, it went dark while MinnieMax waited).
- **6.0.0:** a row for each player in place of "You play" and Effort: P1 and P2 each choose Manual, or Low, Mid or High for MinnieMax to play them, and each has its own thinking orb. `p1`, `p2`, `isAi()` and `getTimeLimit()` are new; `aiPlayer` is read only; `effort` now sets only how hard suggestions think. See "Upgrading from version 5".
- **5.2.0:** no more going round in circles. The third time the same position comes up in play, the game is a draw (`isDrawByRepetition()`): pages should show the draw and take no more moves. MinnieMax steers clear of it: a line back to a position the game has already been in scores as a draw, and when its own best move would make the third time, it plays another move at random so the game goes on. See "Upgrading from version 5.1".
- **5.1.0:** the "You play" choice is the same in every game, Both, P1, P2 or Neither, and is there without any setup: `players` is no longer needed (and no longer read). `playAs: false` leaves it out.
- **5.0.0:** one Effort choice (Low, Medium, High) in place of "Think N moves ahead" and the Speed row. Each effort is a time limit (450, 900 and 4600 milliseconds by default, changeable with `efforts`): MinnieMax looks as many moves ahead as it can in that time, and takes at least that long over a move of its own. `movesAhead`, `timeLimit` and `aiDelay` are gone from the config; `maxMovesAhead` caps the depth for tests. The page gets a turn between passes, and a search the game has moved on from stops early with `null`. See "Upgrading from version 4".
- **4.3.0:** quicker speeds: Normal is now 1 second a move (the default) and Fast half a second; Slow stays at 3 seconds. A speed saved from an older version that is no longer offered goes back to Normal.
- **4.2.0:** watch MinnieMax play itself: `aiPlayer` 3 plays both sides, with a Neither choice in the control bar. A Speed row (Slow, Normal, Fast: `MinnieMax.speeds`) sets `aiDelay`, which is now saved and defaults to 2 seconds instead of half a second, so every move MinnieMax makes is easy to follow.
- **4.1.0:** play against MinnieMax: `players` adds a "You play" choice to the control bar, and `aiPlayer`, `aiDelay` and `isAiTurn()` let MinnieMax play one side by itself. Undo goes back to your last turn when it does.
- **4.0.0:** adds `timeLimit`, `undo`, `newGame`, `replaceState`, `isValidState` and a `movesAhead` that updates the control bar. Stale requests are skipped, errors reject, and the engine works without `el`. The control bar uses real buttons. Adds `demo.html` and the MinnieMax site.
- **3.0.1:** fixes the engine on a plain object (the way to use it without a page back then).
- **3.0.0:** alpha-beta pruning, exact scores for every move, extra turns, `getStateKey`, Node support, `MinnieMax.version`, design-system styling, tests.
- **2.1.0:** `currPlayer` for `getStateScore`.
- **2.0.0 and earlier:** the look-ahead engine and the control bar.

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
