/* MinnieMax 4.3: a look-ahead engine and control bar for two-player games.
   https://github.com/bracketdash/minnie-max (the README has the full guide)

   const minnie = new MinnieMax({
     initialState, getMoves, getNextState, getStateScore, isGameOver,  // the rules
     el, localStorageKey,                                              // the control bar, and saving
     onChange: ({ minnie }) => { draw(); minnie.getScoredMoves().then(showBest); },
   });

   Give it players: { 1: "Black", 2: "White" } and the control bar also lets someone play
   against it, or watch it play itself: on its turn, MinnieMax plays its best move.

   Works as a plain <script> (the global MinnieMax) and in Node (require). */
class MinnieMax {
  static version = "4.3.0";

  /** The control bar's speeds: at least how long MinnieMax takes over a move of its own, in milliseconds. */
  static speeds = { Slow: 3000, Normal: 1000, Fast: 500 };

  // The rules (yours), as given in the config.
  getMoves;
  getNextState;
  getStateScore;
  isGameOver;
  getStateKey;
  isValidState;

  // Settings and callbacks, as given in the config. Change them whenever you like.
  timeLimit;
  initialState;
  localStorageKey;
  onChange;
  el;
  /** The two players' names, { 1: "Black", 2: "White" }, for the control bar's "You play" choice; null for none. */
  players;
  /** Every step of the game so far, oldest first: [{ state, player }]. Read it; change it with the methods. */
  history;

  #movesAhead = 4;
  #aiPlayer = 0; // the player MinnieMax plays for: 1 or 2, 3 for both, or 0 for neither
  #aiDelay = MinnieMax.speeds.Normal;
  #changes = 0; // counts changes to the game and to movesAhead, so a stale request can be skipped
  #searches = 0; // how many requests are waiting or running, for the thinking orb
  #bar = null; // the control bar's parts, once mounted

  constructor(config = {}) {
    for (const name of ["getMoves", "getNextState", "getStateScore"]) {
      if (typeof config[name] !== "function") {
        throw new TypeError(`MinnieMax: config.${name} must be a function. See the README for what it gets and returns.`);
      }
    }

    this.getMoves = config.getMoves;
    this.getNextState = config.getNextState;
    this.getStateScore = config.getStateScore;
    this.isGameOver = config.isGameOver || (() => false);
    this.getStateKey = config.getStateKey || null;
    this.isValidState = config.isValidState || null;
    this.timeLimit = config.timeLimit || 0;
    this.initialState = config.initialState;
    this.localStorageKey = config.localStorageKey || null;
    this.onChange = config.onChange || null;
    this.el = config.el || null;
    this.players = config.players ? { 1: String(config.players[1]), 2: String(config.players[2]) } : null;
    // initialMovesAhead is the version 3 name, still read so an old config keeps its depth.
    this.movesAhead = config.movesAhead ?? config.initialMovesAhead ?? 4;
    this.history = this.#load() || [this.#firstStep()];
    this.#aiPlayer = checkAiPlayer(this.#loadAiPlayer() ?? config.aiPlayer ?? 0);
    this.#aiDelay = checkAiDelay(this.#loadAiDelay() ?? config.aiDelay ?? MinnieMax.speeds.Normal);

    if (this.el) this.#mount();
    if (config.onReady) config.onReady({ minnie: this });
    this.#announce();
    this.#autoplay();
  }

  /** How many moves (counting both players) to look ahead: a whole number, 1 or more. */
  get movesAhead() {
    return this.#movesAhead;
  }

  set movesAhead(n) {
    const whole = Math.floor(Number(n));
    if (!(whole >= 1)) throw new RangeError(`MinnieMax: movesAhead must be 1 or more, not ${JSON.stringify(n)}.`);
    if (whole === this.#movesAhead) return;
    this.#movesAhead = whole;
    this.#changes++;
    this.#render();
    if (this.history) this.#autoplay(); // a move MinnieMax was working out starts again, at the new depth
  }

  /**
   * The player MinnieMax plays for: 1 or 2, 3 to play both sides (against itself), or 0 when it
   * plays for neither and only gives advice. On its turn it plays its best move by itself.
   * Setting it saves it and runs onChange.
   */
  get aiPlayer() {
    return this.#aiPlayer;
  }

  set aiPlayer(player) {
    checkAiPlayer(player);
    if (player === this.#aiPlayer) return;
    this.#aiPlayer = player;
    this.#changes++;
    this.#saveSetting("-ai", player);
    this.#render();
    this.#announce();
    this.#autoplay();
  }

  /**
   * At least how long MinnieMax takes over a move of its own, in milliseconds, so people can
   * follow the game: one of MinnieMax.speeds from the control bar, or any number from code.
   * Setting it saves it.
   */
  get aiDelay() {
    return this.#aiDelay;
  }

  set aiDelay(ms) {
    checkAiDelay(ms);
    if (ms === this.#aiDelay) return;
    this.#aiDelay = ms;
    this.#saveSetting("-speed", ms);
    this.#render();
  }

  /** Is it MinnieMax's turn to move, in a game that isn't over? Then it's working out its move. */
  isAiTurn() {
    const { state, player } = this.getState();
    const mine = this.#aiPlayer === 3 || (this.#aiPlayer !== 0 && player === this.#aiPlayer);
    return mine && !this.isGameOver({ minnie: this, state });
  }

  /** The step the game is at now: { state, player }, where player moves next. */
  getState() {
    return this.history[this.history.length - 1];
  }

  /** Add a step (after a move, usually), save, and fire onChange. */
  pushState(state, player) {
    this.history.push({ state, player: checkPlayer(player) });
    this.#gameChanged();
  }

  /** Swap the current step for another (to fix the board or hand over the turn), save, and fire onChange. */
  replaceState(state, player) {
    this.history[this.history.length - 1] = { state, player: checkPlayer(player) };
    this.#gameChanged();
  }

  /**
   * Go back one step, as the Undo Move button does. Playing against MinnieMax, go back to
   * the last step that was the other player's turn, so MinnieMax's reply goes too. While it
   * plays both sides there's no turn of yours to go back to. Returns false when there was
   * nothing to undo.
   */
  undo() {
    const to = this.#undoTo();
    if (to < 0) return false;
    this.history = this.history.slice(0, to + 1);
    this.#gameChanged();
    return true;
  }

  /** Start again from initialState, as the New Game button does. */
  newGame() {
    this.history = [this.#firstStep()];
    this.#gameChanged();
  }

  /**
   * Every legal move for the player to move, each with its score, best first:
   * a Promise of [{ move, score, depth }]. With no arguments it scores the current step.
   * A finished game has no moves, so it resolves to []. If the game (or movesAhead) changes
   * before the search starts, the search is skipped and it resolves to null: ask again then.
   */
  getScoredMoves(state, player) {
    if (arguments.length === 0) ({ state, player } = this.getState());
    try {
      checkPlayer(player);
    } catch (error) {
      return Promise.reject(error);
    }
    const asked = this.#changes;
    this.#thinking(+1);
    return new Promise((resolve, reject) => {
      afterPaint(() => {
        try {
          resolve(asked === this.#changes ? this.#search(state, player) : null);
        } catch (error) {
          reject(error);
        } finally {
          this.#thinking(-1);
        }
      });
    });
  }

  /* ---------- thinking ---------- */

  /** On MinnieMax's turn, work out its best move and play it, unless the game changes first. */
  #autoplay() {
    if (!this.isAiTurn()) return;
    const asked = this.#changes;
    const started = now();
    this.getScoredMoves().then(
      (scored) => {
        if (!scored || scored.length === 0 || asked !== this.#changes) return;
        setTimeout(() => {
          if (asked !== this.#changes || !this.isAiTurn()) return;
          const { state, player } = this.getState();
          const next = this.getNextState({ minnie: this, state, player, move: scored[0].move });
          this.pushState(next.state, next.player);
        }, Math.max(0, this.aiDelay - (now() - started)));
      },
      (error) => setTimeout(() => { throw error; }), // a rules function threw: let the page see it
    );
  }

  #search(state, player) {
    if (this.isGameOver({ minnie: this, state })) return [];
    const moves = this.getMoves({ minnie: this, state, player });
    if (moves.length === 0) return [];
    const goal = this.#movesAhead;
    const deadline = this.timeLimit > 0 ? now() + this.timeLimit : Infinity;
    // With a time limit, look 1 move ahead, then 2, and so on, keeping the deepest
    // answer that finished in time. Without one, go straight to the full depth.
    const deepening = deadline !== Infinity;
    const search = this.#minimaxSearch(state, player, deepening);
    let scores = null;
    let depth = deepening ? 1 : goal;
    for (; depth <= goal; depth++) {
      try {
        // The first pass always finishes, so there's always an answer.
        const pass = search(moves, depth, scores ? deadline : Infinity);
        scores = pass.scores;
        if (!pass.cut) break; // every line ended before this depth: looking further changes nothing
      } catch (error) {
        if (error !== OUT_OF_TIME) throw error;
        depth--;
        break;
      }
    }
    depth = Math.min(depth, goal);
    return moves
      .map((move, order) => ({ move, score: scores[order], depth, order }))
      .sort((a, b) => b.score - a.score || a.order - b.order) // best first; ties keep getMoves' order
      .map(({ move, score, depth }) => ({ move, score, depth }));
  }

  /** A finished position's score, from `player`'s side: their score minus the opponent's. */
  #scorer(player) {
    const opponent = player === 1 ? 2 : 1;
    const minnie = this;
    // currPlayer is the version 3 name for lastPlayer, still passed so old scorers work.
    return (state, movesRemaining, lastPlayer) =>
      this.getStateScore({ minnie, state, player, movesRemaining, lastPlayer, currPlayer: lastPlayer }) -
      this.getStateScore({ minnie, state, player: opponent, movesRemaining, lastPlayer, currPlayer: lastPlayer });
  }

  /* Minimax with alpha-beta pruning. Values are always from the asking player's side: they
     take the highest, their opponent the lowest. Who moves next comes from getNextState,
     so extra turns work. Every move at the top gets a full search, so every score is exact
     for the depth, not just the best one. With getStateKey, a position reached again is
     looked up rather than searched; when deepening, the move that was best there on the
     shallower pass is tried first, which lets the pruning skip far more. (Without deepening
     that ordering costs more than it saves, so it's left out.) */
  #minimaxSearch(rootState, player, deepening) {
    const score = this.#scorer(player);
    const memo = this.getStateKey ? new Map() : null; // "key|movesRemaining" → { value, bound }
    const bestFirst = this.getStateKey && deepening ? new Map() : null; // "key" → index of the best move found there
    const minnie = this;
    let deadline = Infinity;
    let cut = false;

    const value = (state, toMove, movesRemaining, alpha, beta, lastPlayer) => {
      if (movesRemaining < 1) {
        // Only deepening needs to know whether the game went on past here.
        if (deepening && !cut && !this.isGameOver({ minnie, state })) cut = true;
        return score(state, movesRemaining, lastPlayer);
      }
      if (this.isGameOver({ minnie, state })) return score(state, movesRemaining, lastPlayer);
      const moves = this.getMoves({ minnie, state, player: toMove });
      if (moves.length === 0) return score(state, movesRemaining, lastPlayer);
      if (deadline !== Infinity && now() > deadline) throw OUT_OF_TIME;

      let key, memoKey;
      if (memo) {
        key = this.getStateKey({ minnie, state, player: toMove });
        memoKey = key + "|" + movesRemaining;
        const seen = memo.get(memoKey);
        if (seen) {
          if (seen.cut) cut = true;
          if (seen.bound === 0) return seen.value;
          if (seen.bound > 0) alpha = Math.max(alpha, seen.value);
          else beta = Math.min(beta, seen.value);
          if (alpha >= beta) return seen.value;
        }
      }

      const alpha0 = alpha;
      const beta0 = beta;
      const maximizing = toMove === player;
      let first = bestFirst ? bestFirst.get(key) ?? 0 : 0;
      if (first >= moves.length) first = 0;
      const cutAbove = cut;
      cut = false;
      let best = maximizing ? -Infinity : Infinity;
      let bestIndex = first;
      for (let i = 0; i < moves.length; i++) {
        // The move that was best here before goes first; the rest follow in order.
        const index = i === 0 ? first : i <= first ? i - 1 : i;
        const next = this.getNextState({ minnie, state, player: toMove, move: moves[index] });
        const v = value(next.state, next.player, movesRemaining - 1, alpha, beta, toMove);
        if (maximizing ? v > best : v < best) {
          best = v;
          bestIndex = index;
        }
        if (maximizing) alpha = Math.max(alpha, best);
        else beta = Math.min(beta, best);
        if (alpha >= beta) break;
      }

      if (memo) {
        // bound 0: exact; 1: at least this much (cut off high); -1: at most this much (cut off low).
        // cut: some line below here stopped at the depth rather than at the end of the game.
        memo.set(memoKey, { value: best, bound: best <= alpha0 ? -1 : best >= beta0 ? 1 : 0, cut });
        if (bestFirst) bestFirst.set(key, bestIndex);
      }
      cut = cut || cutAbove;
      return best;
    };

    return (moves, depth, passDeadline) => {
      deadline = passDeadline;
      cut = false;
      const scores = moves.map((move) => {
        const next = this.getNextState({ minnie, state: rootState, player, move });
        return value(next.state, next.player, depth - 1, -Infinity, Infinity, player);
      });
      return { scores, cut };
    };
  }

  #thinking(change) {
    this.#searches += change;
    if (!this.#bar) return;
    const busy = this.#searches > 0;
    this.#bar.orb.classList.toggle("active", busy);
    this.el.setAttribute("aria-busy", String(busy));
  }

  /* ---------- the game history ---------- */

  /** The step Undo goes back to, or -1 for none. */
  #undoTo() {
    if (this.#aiPlayer === 3) return -1; // it would only play the same move again
    for (let i = this.history.length - 2; i >= 0; i--) {
      if (this.#aiPlayer === 0 || this.history[i].player !== this.#aiPlayer) return i;
    }
    return -1;
  }

  #firstStep() {
    return { state: copy(this.initialState), player: 1 };
  }

  #gameChanged() {
    this.#changes++;
    this.#save();
    this.#render();
    this.#announce();
    this.#autoplay();
  }

  #announce() {
    if (this.onChange) this.onChange({ minnie: this });
  }

  /** The saved game, without any steps that don't make sense; null if there's nothing to use. */
  #load() {
    let saved;
    try {
      saved = this.localStorageKey && JSON.parse(localStorage.getItem(this.localStorageKey));
    } catch (error) {
      return null; // no storage here, or a save that isn't JSON
    }
    if (!Array.isArray(saved)) return null;
    const steps = saved.filter((step) => {
      if (!step || typeof step !== "object" || !("state" in step) || (step.player !== 1 && step.player !== 2)) return false;
      if (!this.isValidState) return true;
      try {
        return !!this.isValidState({ minnie: this, state: step.state, player: step.player });
      } catch (error) {
        return false;
      }
    });
    return steps.length > 0 ? steps : null;
  }

  /** Saves the history; when it's too big to fit, the oldest steps are left out of the save. */
  #save() {
    if (!this.localStorageKey) return;
    for (let steps = this.history; steps.length > 0; steps = steps.slice(1)) {
      try {
        localStorage.setItem(this.localStorageKey, JSON.stringify(steps));
        return;
      } catch (error) {
        if (!isQuotaError(error)) return; // no storage here (private mode, Node): play on unsaved
      }
    }
  }

  #loadAiPlayer() {
    const saved = this.#loadSetting("-ai");
    return [0, 1, 2, 3].includes(saved) ? saved : null;
  }

  #loadAiDelay() {
    // Only the control bar saves a speed, so one it no longer offers (from an older version) is dropped.
    const saved = this.#loadSetting("-speed");
    return Object.values(MinnieMax.speeds).includes(saved) ? saved : null;
  }

  /** A choice from the control bar, saved beside the game under its key plus a suffix. */
  #loadSetting(suffix) {
    try {
      return this.localStorageKey ? JSON.parse(localStorage.getItem(this.localStorageKey + suffix)) : null;
    } catch (error) {
      return null;
    }
  }

  #saveSetting(suffix, value) {
    if (!this.localStorageKey) return;
    try {
      localStorage.setItem(this.localStorageKey + suffix, JSON.stringify(value));
    } catch (error) {
      // no storage here: the choice lasts until the page closes
    }
  }

  /* ---------- the control bar ---------- */

  #mount() {
    const root = this.el.shadowRoot || this.el.attachShadow({ mode: "open" });
    root.innerHTML = CONTROL_BAR;
    this.#bar = {
      value: root.querySelector(".value"),
      down: root.querySelector(".down"),
      undo: root.querySelector(".undo"),
      orb: root.querySelector(".thinking-orb"),
      playAs: root.querySelector(".play-as"),
      choices: [...root.querySelectorAll(".play-as button")],
      speed: root.querySelector(".speed"),
      speeds: [...root.querySelectorAll(".speed button")],
    };
    root.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      if (button.dataset.ai) {
        this.aiPlayer = Number(button.dataset.ai);
      } else if (button.dataset.delay) {
        this.aiDelay = Number(button.dataset.delay);
      } else if (button.classList.contains("up") || button.classList.contains("down")) {
        this.movesAhead += button.classList.contains("up") ? 1 : -1;
        this.#announce();
      } else if (button.classList.contains("reset")) {
        this.newGame();
      } else if (button.classList.contains("undo")) {
        this.undo();
      }
    });
    this.#render();
  }

  #render() {
    if (!this.#bar) return;
    this.#bar.value.textContent = this.#movesAhead;
    this.#bar.down.disabled = this.#movesAhead <= 1;
    this.#bar.undo.disabled = this.#undoTo() < 0;
    this.#bar.playAs.hidden = !this.players;
    for (const button of this.#bar.choices) {
      const ai = Number(button.dataset.ai);
      // "Black" means you play black, so MinnieMax plays the other one.
      if ((ai === 1 || ai === 2) && this.players) button.textContent = this.players[ai === 1 ? 2 : 1];
      button.setAttribute("aria-pressed", String(ai === this.#aiPlayer));
    }
    // How fast MinnieMax moves matters only while it plays.
    this.#bar.speed.hidden = !this.players || this.#aiPlayer === 0;
    for (const button of this.#bar.speeds) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.delay) === this.#aiDelay));
    }
  }
}

/* ---------- helpers ---------- */

const OUT_OF_TIME = Symbol("out of time");

const now = () => (typeof performance === "object" ? performance.now() : Date.now());

function checkAiPlayer(player) {
  if (![0, 1, 2, 3].includes(player)) throw new TypeError(`MinnieMax: aiPlayer must be 0, 1, 2 or 3, not ${JSON.stringify(player)}.`);
  return player;
}

function checkAiDelay(ms) {
  if (!(typeof ms === "number" && ms >= 0 && ms < Infinity)) throw new RangeError(`MinnieMax: aiDelay must be a number of milliseconds, 0 or more, not ${JSON.stringify(ms)}.`);
  return ms;
}

function checkPlayer(player) {
  if (player !== 1 && player !== 2) throw new TypeError(`MinnieMax: player must be 1 or 2, not ${JSON.stringify(player)}.`);
  return player;
}

/** A copy of a state, so a game that changes its states in place can't change initialState. */
function copy(state) {
  if (state === undefined) return state;
  return typeof structuredClone === "function" ? structuredClone(state) : JSON.parse(JSON.stringify(state));
}

function isQuotaError(error) {
  return !!error && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.code === 22);
}

/** Runs fn once the page has had a chance to paint (so the thinking orb shows before a long search). */
function afterPaint(fn) {
  const visible = typeof document === "object" && !document.hidden;
  if (visible && typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(fn, 0));
  else setTimeout(fn, 0);
}

const ARROW = '<svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M5 0 10 6H0z" fill="currentColor"/></svg>';

const CONTROL_BAR = `
  <style>
    :host {
      display: block;
    }

    button {
      -webkit-tap-highlight-color: transparent;
      background: none;
      border: 0;
      color: inherit;
      cursor: pointer;
      font: inherit;
      margin: 0;
      padding: 0;
    }

    button:focus-visible {
      outline: 2px solid var(--hl-accent, #36658c);
      outline-offset: 2px;
    }

    button:disabled {
      cursor: default;
      opacity: 0.45;
    }

    .think-x-moves-ahead {
      align-items: center;
      color: var(--hl-text, #3a4552);
      display: flex;
      font-size: 16px;
      gap: 12px;
      justify-content: center;
      margin: 24px auto 16px;
      user-select: none;
    }

    [hidden] {
      display: none !important;
    }

    /* You play: Both, Black, White or Neither; and how fast MinnieMax moves. */
    .play-as,
    .speed {
      align-items: center;
      color: var(--hl-text, #3a4552);
      display: flex;
      font-size: 16px;
      gap: 12px;
      justify-content: center;
      margin: 24px auto 0;
      user-select: none;
    }

    .speed {
      margin-top: 12px;
    }

    .choices {
      background: var(--hl-surface-3, #eceff3);
      border-radius: var(--hl-radius, 8px);
      display: inline-flex;
      gap: 2px;
      padding: 2px;
    }

    .choices button {
      border-radius: calc(var(--hl-radius, 8px) - 2px);
      color: var(--hl-muted, #66717d);
      font-size: 14px;
      font-weight: 500;
      height: 30px;
      padding: 0 10px;
      transition: background-color var(--hl-ease, 140ms ease), color var(--hl-ease, 140ms ease);
    }

    .choices button:hover {
      color: var(--hl-ink, #1c2530);
    }

    .choices button[aria-pressed="true"] {
      background: var(--hl-surface, #fff);
      box-shadow: var(--hl-shadow-sm, 0 1px 2px rgb(16 24 40 / 0.06));
      color: var(--hl-ink, #1c2530);
    }

    /* The ▲ N ▼ stepper. */
    .number {
      background: var(--hl-surface, #fff);
      border: 1px solid var(--hl-line-strong, #c5ccd3);
      border-radius: var(--hl-radius, 8px);
      box-shadow: var(--hl-shadow-sm, 0 1px 2px rgb(16 24 40 / 0.06));
      display: flex;
      flex-direction: column;
      overflow: hidden;
      width: 52px;
    }

    .up,
    .down {
      align-items: center;
      color: var(--hl-muted, #66717d);
      display: flex;
      height: 24px;
      justify-content: center;
      transition: background-color var(--hl-ease, 140ms ease), color var(--hl-ease, 140ms ease);
    }

    .down svg {
      transform: rotate(180deg);
    }

    .up:focus-visible,
    .down:focus-visible {
      outline-offset: -2px;
    }

    .up:not(:disabled):hover,
    .down:not(:disabled):hover {
      background: var(--hl-surface-2, #f5f7f9);
      color: var(--hl-ink, #1c2530);
    }

    .up:not(:disabled):active,
    .down:not(:disabled):active {
      background: var(--hl-surface-3, #eceff3);
    }

    .value {
      border-bottom: 1px solid var(--hl-line, #dde2e7);
      border-top: 1px solid var(--hl-line, #dde2e7);
      color: var(--hl-ink, #1c2530);
      font-size: 28px;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      line-height: 44px;
      text-align: center;
    }

    /* Glows and swirls while the engine is thinking. */
    .thinking-orb {
      background: var(--hl-surface-3, #eceff3);
      border-radius: 50%;
      flex: none;
      height: 36px;
      overflow: hidden;
      position: relative;
      transition: background-color 0.6s ease, transform 0.6s ease;
      width: 36px;
    }

    .thinking-orb::before {
      animation: swirl 3s linear infinite paused;
      background: conic-gradient(from 0deg, var(--hl-accent, #36658c), var(--hl-accent-press, #244a6a), var(--hl-accent-hover, #2d5677), var(--hl-accent, #36658c));
      border-radius: 50%;
      content: "";
      inset: 0;
      opacity: 0;
      pointer-events: none;
      position: absolute;
      transition: opacity 0.6s ease;
    }

    .thinking-orb.active {
      animation: pulse 3s ease-in-out infinite;
      background: var(--hl-accent, #36658c);
    }

    .thinking-orb.active::before {
      animation-play-state: running;
      opacity: 0.6;
    }

    @keyframes swirl {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.08); }
    }

    @media (prefers-reduced-motion: reduce) {
      .thinking-orb.active,
      .thinking-orb::before {
        animation: none;
      }
    }

    /* New Game and Undo Move. */
    .buttons {
      align-items: center;
      display: flex;
      gap: 8px;
      justify-content: center;
      margin: 0 auto 24px;
      user-select: none;
    }

    .buttons button {
      align-items: center;
      background: var(--hl-surface, #fff);
      border: 1px solid var(--hl-line-strong, #c5ccd3);
      border-radius: var(--hl-radius, 8px);
      box-shadow: var(--hl-shadow-sm, 0 1px 2px rgb(16 24 40 / 0.06));
      color: var(--hl-text, #3a4552);
      display: inline-flex;
      font-size: 14px;
      font-weight: 500;
      height: 34px;
      padding: 0 14px;
      transition: background-color var(--hl-ease, 140ms ease);
    }

    .buttons button:not(:disabled):hover {
      background: var(--hl-surface-2, #f5f7f9);
    }

    .buttons button:not(:disabled):active {
      background: var(--hl-surface-3, #eceff3);
      box-shadow: none;
    }
  </style>
  <div class="play-as" part="players" hidden>
    <span>You play</span>
    <div class="choices" role="group" aria-label="Who you play">
      <button type="button" data-ai="0" part="choice">Both</button>
      <button type="button" data-ai="2" part="choice"></button>
      <button type="button" data-ai="1" part="choice"></button>
      <button type="button" data-ai="3" part="choice">Neither</button>
    </div>
  </div>
  <div class="speed" part="speed" hidden>
    <span>Speed</span>
    <div class="choices" role="group" aria-label="How fast MinnieMax moves">
      ${Object.entries(MinnieMax.speeds).map(([name, ms]) => `<button type="button" data-delay="${ms}" part="choice">${name}</button>`).join("")}
    </div>
  </div>
  <div class="think-x-moves-ahead" part="depth">
    <span>Think</span>
    <div class="number" role="group" aria-label="Moves to look ahead">
      <button type="button" class="up" part="button" aria-label="Look one more move ahead">${ARROW}</button>
      <output class="value" part="value"></output>
      <button type="button" class="down" part="button" aria-label="Look one move less ahead">${ARROW}</button>
    </div>
    <span>moves ahead:</span>
    <div class="thinking-orb" part="orb" aria-hidden="true"></div>
  </div>
  <div class="buttons">
    <button type="button" class="reset" part="button">New Game</button>
    <button type="button" class="undo" part="button">Undo Move</button>
  </div>
`;

if (typeof module === "object" && module.exports) {
  module.exports = MinnieMax;
}
