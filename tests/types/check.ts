// Type-checked by `npm run check:types` (tsc --noEmit); never run.
import MinnieMax, { type Draft, type Reading, type ScoredMove, type Side, type Step } from "minnie-max";
import MinnieMaxControls, { bindSeats, bindTools, mount, type Labels } from "minnie-max/controls";
import type { CustomElements } from "minnie-max/types/jsx";

// A game with typed states and moves.
type Board = string;
type Square = number;
const minnie = new MinnieMax<Board, Square>({
  initialState: ".........",
  getMoves: ({ state }) => [...state].flatMap((mark, i) => (mark === "." ? [i] : [])),
  getNextState: ({ state, player, move }) => ({
    state: state.slice(0, move) + "xo"[player - 1] + state.slice(move + 1),
    player: player === 1 ? 2 : 1,
  }),
  getStateScore: ({ movesRemaining, lastPlayer, player }) => (lastPlayer === player ? movesRemaining : 0),
  isGameOver: ({ state }) => !state.includes("."),
  getStateKey: ({ state, player }) => state + player,
  localStorageKey: "game",
  p2: "high",
  efforts: { high: 2000 },
  onChange: ({ minnie }) => minnie.getState().state.toUpperCase(),
});
const step: Step<Board> = minnie.getState();
minnie.pushState(step.state, 2);
minnie.getScoredMoves().then((moves) => {
  const best: ScoredMove<Square> | undefined = moves?.[0];
  return best ? best.move + best.score + best.depth : 0;
});
minnie.getSuggestions().then((moves) => {
  const reading: Reading | null = moves && MinnieMax.readScore(moves[0], 1000);
  return reading?.outcome === "win" ? reading.moves : 0;
});
const draft: Draft<Board> = minnie.startEditing();
draft.state = "x........";
minnie.startEditing({ marks: ["x"] }).state.marks.push("o");
minnie.switchTurn();
const kept: boolean = minnie.stopEditing(draft.state, draft.player) || minnie.cancelEditing();
const side: Side = minnie.p1;
minnie.p1 = "low";
const stop: () => void = minnie.on("thinking", ({ minnie, type }) => minnie.isThinking(1) && type === "thinking");
stop();
const flags: boolean[] = [minnie.canUndo(), minnie.isAiTurn(), minnie.shouldShowBestMove(), minnie.undo()];
const version: string = MinnieMax.version;
// @ts-expect-error: a state is a string here
minnie.stopEditing(5);
// @ts-expect-error: not a side
minnie.p2 = "expert";
// @ts-expect-error: a move is a number here
minnie.getNextState({ minnie, state: "", player: 1, move: "a1" });
// @ts-expect-error: the rules are required
new MinnieMax({ initialState: 1 });

// The control bar.
const bar = document.querySelector("minnie-max-controls")!;
bar.engine = minnie;
bar.engine = null;
const labels: Labels = bar.labels;
bar.labels = { p1: "Red", newGame: "Start over" };
const made: MinnieMaxControls = document.createElement("minnie-max-controls");
mount(minnie, made);
const unbind: () => void = bindSeats(minnie, document.querySelector("ps-seats") as never);
const tools = bindTools(minnie, {
  undo: document.querySelector("button"),
  turnText: (player) => `Player ${player}`,
  canFinish: () => minnie.isEdited,
  onDone: (draft) => minnie.stopEditing(draft.state),
});
tools.show();
tools.stop();
// @ts-expect-error: turnText gives the words
bindTools(minnie, { turnText: () => 5 });
minnie.suggest((moves) => moves && moves[0].score);
minnie.on("change", ({ stepped, before }) => stepped && before && minnie.isPast(before.state));
// @ts-expect-error: engine is a MinnieMax or null
bar.engine = "minnie";

// JSX props, as React or Preact would check them.
const props: CustomElements["minnie-max-controls"] = { sides: "Red,Blue", "hide-players": true };
