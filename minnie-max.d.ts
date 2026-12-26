// Type definitions for MinnieMax 7.3.0
// The engine. The control bar's types are in minnie-max-controls.d.ts ("minnie-max/controls").

/** A player: 1 moves first. */
export type Player = 1 | 2;
/** How long MinnieMax thinks: a time limit, not a depth. */
export type Effort = "low" | "medium" | "high";
/** Who plays a side: a person, or MinnieMax at an effort. */
export type Side = "manual" | Effort;

/** One step of a game: a position, and the player to move. */
export interface Step<State> {
  state: State;
  player: Player;
}

/** A move with its score, from getScoredMoves(). */
export interface ScoredMove<Move> {
  move: Move;
  /** The mover's score minus their opponent's, looking `depth` moves ahead with best play. */
  score: number;
  /** How many moves ahead the search looked. */
  depth: number;
}

/** The rules of a game: the functions MinnieMax calls. Each also gets `minnie`, the MinnieMax. */
export interface Rules<State, Move> {
  /** Every legal move for `player`. A move can be anything: a number, a string, an object. */
  getMoves(args: { minnie: MinnieMax<State, Move>; state: State; player: Player }): Move[];
  /** The position after a move, and who moves next. Give the same player back for an extra turn. */
  getNextState(args: { minnie: MinnieMax<State, Move>; state: State; player: Player; move: Move }): Step<State>;
  /** How good `state` is for `player`; higher is better. `lastPlayer` made the move that led here. */
  getStateScore(args: {
    minnie: MinnieMax<State, Move>;
    state: State;
    player: Player;
    /** The look-ahead left when the search stopped here: add it to a win's score so quick wins come first. */
    movesRemaining: number;
    lastPlayer: Player;
  }): number;
  /** True once the game is over. Without it, the game ends when the player to move has no moves. */
  isGameOver?(args: { minnie: MinnieMax<State, Move>; state: State }): boolean;
  /** A string naming the position with `player` to move, so a position reached again is looked up, not searched. */
  getStateKey?(args: { minnie: MinnieMax<State, Move>; state: State; player: Player }): string;
  /** Checks each saved step when a game loads; steps it rejects are dropped. */
  isValidState?(args: { minnie: MinnieMax<State, Move>; state: unknown; player: Player }): boolean;
}

export interface Config<State, Move> extends Rules<State, Move> {
  /** The position a new game starts from. */
  initialState?: State;
  /** Where the game and the choices are saved in localStorage. Leave it out to save nothing. */
  localStorageKey?: string;
  /** Who plays each side at first. "manual" unless you say; a saved choice wins. */
  p1?: Side;
  p2?: Side;
  /** How hard suggestions for a player on Manual think. "medium" unless you say. */
  effort?: Effort;
  /** This game's time for each effort, in milliseconds, for any you want to change. */
  efforts?: Partial<Record<Effort, number>>;
  /** The most moves ahead a search looks, however much time is left. */
  maxMovesAhead?: number;
  /** The least time, in milliseconds, MinnieMax takes over a move of its own. 333 unless you say. */
  minMoveTime?: number;
  /** Whether "highlight best move" starts on. True unless you say; a saved choice wins. */
  highlight?: boolean;
  /** Keep "highlight best move" on: true, or a sentence saying why for the control bar to show. False unless you say. */
  forceHighlight?: boolean | string;
  /** Whether a control bar shows its P1 and P2 rows. True unless you say. */
  playAs?: boolean;
  /** Where the control bar is drawn: a <minnie-max-controls>, or any element. Needs minnie-max-controls.js. */
  el?: Element | null;
  /** Runs once at the start, then after every change to the game or the choices. Draw everything here. */
  onChange?(args: Change<State, Move>): void;
  /** Runs once, after the saved game is loaded, before the first onChange. */
  onReady?(args: { minnie: MinnieMax<State, Move> }): void;
}

/** What onChange gets. */
export interface Change<State, Move> {
  minnie: MinnieMax<State, Move>;
  /**
   * Is the game at another step: a move, Undo, New Game, a turn handed over, or the first time? False
   * when only a choice or the draft being edited changed.
   */
  stepped: boolean;
  /** When a step was just added, the one before it: animate from there. Otherwise null. */
  before: Step<State> | null;
}

/** The board being edited, from startEditing(). Change it as you like. */
export interface Draft<State> {
  state: State;
  /** Who moves next. */
  player: Player;
}

/** What a scored move promises, from MinnieMax.readScore(). */
export interface Reading {
  /** For the player who makes the move. "even" is neither, as far as it looked. */
  outcome: "win" | "lose" | "even";
  /** How many moves away the end is, both players' counted; 0 when it's even. */
  moves: number;
}

/** What a function added with on() gets. */
export interface MinnieMaxEvent<State, Move> {
  minnie: MinnieMax<State, Move>;
  type: "change" | "thinking";
  /** For a "change": what onChange gets. */
  stepped?: boolean;
  before?: Step<State> | null;
}

/** A Playset plugin (see https://bracketdash.github.io/playset/plugins.html). */
export interface PlaysetPlugin {
  name: string;
  version: string;
  requires?: string[];
  install(Playset: object): unknown;
}

declare class MinnieMax<State = any, Move = any> {
  constructor(config: Config<State, Move>);

  /** The version, such as "7.0.0". */
  static version: string;
  /** The default time for each effort, in milliseconds: { low: 450, medium: 900, high: 4600 }. */
  static efforts: Record<Effort, number>;
  /** How many times one position can come up before the game is a draw: 3. */
  static repeatsForDraw: number;
  /** How long, in milliseconds, a search works before it gives the page a turn: 10. */
  static sliceTime: number;
  /** How many positions a search remembers with getStateKey before it forgets the oldest. */
  static memoSize: number;
  /**
   * What a scored move promises, for games that score a win as `winScore` plus movesRemaining and
   * a loss as the opposite.
   */
  static readScore(entry: { score: number; depth: number }, winScore: number): Reading;
  /** Draws the control bar for a game in an element. Null until minnie-max-controls.js is loaded. */
  static mount: ((minnie: MinnieMax, el: Element) => void) | null;
  /**
   * Runs a game from Playset's <ps-seats> element in place of the control bar's rows; returns a
   * function that disconnects them. Added by minnie-max-controls.js.
   */
  static bindSeats?: (
    minnie: MinnieMax,
    seats: HTMLElement & { value: string[]; thinking(side: number): void },
  ) => () => void;
  /** Runs a page's own Undo, turn, Edit board and Clear buttons. Set by minnie-max-controls.js. */
  static bindTools?: typeof import("./minnie-max-controls.js").bindTools;
  /** MinnieMax as a Playset plugin: it adds Playset.MinnieMax. */
  static plugin: PlaysetPlugin;

  // The rules and settings, as given in the config. Change them whenever you like.
  getMoves: Rules<State, Move>["getMoves"];
  getNextState: Rules<State, Move>["getNextState"];
  getStateScore: Rules<State, Move>["getStateScore"];
  isGameOver: NonNullable<Rules<State, Move>["isGameOver"]>;
  getStateKey: Rules<State, Move>["getStateKey"] | null;
  isValidState: Rules<State, Move>["isValidState"] | null;
  initialState: State | undefined;
  localStorageKey: string | null;
  onChange: Config<State, Move>["onChange"] | null;
  el: Element | null;
  playAs: boolean;
  efforts: Record<Effort, number>;
  maxMovesAhead: number;
  minMoveTime: number;

  /** Every step of the game so far, oldest first. Read it; change it with the methods. */
  history: Step<State>[];

  /** Who plays player 1. Setting it saves it and runs onChange; on its turn, MinnieMax moves. */
  p1: Side;
  /** Who plays player 2. */
  p2: Side;
  /** How hard suggestions for a player on Manual think. */
  effort: Effort;
  /** Should the best move be shown to players on Manual? */
  highlight: boolean;
  /** Is the best move always shown? true, or the sentence saying why. While it is, highlight is true and can't be changed. */
  forceHighlight: boolean | string;
  /** The players MinnieMax plays, as one number: 0 for neither, 1 or 2, or 3 for both. */
  readonly aiPlayer: 0 | 1 | 2 | 3;
  /** The effort's time, in milliseconds. */
  readonly timeLimit: number;

  /** Does MinnieMax play this player? */
  isAi(player: Player): boolean;
  /** Is it MinnieMax's turn to move, in a game that isn't over? Don't take moves from the board then. */
  isAiTurn(): boolean;
  /** Has the current position come up three times? Then the game is a draw. */
  isDrawByRepetition(): boolean;
  /** Should the page show the best move now: highlight is on, a player on Manual is to move, and nobody is editing. */
  shouldShowBestMove(): boolean;
  /** How long a search for this player thinks, in milliseconds. */
  getTimeLimit(player: Player): number;
  /** Is MinnieMax thinking for this player now? With no player, whether it's thinking at all. */
  isThinking(player?: Player): boolean;

  /** The step the game is at now. */
  getState(): Step<State>;
  /** Add a step (after a move, usually), save, and run onChange. */
  pushState(state: State, player: Player): void;
  /** Swap the current step for another, save, and run onChange. */
  replaceState(state: State, player: Player): void;
  /** Go back to the last turn a person played. False when there was nothing to undo. */
  undo(): boolean;
  /** Is there a step for undo() to go back to? */
  canUndo(): boolean;
  /** Start again from initialState. */
  newGame(): void;

  /** The board being edited, or null. Nothing in it is saved until stopEditing(). */
  readonly editing: Draft<any> | null;
  /** Is that board different from how it started? The turn alone doesn't count. */
  readonly isEdited: boolean;
  /**
   * Start editing the board: a copy of the current state, or your own draft in any shape. The game
   * waits meanwhile. A move, undo() or newGame() drops the draft. Runs onChange.
   */
  startEditing(): Draft<State>;
  startEditing<Shape>(draft: Shape): Draft<Shape>;
  /**
   * Finish editing. A changed board becomes a new step, with this state and player (the draft's
   * unless you say). False if the board wasn't being edited.
   */
  stopEditing(state?: State, player?: Player): boolean;
  /** Stop editing and drop the draft. False if there was none. */
  cancelEditing(): boolean;
  /** Give the turn to the other player, in the draft while editing and in the game otherwise. */
  switchTurn(state?: State): void;

  /**
   * The best moves to show now, best first, or null when there are none to show: highlight is off,
   * it's MinnieMax's turn, the board is being edited, or the game is over or has changed since.
   */
  getSuggestions(): Promise<ScoredMove<Move>[] | null>;
  /** Draw the board now, with null, and again with the best moves once there are some to show. */
  suggest(draw: (moves: ScoredMove<Move>[] | null) => void): Promise<ScoredMove<Move>[] | null>;
  /** Is this state, as given to getMoves, one the game has already moved on from? Give those every legal move. */
  isPast(state: State): boolean;
  /**
   * Every legal move with its score, best first. With no arguments it scores the current step.
   * [] for a finished game; null if the game or a choice changed before it was done.
   */
  getScoredMoves(): Promise<ScoredMove<Move>[] | null>;
  getScoredMoves(state: State, player: Player): Promise<ScoredMove<Move>[] | null>;

  /** Run a function on every "change" or "thinking". Returns a function that stops it. */
  on(type: "change" | "thinking", fn: (event: MinnieMaxEvent<State, Move>) => void): () => void;
  /** Stop a function added with on(). */
  off(type: "change" | "thinking", fn: (event: MinnieMaxEvent<State, Move>) => void): void;
}

export default MinnieMax;
export { MinnieMax };

declare global {
  interface Window {
    MinnieMax: typeof MinnieMax;
  }
}
