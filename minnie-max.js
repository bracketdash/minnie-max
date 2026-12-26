/*! MinnieMax v7.2.0: a look-ahead engine for two-player games. MIT License.
   https://github.com/bracketdash/minnie-max (the guide: https://bracketdash.github.io/minnie-max/)

   const minnie = new MinnieMax({
     initialState, getMoves, getNextState, getStateScore, isGameOver,  // the rules
     localStorageKey,                                                  // saving
     onChange: ({ minnie }) => { draw(); minnie.getScoredMoves().then(showBest); },
   });

   You describe the rules. MinnieMax suggests the best move, keeps the game's history (saved
   between visits) and plays either side itself: each player, p1 and p2, is "manual" (a person
   plays that side) or "low", "medium" or "high" (MinnieMax plays it, thinking that long: it looks
   1 move ahead, then 2, then 3, as far as it gets in the time, giving the page a turn every few
   milliseconds so taps and drawing never wait). A position that comes up a third time ends the
   game in a draw, so it can't play itself in circles forever.

   This file is the engine alone: no page needed. The control bar people use to choose who plays
   each side is minnie-max-controls.js, the <minnie-max-controls> element.

   Works as a plain <script> (the global MinnieMax), in Node (require), as a module (import
   MinnieMax from "minnie-max") and as a Playset plugin (Playset.MinnieMax). */
(function (root) {
  "use strict";

  class MinnieMax {
    static version = "7.2.0";

    /**
     * Draws the control bar for a MinnieMax in an element: (minnie, el) => void. Null until
     * minnie-max-controls.js is loaded, which sets it; config.el needs it.
     */
    static mount = null;

    /** MinnieMax as a Playset plugin: Playset.use(MinnieMax.plugin) adds Playset.MinnieMax. A page with both scripts does this by itself. */
    static plugin = null;

    /** How many times the same position (and player to move) can come up before the game is a draw. */
    static repeatsForDraw = 3;

    /**
     * How long each effort thinks, in milliseconds. MinnieMax looks as many moves ahead as it can
     * in that time. It's the most it takes over a move of its own: once its search is done it
     * moves (though never sooner than minMoveTime). A game can change them with config.efforts.
     */
    static efforts = { low: 450, medium: 900, high: 4600 };

    /**
     * How long, in milliseconds, a search works before it gives the page a turn (to handle taps
     * and draw a frame) and carries on. Shorter keeps the page smoother; longer thinks a little
     * faster.
     */
    static sliceTime = 10;

    /**
     * How many positions a search remembers (with getStateKey) before it starts forgetting the
     * oldest. It keeps up to twice this many. Fewer uses less memory and keeps the browser's
     * clean-ups short; more saves looking at the same positions again.
     */
    static memoSize = 1 << 17;

    // The rules (yours), as given in the config.
    getMoves;
    getNextState;
    getStateScore;
    isGameOver;
    getStateKey;
    isValidState;

    // Settings and callbacks, as given in the config. Change them whenever you like.
    /** This game's time for each effort: MinnieMax.efforts with any config.efforts on top. */
    efforts;
    /** The most moves ahead a search looks, however much time is left: Infinity (the default) for no limit. */
    maxMovesAhead;
    /** The least time, in milliseconds, MinnieMax takes over a move of its own (a third of a second unless the config says otherwise). */
    minMoveTime;
    initialState;
    localStorageKey;
    onChange;
    el;
    /** Should a control bar show its P1 and P2 rows (Manual, Low, Mid, High)? True unless the config says playAs: false. */
    playAs;
    /** Every step of the game so far, oldest first: [{ state, player }]. Read it; change it with the methods. */
    history;

    #effort = "medium"; // how hard suggestions for a Manual player think
    #highlight = true; // is "Highlight best move" ticked?
    #forceHighlight = false; // is it kept ticked? true, or a sentence saying why
    #sides = { 1: "manual", 2: "manual" }; // each player: "manual", or the effort MinnieMax plays them at
    #changes = 0; // counts changes to the game and to the choices, so a stale request can be skipped
    #searches = { 1: 0, 2: 0 }; // how many requests for each player are waiting or running, for their orbs
    #turn = null; // MinnieMax's own move in progress, { player, timer }: it keeps that row's orb lit
    #edit = null; // the board being set up by hand, { draft, before }: see startEditing
    #listeners = { change: new Set(), thinking: new Set() }; // functions added with on()
    #moveSteps = new WeakMap(); // step → { prev, byMove }: whether a move led to it from prev

    constructor(config = {}) {
      for (const name of ["getMoves", "getNextState", "getStateScore"]) {
        if (typeof config[name] !== "function") {
          throw new TypeError(
            `MinnieMax: config.${name} must be a function. See https://bracketdash.github.io/minnie-max/guide.html for what it gets and returns.`,
          );
        }
      }

      this.getMoves = config.getMoves;
      this.getNextState = config.getNextState;
      this.getStateScore = config.getStateScore;
      this.isGameOver = config.isGameOver || (() => false);
      this.getStateKey = config.getStateKey || null;
      this.isValidState = config.isValidState || null;
      this.initialState = config.initialState;
      this.localStorageKey = config.localStorageKey || null;
      this.onChange = config.onChange || null;
      this.el = config.el || null;
      this.playAs = config.playAs !== false;
      this.efforts = checkEfforts({ ...MinnieMax.efforts, ...config.efforts });
      this.maxMovesAhead = checkMaxMovesAhead(config.maxMovesAhead ?? Infinity);
      this.minMoveTime = checkMinMoveTime(config.minMoveTime ?? 333);
      if ("aiPlayer" in config) throw new TypeError(AI_PLAYER_GONE);
      this.history = this.#load() || [this.#firstStep()];
      this.#effort = checkEffort(config.effort ?? "medium");
      const saved = this.#loadSides();
      for (const player of [1, 2])
        this.#sides[player] = saved[player] ?? checkSide(config["p" + player] ?? "manual", "p" + player);
      const highlight = this.#loadSetting("-highlight");
      this.#highlight = typeof highlight === "boolean" ? highlight : checkHighlight(config.highlight ?? true);
      this.#forceHighlight = checkForceHighlight(config.forceHighlight ?? false);

      if (this.el) {
        if (typeof MinnieMax.mount !== "function") throw new TypeError(NO_CONTROLS);
        MinnieMax.mount(this, this.el);
      }
      if (config.onReady) config.onReady({ minnie: this });
      this.#announce({ stepped: true });
      this.#autoplay();
    }

    /**
     * Who plays player 1: "manual" (a person) or "low", "medium" or "high" (MinnieMax, thinking that
     * hard). Setting it saves it and runs onChange; on its turn, MinnieMax moves.
     */
    get p1() {
      return this.#sides[1];
    }

    set p1(choice) {
      this.#setSide(1, choice);
    }

    /** Who plays player 2, the same way as p1. */
    get p2() {
      return this.#sides[2];
    }

    set p2(choice) {
      this.#setSide(2, choice);
    }

    /** Does MinnieMax play this player (1 or 2)? */
    isAi(player) {
      return this.#sides[checkPlayer(player)] !== "manual";
    }

    /**
     * The players MinnieMax plays, as one number: 0 for neither, 1 or 2 for that player, 3 for both.
     * Read only: choose with p1 and p2.
     */
    get aiPlayer() {
      return (this.isAi(1) ? 1 : 0) + (this.isAi(2) ? 2 : 0);
    }

    set aiPlayer(player) {
      throw new TypeError(AI_PLAYER_GONE);
    }

    /**
     * How hard MinnieMax thinks over a suggestion for a player on Manual: "low", "medium" or "high". "medium" unless the config says otherwise. Setting
     * it runs onChange, so the page can ask again.
     */
    get effort() {
      return this.#effort;
    }

    set effort(effort) {
      checkEffort(effort);
      if (effort === this.#effort) return;
      this.#effort = effort;
      this.#changes++;
      this.#announce();
      this.#autoplay(); // a move MinnieMax was working out was dropped with the change: start it again
    }

    /**
     * Should the best move be shown ("Highlight best move" in the control bar)? True unless the
     * config says highlight: false. It's a choice for players on Manual: the page shows the best
     * move (and anything else it knows about each move) on their turns only while it's on. Setting
     * it saves it and runs onChange, so the page can show or hide the best move; like any change, it skips a
     * suggestion still being worked out. While forceHighlight is on it's always true, and setting it does nothing.
     */
    get highlight() {
      return this.#highlight || !!this.#forceHighlight;
    }

    set highlight(on) {
      checkHighlight(on);
      if (this.#forceHighlight || on === this.#highlight) return;
      this.#highlight = on;
      this.#changes++; // a suggestion still being worked out resolves to null
      this.#saveSetting("-highlight", on);
      this.#announce();
      this.#autoplay(); // a move MinnieMax was working out was dropped with the change: start it again
    }

    /**
     * Keep the best move showing: true, or a sentence saying why. highlight is then always true, and
     * the control bar's checkbox is ticked and grayed out, with the sentence behind a "?" beside it.
     * The player's own choice is kept, for when this is false again.
     */
    get forceHighlight() {
      return this.#forceHighlight;
    }

    set forceHighlight(force) {
      checkForceHighlight(force);
      if (force === this.#forceHighlight) return;
      this.#forceHighlight = force;
      this.#changes++; // a suggestion still being worked out resolves to null
      this.#announce();
      this.#autoplay(); // a move MinnieMax was working out was dropped with the change: start it again
    }

    /**
     * Should the page show the best move now? True when highlight is on, the player to move is on
     * Manual, and the board isn't being edited. getSuggestions() asks it for you.
     */
    shouldShowBestMove() {
      return this.highlight && !this.#edit && !this.isAi(this.getState().player);
    }

    /** How long a suggestion for a player on Manual thinks, in milliseconds: the effort's time. */
    get timeLimit() {
      return this.efforts[this.#effort];
    }

    /**
     * How long a search for this player thinks, in milliseconds: their own effort's time when
     * MinnieMax plays them, and the effort's time (for a suggestion) when they're on Manual.
     */
    getTimeLimit(player) {
      const side = this.#sides[checkPlayer(player)];
      return side === "manual" ? this.timeLimit : this.efforts[side];
    }

    /**
     * Is it MinnieMax's turn to move, in a game that isn't over? Then it's working out its move.
     * A game is over when isGameOver says so, when it's a draw by repetition, or when the player to
     * move has no moves. While the board is being edited the game waits, so it's nobody's turn.
     */
    isAiTurn() {
      const { state, player } = this.getState();
      const minnie = this;
      return (
        !this.#edit &&
        this.isAi(player) &&
        !this.isGameOver({ minnie, state }) &&
        !this.isDrawByRepetition() &&
        this.getMoves({ minnie, state, player }).length > 0
      );
    }

    /**
     * Has the current position (with the same player to move) come up three times in this game?
     * Then the game is a draw: MinnieMax stops playing its own moves and suggests none, so a game
     * where pieces can move back and forth (Quixo, Boop) can't go round in circles forever.
     * Undo or New Game carries on from there. Only positions reached by moves count: a new
     * variant, an edited board or a turn handed over starts the count again. Positions are told
     * apart by getStateKey when the game has one, and by the whole state otherwise.
     */
    isDrawByRepetition() {
      return this.#timesSeen(this.getState()) >= MinnieMax.repeatsForDraw;
    }

    /** The step the game is at now: { state, player }, where player moves next. */
    getState() {
      return this.history[this.history.length - 1];
    }

    /** Add a step (after a move, usually), save, and fire onChange. */
    pushState(state, player) {
      const before = this.getState();
      this.history.push({ state, player: checkPlayer(player) });
      this.#gameChanged(before);
    }

    /** Swap the current step for another (to fix the board or hand over the turn), save, and fire onChange. */
    replaceState(state, player) {
      this.history[this.history.length - 1] = { state, player: checkPlayer(player) };
      this.#gameChanged();
    }

    /**
     * Go back one step, as the control bar's Undo Move does. Playing against MinnieMax, go back to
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

    /** Start again from initialState, as the control bar's New Game does. */
    newGame() {
      this.history = [this.#firstStep()];
      this.#gameChanged();
    }

    /** Is there a step for undo() to go back to? */
    canUndo() {
      return this.#undoTo() >= 0;
    }

    /* ---------- setting up the board by hand ---------- */

    /**
     * The board being edited, { state, player }, or null when it isn't. It's a draft: change it as
     * you like (its player is who moves next) and draw it. Nothing is saved until stopEditing().
     */
    get editing() {
      return this.#edit && this.#edit.draft;
    }

    /** Is the board being edited different from how it started? The turn alone doesn't count. */
    get isEdited() {
      return !!this.#edit && JSON.stringify(this.#edit.draft.state) !== this.#edit.before.state;
    }

    /**
     * Start editing the board, and return the draft (also at `editing`): a copy of the current
     * state, or your own `draft` when another shape is easier to edit. The game waits meanwhile:
     * MinnieMax makes no moves and gives no suggestions. A move, undo() or newGame() drops the
     * draft; changing who plays, the effort or highlight keeps it. Runs onChange.
     */
    startEditing(draft) {
      if (this.#edit) return this.editing;
      const { state, player } = this.getState();
      const start = draft === undefined ? copy(state) : draft;
      this.#edit = { draft: { state: start, player }, before: { state: JSON.stringify(start), player } };
      this.#changes++; // a suggestion still being worked out resolves to null
      this.#announce();
      this.#autoplay(); // drops a move MinnieMax was working out
      return this.editing;
    }

    /**
     * Finish editing and carry on with the game. A changed board becomes a new step, so Undo takes it back; when
     * only the turn changed, the current step is swapped; when nothing did, the game goes on as it
     * was. The draft is the new state, unless you pass one (tidied up, or made from a draft with a
     * shape of its own). Returns false if the board wasn't being edited.
     */
    stopEditing(state, player) {
      if (!this.#edit) return false;
      const { draft, before } = this.#edit;
      if (state === undefined) state = draft.state;
      player = checkPlayer(player ?? draft.player);
      if (this.isEdited) this.pushState(state, player);
      else if (player !== before.player) this.replaceState(state, player);
      else this.cancelEditing();
      return true;
    }

    /** Stop editing and drop the draft: the game goes on as it was. Returns false if there was none. */
    cancelEditing() {
      if (!this.#edit) return false;
      this.#edit = null;
      this.#changes++;
      this.#announce();
      this.#autoplay();
      return true;
    }

    /**
     * Give the turn to the other player: the draft's while the board is being edited, and the game's
     * otherwise. Pass a state when yours says whose turn it is and has to change too.
     */
    switchTurn(state) {
      const step = this.#edit ? this.editing : this.getState();
      const player = step.player === 1 ? 2 : 1;
      if (!this.#edit) return this.replaceState(state === undefined ? step.state : state, player);
      step.player = player;
      if (state !== undefined) step.state = state;
      this.#announce();
    }

    /**
     * Is MinnieMax thinking for this player (1 or 2) now: working out its own move, or a suggestion
     * the page asked for? With no player, whether it's thinking at all. A control bar lights the
     * player's orb while it's true.
     */
    isThinking(player) {
      if (player === undefined) return this.#searches[1] + this.#searches[2] > 0;
      return this.#searches[checkPlayer(player)] > 0;
    }

    /**
     * Run a function on every "change" (the game, p1, p2, effort or highlight changed: the same
     * moments as onChange, and just before it) or "thinking" (isThinking's answer changed for a
     * player). It gets { minnie, type }, and for a "change" what onChange gets too. Returns a function that stops it, as off() does. This is
     * how a control bar keeps up, and any number of parts of a page can listen.
     */
    on(type, fn) {
      const listeners = this.#listeners[type];
      if (!listeners) throw new TypeError(`MinnieMax: on() takes "change" or "thinking", not ${JSON.stringify(type)}.`);
      if (typeof fn !== "function") throw new TypeError("MinnieMax: on() needs a function to run.");
      listeners.add(fn);
      return () => this.off(type, fn);
    }

    /** Stop a function added with on(). */
    off(type, fn) {
      if (this.#listeners[type]) this.#listeners[type].delete(fn);
    }

    /**
     * Every legal move for the player to move, each with its score, best first:
     * a Promise of [{ move, score, depth }]. With no arguments it scores the current step.
     * `depth` is how many moves ahead it looked: as far as it got in the time
     * (getTimeLimit(player)). A finished game has no moves, so it resolves to []. Every sliceTime
     * milliseconds the page gets a turn, so it never freezes. If the game (or a choice) changes
     * before the search finishes, the search stops and it resolves to null: ask again then.
     */
    getScoredMoves(state, player) {
      if (arguments.length === 0) ({ state, player } = this.getState());
      try {
        checkPlayer(player);
      } catch (error) {
        return Promise.reject(error);
      }
      const asked = this.#changes;
      this.#thinking(player, +1);
      return new Promise((resolve, reject) => {
        afterPaint(async () => {
          try {
            resolve(asked === this.#changes ? await this.#search(state, player, asked) : null);
          } catch (error) {
            reject(error);
          } finally {
            this.#thinking(player, -1);
          }
        });
      });
    }

    /**
     * The best moves to show on the board now, or null when there are none to show: getScoredMoves()
     * for the current step, once shouldShowBestMove() says yes. It's also null when the game is over
     * or changed before the answer was ready, so an old answer never lands on a new board. Ask in
     * onChange, which runs again after every change.
     */
    async getSuggestions() {
      if (!this.shouldShowBestMove()) return null;
      const moves = await this.getScoredMoves();
      return moves && moves.length > 0 ? moves : null;
    }

    /**
     * Draw the board now, and again with the best moves once they're ready: `draw(null)` at once, then
     * draw(moves) when getSuggestions() has some to show. Call it in onChange:
     *   onChange: ({ minnie }) => minnie.suggest((moves) => render(moves)),
     * Returns a Promise of the moves, or null when there were none to show.
     */
    async suggest(draw) {
      if (typeof draw !== "function")
        throw new TypeError("MinnieMax: suggest() needs a function that draws the board.");
      draw(null);
      const moves = await this.getSuggestions();
      if (moves) draw(moves);
      return moves;
    }

    /**
     * Is this state one the game has already moved on from? For a getMoves that lists only the most
     * promising moves: give it the full list for these, or MinnieMax can't tell which moves were
     * played, and misses draws by repetition. It takes the very state MinnieMax passed to getMoves.
     */
    isPast(state) {
      for (let i = this.history.length - 2; i >= 0; i--) if (this.history[i].state === state) return true;
      return false;
    }

    /**
     * What a scored move promises, for games that score a win as `winScore` plus movesRemaining (and
     * a loss as the opposite), as MinnieMax advises: { outcome, moves }. `outcome` is "win", "lose"
     * or "even" (neither, as far as it looked), for the player who makes the move. `moves` is how
     * many moves away the end is, both players' counted and this one included; 0 when it's even.
     */
    static readScore({ score, depth }, winScore) {
      if (!(winScore > 0)) throw new TypeError("MinnieMax: readScore() needs the score of a win, a number above 0.");
      if (Math.abs(score) < winScore) return { outcome: "even", moves: 0 };
      return { outcome: score > 0 ? "win" : "lose", moves: depth - (Math.abs(score) - winScore) };
    }

    /* ---------- thinking ---------- */

    /**
     * On MinnieMax's turn, work out its best move and play it, unless the game changes first. The
     * effort is the most it thinks; it moves once the search is done, but never sooner than
     * minMoveTime, so its moves are easy to follow. isThinking(mover) stays true for the whole turn.
     * Every change calls this, so it first drops a turn still in progress.
     */
    #autoplay() {
      this.#dropTurn();
      if (!this.isAiTurn()) return;
      const asked = this.#changes;
      const started = now();
      const turn = { player: this.getState().player, timer: null };
      this.#turn = turn;
      this.#thinking(turn.player, +1);
      this.getScoredMoves().then(
        (scored) => {
          if (this.#turn !== turn) return; // a change dropped this turn (and started another)
          if (!scored || scored.length === 0 || asked !== this.#changes) return this.#dropTurn();
          turn.timer = setTimeout(
            () => {
              this.#dropTurn();
              if (asked !== this.#changes || !this.isAiTurn()) return;
              const { state, player } = this.getState();
              this.#playMove(state, player, scored);
            },
            Math.max(0, this.minMoveTime - (now() - started)),
          );
        },
        (error) => {
          if (this.#turn === turn) this.#dropTurn();
          setTimeout(() => {
            throw error;
          }); // a rules function threw: let the page see it
        },
      );
    }

    /** Ends MinnieMax's turn in progress, if any: it stops thinking, and its move won't be played. */
    #dropTurn() {
      const turn = this.#turn;
      if (!turn) return;
      this.#turn = null;
      clearTimeout(turn.timer);
      this.#thinking(turn.player, -1);
    }

    /**
     * Play the best move, unless it would bring a position up for the third time and end the game in a
     * draw: then play one of the other moves, at random, so the game carries on. With no other move, the
     * draw stands.
     */
    #playMove(state, player, scored) {
      const after = scored.map(({ move }) => ({
        move,
        next: this.getNextState({ minnie: this, state, player, move }),
      }));
      let pick = after[0];
      if (this.#endsInDraw(pick.next)) {
        const others = after.filter(({ next }) => !this.#endsInDraw(next));
        if (others.length) pick = others[Math.floor(Math.random() * others.length)];
      }
      this.pushState(pick.next.state, pick.next.player);
    }

    /** Would this step, played next, be its position's third time in play? */
    #endsInDraw({ state, player }) {
      const key = this.#stepKey(state, player);
      let times = 1;
      for (const step of this.#played()) if (this.#stepKey(step.state, step.player) === key) times++;
      return times >= MinnieMax.repeatsForDraw;
    }

    /** The scored moves, or null if the game (or a choice) changed while it was thinking. */
    async #search(state, player, asked) {
      if (this.isGameOver({ minnie: this, state })) return [];
      // Scoring the current step, the game so far counts: going back to a position it has already
      // been in scores as a draw, and a position seen three times is one.
      const current = this.getState();
      const isCurrent =
        (state === current.state && player === current.player) ||
        this.#stepKey(state, player) === this.#stepKey(current.state, current.player);
      const seen = isCurrent ? this.#seenKeys() : null;
      if (seen && this.isDrawByRepetition()) return [];
      const moves = this.getMoves({ minnie: this, state, player });
      if (moves.length === 0) return [];
      const goal = this.maxMovesAhead;
      const deadline = now() + this.getTimeLimit(player);
      // Look 1 move ahead, then 2, and so on, keeping the deepest answer that finished in time.
      // A pass works for a slice of time (sliceTime), then lets the page handle taps and draw
      // before it carries on where it stopped; a change meanwhile makes this answer stale.
      const search = this.#minimaxSearch(state, player, seen);
      const slice = { end: now() + MinnieMax.sliceTime };
      let scores = null;
      let repeats = null;
      let depth = 1;
      for (; depth <= goal; depth++) {
        try {
          // The first pass always finishes, so there's always an answer.
          const steps = search(moves, depth, scores ? deadline : Infinity, slice);
          let step;
          while (!(step = steps.next()).done) {
            await pause();
            if (asked !== this.#changes) return null;
            slice.end = now() + MinnieMax.sliceTime;
          }
          scores = step.value.scores;
          repeats = step.value.repeats;
          if (!step.value.cut) break; // every line ended before this depth: looking further changes nothing
        } catch (error) {
          if (error !== OUT_OF_TIME) throw error;
          depth--;
          break;
        }
        if (depth >= goal || now() >= deadline) break;
      }
      depth = Math.min(depth, goal);
      return (
        moves
          .map((move, order) => ({ move, score: scores[order], depth, order, repeat: repeats[order] }))
          // Best first. Of moves that score the same, one that goes somewhere new beats one that goes
          // back to an earlier position; otherwise ties keep getMoves' order.
          .sort((a, b) => b.score - a.score || a.repeat - b.repeat || a.order - b.order)
          .map(({ move, score, depth }) => ({ move, score, depth }))
      );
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
     looked up rather than searched, and the move that was best there on the shallower pass
     is tried first, which lets the pruning skip far more. A position in `seen` (one the game has
     already been in) scores 0, a draw, since playing on from there could go round in circles.

     The search keeps its own stack of positions rather than calling itself, so a pass can stop
     anywhere and carry on later: each pass is a generator that yields when its slice of time
     is up (slice.end), and the caller gives the page a turn before asking it to go on. */
    #minimaxSearch(rootState, player, seen) {
      const score = this.#scorer(player);
      const memo = this.getStateKey ? new Memo() : null; // "key|movesRemaining" → { value, bound }
      const bestFirst = this.getStateKey ? new Memo() : null; // "key" → index of the best move found there
      const minnie = this;
      const stack = []; // the positions a line is going through, each a Frame; reused from pass to pass
      let top = 0; // how many of them are in use
      let cut = false;

      // Look at a position: its value, when that's known without looking at its moves, or OPEN
      // when it has been put on the stack for its moves to be looked at.
      const open = (state, toMove, movesRemaining, alpha, beta, lastPlayer) => {
        if (movesRemaining < 1) {
          // Whether the game went on past here: if no line did, looking deeper changes nothing.
          if (!cut && !this.isGameOver({ minnie, state })) cut = true;
          return score(state, movesRemaining, lastPlayer);
        }
        if (this.isGameOver({ minnie, state })) return score(state, movesRemaining, lastPlayer);
        const moves = this.getMoves({ minnie, state, player: toMove });
        if (moves.length === 0) return score(state, movesRemaining, lastPlayer);

        let key, memoKey;
        if (memo) key = this.getStateKey({ minnie, state, player: toMove });
        // A position the game has already been in: a draw. (Checked here, where the search goes on
        // from a position, and for each move at the top, but not at the last position a line looks
        // at, which would cost much more; the next, deeper pass sees those.)
        if (seen && seen.has(memo ? key + "|" + toMove : this.#stepKey(state, toMove))) return 0;
        if (memo) {
          memoKey = key + "|" + movesRemaining;
          const known = memo.get(memoKey);
          if (known) {
            if (known.cut) cut = true;
            if (known.bound === 0) return known.value;
            if (known.bound > 0) alpha = Math.max(alpha, known.value);
            else beta = Math.min(beta, known.value);
            if (alpha >= beta) return known.value;
          }
        }

        let first = bestFirst ? (bestFirst.get(key) ?? 0) : 0;
        if (first >= moves.length) first = 0;
        const frame = stack[top] || (stack[top] = new Frame());
        top++;
        frame.state = state;
        frame.toMove = toMove;
        frame.movesRemaining = movesRemaining;
        frame.alpha = frame.alpha0 = alpha;
        frame.beta = frame.beta0 = beta;
        frame.moves = moves;
        frame.i = 0;
        frame.index = first;
        frame.first = first;
        frame.maximizing = toMove === player;
        frame.best = frame.maximizing ? -Infinity : Infinity;
        frame.bestIndex = first;
        frame.key = key;
        frame.memoKey = memoKey;
        frame.cutAbove = cut;
        cut = false;
        return OPEN;
      };

      // Every move of the position on top of the stack has been looked at (or the rest were pruned):
      // take it off, remember what was found, and give back its value.
      const close = () => {
        const frame = stack[--top];
        if (memo) {
          // bound 0: exact; 1: at least this much (cut off high); -1: at most this much (cut off low).
          // cut: some line below here stopped at the depth rather than at the end of the game.
          const best = frame.best;
          memo.set(frame.memoKey, { value: best, bound: best <= frame.alpha0 ? -1 : best >= frame.beta0 ? 1 : 0, cut });
          if (bestFirst) bestFirst.set(frame.key, frame.bestIndex);
        }
        cut = cut || frame.cutAbove;
        const best = frame.best;
        frame.state = frame.moves = null; // let go of positions this pass is done with
        return best;
      };

      // One pass, `depth` moves ahead: a generator that yields when the slice is up and returns
      // { scores, repeats, cut }. It throws OUT_OF_TIME once the deadline has passed.
      return function* pass(moves, depth, deadline, slice) {
        top = 0;
        cut = false;
        let ticks = 0;
        const repeats = [];
        const scores = [];
        for (const move of moves) {
          if (now() >= slice.end) yield; // (no deadline here: a pass that gets this far always finishes the move)
          const next = minnie.getNextState({ minnie, state: rootState, player, move });
          const repeat = seen && seen.has(minnie.#stepKey(next.state, next.player)) ? 1 : 0;
          repeats.push(repeat);
          let value = repeat ? 0 : open(next.state, next.player, depth - 1, -Infinity, Infinity, player);
          // Work through the stack until this move's value is known.
          while (value === OPEN || top > 0) {
            if ((++ticks & 7) === 0) {
              const time = now();
              if (time > deadline) throw OUT_OF_TIME;
              if (time >= slice.end) yield;
            }
            const frame = stack[top - 1];
            if (value !== OPEN) {
              // A move's value came back to the position on top.
              if (frame.maximizing ? value > frame.best : value < frame.best) {
                frame.best = value;
                frame.bestIndex = frame.index;
              }
              if (frame.maximizing) frame.alpha = Math.max(frame.alpha, frame.best);
              else frame.beta = Math.min(frame.beta, frame.best);
              if (frame.alpha >= frame.beta || ++frame.i >= frame.moves.length) {
                value = close();
                continue;
              }
            }
            // The next move here. The move that was best here before goes first; the rest follow in order.
            const i = frame.i;
            const index = (frame.index = i === 0 ? frame.first : i <= frame.first ? i - 1 : i);
            const after = minnie.getNextState({
              minnie,
              state: frame.state,
              player: frame.toMove,
              move: frame.moves[index],
            });
            value = open(after.state, after.player, frame.movesRemaining - 1, frame.alpha, frame.beta, frame.toMove);
          }
          scores.push(value);
        }
        return { scores, repeats, cut };
      };
    }

    /** Counts the searches under way for a player, and tells listeners when isThinking's answer changes. */
    #thinking(player, change) {
      const before = this.#searches[player] > 0;
      this.#searches[player] += change;
      if (this.#searches[player] > 0 !== before) this.#emit("thinking");
    }

    /* ---------- the game history ---------- */

    /** A name for a position with `player` to move: getStateKey's, or the whole state as JSON. */
    #stepKey(state, player) {
      // A MinnieMax used only to score positions may have no initialState: that step is no position.
      if (state === undefined || state === null) return "\u0000none|" + player;
      const key = this.getStateKey ? this.getStateKey({ minnie: this, state, player }) : JSON.stringify(state);
      return key + "|" + player;
    }

    /**
     * The steps that count for repeats: the game as played since the last step that wasn't a move
     * (a new game, an edited board, a turn handed over), the current step included. So setting up
     * the same board again, or switching back and forth between variants, never makes a draw.
     */
    #played() {
      let from = this.history.length - 1;
      while (from > 0 && this.#byMove(from)) from--;
      return this.history.slice(from);
    }

    /** Did a move lead from step i - 1 to step i? Remembered for each step, so it's worked out once. */
    #byMove(i) {
      const prev = this.history[i - 1];
      const step = this.history[i];
      const known = this.#moveSteps.get(step);
      if (known && known.prev === prev) return known.byMove;
      let byMove = false;
      try {
        const minnie = this;
        if (!this.isGameOver({ minnie, state: prev.state })) {
          const key = this.#stepKey(step.state, step.player);
          byMove = this.getMoves({ minnie, state: prev.state, player: prev.player }).some((move) => {
            const next = this.getNextState({ minnie, state: prev.state, player: prev.player, move });
            return this.#stepKey(next.state, next.player) === key;
          });
        }
      } catch (error) {
        byMove = false; // a saved step the rules can't make sense of: start counting again from it
      }
      this.#moveSteps.set(step, { prev, byMove });
      return byMove;
    }

    /** The names of every position the game has been in as played, the current one included. */
    #seenKeys() {
      return new Set(this.#played().map((step) => this.#stepKey(step.state, step.player)));
    }

    /** How many times the game, as played, has been in this step's position, this time included. */
    #timesSeen({ state, player }) {
      const key = this.#stepKey(state, player);
      let times = 0;
      // Quick check first: most positions never come up three times in the whole history.
      for (const step of this.history) if (this.#stepKey(step.state, step.player) === key) times++;
      if (times < MinnieMax.repeatsForDraw) return times;
      times = 0;
      for (const step of this.#played()) if (this.#stepKey(step.state, step.player) === key) times++;
      return times;
    }

    /** The step Undo goes back to, or -1 for none. */
    #undoTo() {
      const ai = { 1: this.isAi(1), 2: this.isAi(2) };
      if (ai[1] && ai[2]) return -1; // it would only play the same move again
      for (let i = this.history.length - 2; i >= 0; i--) {
        if (!ai[this.history[i].player]) return i;
      }
      return -1;
    }

    #firstStep() {
      return { state: copy(this.initialState), player: 1 };
    }

    #gameChanged(before = null) {
      this.#edit = null; // the draft was of the step before this one
      this.#changes++;
      this.#save();
      this.#announce({ stepped: true, before });
      this.#autoplay();
    }

    /**
     * Something changed. `stepped` says the game is at another step (a move, Undo, New Game, a turn
     * handed over), not only a setting or the draft; `before` is the step a new one was added to.
     */
    #announce({ stepped = false, before = null } = {}) {
      this.#emit("change", { stepped, before });
      if (this.onChange) this.onChange({ minnie: this, stepped, before });
    }

    #emit(type, more) {
      for (const fn of [...this.#listeners[type]]) fn({ minnie: this, type, ...more });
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
        if (!step || typeof step !== "object" || !("state" in step) || (step.player !== 1 && step.player !== 2))
          return false;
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

    /**
     * The saved p1 and p2 choices: { 1, 2 }, each a choice or null (none, or a
     * broken one). A game last played with version 5 has "-ai" and "-effort" instead: the players
     * MinnieMax played then keep that effort, and the rest are Manual.
     */
    #loadSides() {
      const sides = { 1: null, 2: null };
      for (const player of [1, 2]) {
        const saved = this.#loadSetting("-p" + player);
        if (SIDES.includes(saved)) sides[player] = saved;
      }
      if (sides[1] || sides[2]) return sides;
      const ai = this.#loadSetting("-ai");
      if (![1, 2, 3].includes(ai)) return sides;
      const effort = this.#loadSetting("-effort");
      for (const player of [1, 2])
        sides[player] = ai === 3 || ai === player ? (EFFORTS.includes(effort) ? effort : "medium") : "manual";
      return sides;
    }

    #setSide(player, choice) {
      checkSide(choice, "p" + player);
      if (choice === this.#sides[player]) return;
      this.#sides[player] = choice;
      this.#changes++;
      // Both are saved, so a game whose choices came from version 5's settings keeps the other one too.
      for (const p of [1, 2]) this.#saveSetting("-p" + p, this.#sides[p]);
      this.#announce();
      this.#autoplay();
    }

    /** A choice (p1, p2, highlight), saved beside the game under its key plus a suffix. */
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
  }

  /* ---------- helpers ---------- */

  const OUT_OF_TIME = Symbol("out of time");

  /** What MinnieMax's search gives back for a position it has put on its stack to look at its moves. */
  const OPEN = Symbol("open");

  /**
   * A Map that forgets: once it holds MinnieMax.memoSize entries it starts a fresh one, and keeps
   * only the last one before that too. A single Map with millions of entries would take most of a tenth of
   * a second to grow (it copies everything at once), freezing the page; it would also use a lot of memory
   * on a phone. A position the search forgot it just looks at again.
   */
  class Memo {
    #now = new Map();
    #before = new Map();

    get(key) {
      const value = this.#now.get(key);
      return value !== undefined ? value : this.#before.get(key);
    }

    set(key, value) {
      if (this.#now.size >= MinnieMax.memoSize) {
        this.#before = this.#now;
        this.#now = new Map();
      }
      this.#now.set(key, value);
    }
  }

  /** A position on the search's stack, and how far through its moves the search is. */
  class Frame {
    state = null;
    toMove = 1;
    movesRemaining = 0;
    alpha = 0;
    beta = 0;
    alpha0 = 0;
    beta0 = 0;
    moves = null;
    i = 0;
    index = 0;
    first = 0;
    maximizing = true;
    best = 0;
    bestIndex = 0;
    key = undefined;
    memoKey = undefined;
    cutAbove = false;
  }

  const now = () => (typeof performance === "object" ? performance.now() : Date.now());

  const EFFORTS = ["low", "medium", "high"];
  /** What each player's row offers: Manual (a person plays them) or an effort for MinnieMax. */
  const SIDES = ["manual", ...EFFORTS];

  const AI_PLAYER_GONE =
    'MinnieMax: since version 6, aiPlayer is read only and not part of the config. Choose who plays each side with p1 and p2: "manual", "low", "medium" or "high".';

  function checkSide(choice, name) {
    if (!SIDES.includes(choice))
      throw new TypeError(
        `MinnieMax: ${name} must be "manual", "low", "medium" or "high", not ${JSON.stringify(choice)}.`,
      );
    return choice;
  }

  function checkEffort(effort) {
    if (!EFFORTS.includes(effort))
      throw new TypeError(`MinnieMax: effort must be "low", "medium" or "high", not ${JSON.stringify(effort)}.`);
    return effort;
  }

  function checkEfforts(efforts) {
    for (const [name, ms] of Object.entries(efforts)) {
      if (!EFFORTS.includes(name))
        throw new TypeError(`MinnieMax: efforts can set "low", "medium" and "high", not ${JSON.stringify(name)}.`);
      if (!(typeof ms === "number" && ms > 0))
        throw new RangeError(
          `MinnieMax: efforts.${name} must be a number of milliseconds, more than 0, not ${JSON.stringify(ms)}.`,
        );
    }
    return efforts;
  }

  function checkMaxMovesAhead(n) {
    if (!(n === Infinity || (Number.isInteger(n) && n >= 1)))
      throw new RangeError(
        `MinnieMax: maxMovesAhead must be a whole number, 1 or more (or Infinity), not ${JSON.stringify(n)}.`,
      );
    return n;
  }

  function checkHighlight(on) {
    if (typeof on !== "boolean")
      throw new TypeError(`MinnieMax: highlight must be true or false, not ${JSON.stringify(on)}.`);
    return on;
  }

  function checkForceHighlight(force) {
    if (typeof force !== "boolean" && !(typeof force === "string" && force.trim()))
      throw new TypeError(
        `MinnieMax: forceHighlight must be true, false or a sentence saying why, not ${JSON.stringify(force)}.`,
      );
    return force;
  }

  function checkMinMoveTime(ms) {
    if (!(typeof ms === "number" && Number.isFinite(ms) && ms >= 0))
      throw new RangeError(
        `MinnieMax: minMoveTime must be a number of milliseconds, 0 or more, not ${JSON.stringify(ms)}.`,
      );
    return ms;
  }

  function checkPlayer(player) {
    if (player !== 1 && player !== 2)
      throw new TypeError(`MinnieMax: player must be 1 or 2, not ${JSON.stringify(player)}.`);
    return player;
  }

  /** A copy of a state, so a game that changes its states in place can't change initialState. */
  function copy(state) {
    if (state === undefined) return state;
    return typeof structuredClone === "function" ? structuredClone(state) : JSON.parse(JSON.stringify(state));
  }

  function isQuotaError(error) {
    return (
      !!error &&
      (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.code === 22)
    );
  }

  /**
   * A moment for the page (or Node) to do other work: taps, drawing, timers. In a browser, a message
   * to itself: it waits its turn behind the page's own work. Not setTimeout, which browsers stretch to
   * at least 4 ms when it's called over and over, and not scheduler.yield, which carries on ahead of
   * the page's timers and in Chrome can keep them waiting for a whole search. setImmediate in Node.
   */
  const pause = (() => {
    if (typeof setImmediate === "function") return () => new Promise((done) => setImmediate(done));
    if (typeof MessageChannel === "function") {
      const channel = new MessageChannel();
      const waiting = [];
      channel.port1.onmessage = () => waiting.shift()();
      return () =>
        new Promise((done) => {
          waiting.push(done);
          channel.port2.postMessage(null);
        });
    }
    return () => new Promise((done) => setTimeout(done, 0));
  })();

  /** Runs fn once the page has had a chance to paint (so a thinking orb shows before a long search). */
  function afterPaint(fn) {
    const visible = typeof document === "object" && !document.hidden;
    if (visible && typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(fn, 0));
    else setTimeout(fn, 0);
  }

  const NO_CONTROLS =
    'MinnieMax: config.el draws the control bar, which is in its own file since version 7. Load minnie-max-controls.js after minnie-max.js (or import "minnie-max/controls"), or leave el out to use the engine alone.';

  MinnieMax.plugin = {
    name: "minniemax",
    version: MinnieMax.version,
    install(Playset) {
      Playset.MinnieMax = MinnieMax;
    },
  };

  if (typeof module === "object" && module.exports) module.exports = MinnieMax;
  root.MinnieMax = MinnieMax;
  // With Playset on the page, in any load order, MinnieMax is its "minniemax" plugin.
  (root.PlaysetPlugins = root.PlaysetPlugins || []).push(MinnieMax.plugin);
})(typeof globalThis !== "undefined" ? globalThis : this);
