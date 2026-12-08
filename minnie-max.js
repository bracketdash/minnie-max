/* MinnieMax 3: a look-ahead engine and control bar for two-player games.
   https://github.com/bracketdash/minnie-max

   Load it before your game's script:  <script src="minnie-max.js"></script>
   In Node, require() it. The control bar needs a page, but the engine doesn't:
     MinnieMax.prototype.getScoredMoves.call({ movesAhead, getMoves, ... }, state, player)

   new MinnieMax({
     el,                  // the element that gets the control bar (depth, new game, undo)
     initialState,        // the starting position; player 1 moves first
     initialMovesAhead,   // how many moves to look ahead
     localStorageKey,     // where the game history is saved
     getMoves({ minnie, state, player }),                  // the legal moves
     getNextState({ minnie, state, player, move }),        // { state, player }: the position and who moves next
     getStateScore({ minnie, state, player, movesRemaining, currPlayer }),
     isGameOver({ minnie, state }),
     onChange({ minnie }), onReady({ minnie }),            // optional
     mode,                // optional: "average" (the default) or "minimax"
     getStateKey({ minnie, state, player }),               // optional, minimax only: a string naming the position
   });

   getScoredMoves(state, player) resolves to every move with its score, best first;
   pushState(state, player) records a move.

   Two ways to score a move:
   - "average" (the default, and how MinnieMax 1 and 2 worked): plays every
     line of play out to the depth and averages the leaf scores. Forgiving of
     rough scorers, but it can rank a move that leaves the opponent one reply
     to win above a safe one.
   - "minimax" (new in 3): assumes both players pick their best move at every
     step, so a move's score is what it's really worth against best play.
     Alpha-beta pruning skips lines that can't change the answer, and with
     getStateKey a position reached by different move orders is scored once.
     A leaf scores getStateScore for the player asking minus getStateScore for
     the other player, exactly as in "average", so one scorer serves both.
     Every move at the top is searched in full, so every score is exact for
     the depth, not just the best one. */
class MinnieMax {
  static version = "3.0.1";

  constructor(config) {
    const keysToAssign = [
      "el",
      "getMoves",
      "getNextState",
      "getStateScore",
      "initialState",
      "isGameOver",
      "localStorageKey",
      "getStateKey",
      "mode",
      "onChange",
      "onReady",
    ];
    keysToAssign.forEach((key) => {
      if (config[key]) {
        this[key] = config[key];
      }
    });
    this.movesAhead = config.initialMovesAhead;
    this.history = [{ state: config.initialState, player: 1 }];
    this._loadStoredHistory();
    this._addMarkup();
    this._addStyles();
    this._addEventListeners();
    if (this.onReady) {
      this.onReady({ minnie: this });
    }
  }

  getScoredMoves(state, player) {
    const orb = this.el && this.el.shadowRoot && this.el.shadowRoot.querySelector(".thinking-orb");
    const thinkingOrb = orb ? orb.classList : { add() {}, remove() {} };
    thinkingOrb.add("active");
    // Let the page paint the orb before the search holds up the thread.
    const nextFrame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => fn();
    if (this.mode === "minimax") {
      return new Promise((resolve) => {
        nextFrame(() => {
          setTimeout(() => {
            // Through the prototype, so a plain object holding the config works too.
            const scoredMoves = MinnieMax.prototype._minimaxScores.call(this, state, player);
            thinkingOrb.remove("active");
            resolve(scoredMoves);
          }, 5);
        });
      });
    }
    return new Promise((resolve) => {
      nextFrame(() => {
        setTimeout(() => {
          const scoredMoves = [];
          this.getMoves({ minnie: this, state, player }).forEach((move) => {
            const leafScores = [];
            const stack = [
              {
                state,
                movesRemaining: this.movesAhead,
                player,
                first: true,
              },
            ];
            while (stack.length > 0) {
              const {
                state: currState,
                movesRemaining,
                player: currPlayer,
                first,
              } = stack.pop();
              if (movesRemaining < 1) {
                continue;
              }
              const nextMoves = first
                ? [move]
                : this.getMoves({
                    minnie: this,
                    state: currState,
                    player: currPlayer,
                  });
              for (const nextMove of nextMoves) {
                const { state: nextState, player: nextPlayer } =
                  this.getNextState({
                    minnie: this,
                    state: currState,
                    player: currPlayer,
                    move: nextMove,
                  });
                const isTerminal =
                  movesRemaining === 1 ||
                  this.isGameOver({ minnie: this, state: nextState });
                if (isTerminal) {
                  const myScore = this.getStateScore({
                    minnie: this,
                    state: nextState,
                    player,
                    movesRemaining: movesRemaining - 1,
                    currPlayer,
                  });
                  const oppScore = this.getStateScore({
                    minnie: this,
                    state: nextState,
                    player: player === 1 ? 2 : 1,
                    movesRemaining: movesRemaining - 1,
                    currPlayer,
                  });
                  leafScores.push(myScore - oppScore);
                } else {
                  stack.push({
                    state: nextState,
                    movesRemaining: movesRemaining - 1,
                    player: nextPlayer,
                    first: false,
                  });
                }
              }
            }
            const score =
              leafScores.length > 0
                ? leafScores.reduce((sum, s) => sum + s, 0) / leafScores.length
                : 0;
            scoredMoves.push({ move, score });
          });
          thinkingOrb.remove("active");
          resolve(scoredMoves.sort((a, b) => (a.score <= b.score ? 1 : -1)));
        }, 5);
      });
    });
  }

  getState() {
    return this.history[this.history.length - 1];
  }

  /* Minimax with alpha-beta pruning. A position's value is always from the
     asking player's side: they take the highest, their opponent the lowest.
     Who moves next comes from getNextState, so games with extra turns work. */
  _minimaxScores(state, player) {
    const opponent = player === 1 ? 2 : 1;
    const memo = this.getStateKey ? new Map() : null;
    const leaf = (leafState, movesRemaining, currPlayer) =>
      this.getStateScore({ minnie: this, state: leafState, player, movesRemaining, currPlayer }) -
      this.getStateScore({ minnie: this, state: leafState, player: opponent, movesRemaining, currPlayer });
    const isOver = (s) => (this.isGameOver ? this.isGameOver({ minnie: this, state: s }) : false);

    const value = (s, toMove, movesRemaining, alpha, beta, mover) => {
      if (movesRemaining < 1 || isOver(s)) {
        return leaf(s, movesRemaining, mover);
      }
      const moves = this.getMoves({ minnie: this, state: s, player: toMove });
      if (moves.length === 0) {
        return leaf(s, movesRemaining, mover);
      }
      let key;
      if (memo) {
        key = this.getStateKey({ minnie: this, state: s, player: toMove }) + "|" + movesRemaining;
        const seen = memo.get(key);
        if (seen) {
          if (seen.bound === 0) return seen.value;
          if (seen.bound > 0) alpha = Math.max(alpha, seen.value);
          else beta = Math.min(beta, seen.value);
          if (alpha >= beta) return seen.value;
        }
      }
      const alpha0 = alpha;
      const beta0 = beta;
      const maximizing = toMove === player;
      let best = maximizing ? -Infinity : Infinity;
      for (const move of moves) {
        const next = this.getNextState({ minnie: this, state: s, player: toMove, move });
        const v = value(next.state, next.player, movesRemaining - 1, alpha, beta, toMove);
        if (maximizing) {
          if (v > best) best = v;
          if (best > alpha) alpha = best;
        } else {
          if (v < best) best = v;
          if (best < beta) beta = best;
        }
        if (alpha >= beta) break;
      }
      if (memo) {
        // 0: exact; 1: at least this much (cut off high); -1: at most this much (cut off low).
        const bound = best <= alpha0 ? -1 : best >= beta0 ? 1 : 0;
        memo.set(key, { value: best, bound });
      }
      return best;
    };

    const scoredMoves = this.getMoves({ minnie: this, state, player }).map((move, order) => {
      const next = this.getNextState({ minnie: this, state, player, move });
      const score = value(next.state, next.player, this.movesAhead - 1, -Infinity, Infinity, player);
      return { move, score, order };
    });
    // Best first; equal scores keep the order getMoves gave them.
    scoredMoves.sort((a, b) => b.score - a.score || a.order - b.order);
    return scoredMoves.map(({ move, score }) => ({ move, score }));
  }

  pushState(state, player) {
    this.history.push({ state, player });
    if (typeof localStorage === "undefined") {
      return;
    }
    const key = this.localStorageKey;
    const quotaExceededError = "QuotaExceededError";
    try {
      localStorage.setItem(key, JSON.stringify(this.history));
    } catch (e) {
      if (e.name === quotaExceededError) {
        while (this.history.length > 0) {
          this.history.shift();
          try {
            localStorage.setItem(key, JSON.stringify(this.history));
            break;
          } catch (e2) {
            if (e2.name !== quotaExceededError) {
              throw e2;
            }
          }
        }
      } else {
        throw e;
      }
    }
  }

  _addEventListeners() {
    const root = this.el.shadowRoot;
    const listeners = {
      down: "decreaseMovesAhead",
      reset: "newGame",
      undo: "popState",
      up: "increaseMovesAhead",
    };
    Object.entries(listeners).forEach(([key, fn]) => {
      root.querySelector(`.${key}`).addEventListener("click", () => {
        this[`_${fn}`]();
      });
    });
  }

  _addMarkup() {
    this.el.attachShadow({ mode: "open" });
    this.el.shadowRoot.innerHTML = `
      <div class="think-x-moves-ahead">
        <div>Think</div>
        <div class="number">
          <div class="up">&#9650;</div>
          <div class="value">${this.movesAhead}</div>
          <div class="down">&#9660;</div>
        </div>
        <div>moves ahead:</div>
        <div class="thinking-orb"></div>
      </div>
      <div class="buttons">
        <div class="reset">New Game</div>
        <div class="undo">Undo Move</div>
      </div>
    `;
  }

  _addStyles() {
    this.el.shadowRoot.innerHTML += `
      <style>
        :host {
          display: block;
        }

        .think-x-moves-ahead {
          align-items: center;
          color: var(--hl-text, #3a4552);
          display: flex;
          flex-direction: row;
          font-size: 16px;
          gap: 12px;
          justify-content: center;
          margin: 24px auto 16px;
          user-select: none;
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
          user-select: none;
          width: 52px;
        }

        .up, .down {
          align-items: center;
          color: var(--hl-muted, #66717d);
          cursor: pointer;
          display: flex;
          font-size: 10px;
          height: 24px;
          justify-content: center;
          transition: background-color var(--hl-ease, 140ms ease), color var(--hl-ease, 140ms ease);
        }

        .up:hover, .down:hover {
          background: var(--hl-surface-2, #f5f7f9);
          color: var(--hl-ink, #1c2530);
        }

        .up:active, .down:active {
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

        /* Glows and swirls while the AI is thinking. */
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

        /* New Game / Undo Move, as plain Hatchlings buttons. */
        .buttons {
          align-items: center;
          display: flex;
          gap: 8px;
          justify-content: center;
          margin: 0 auto 24px;
          user-select: none;
        }

        .buttons > div {
          align-items: center;
          background: var(--hl-surface, #fff);
          border: 1px solid var(--hl-line-strong, #c5ccd3);
          border-radius: var(--hl-radius, 8px);
          box-shadow: var(--hl-shadow-sm, 0 1px 2px rgb(16 24 40 / 0.06));
          color: var(--hl-text, #3a4552);
          cursor: pointer;
          display: inline-flex;
          font-size: 14px;
          font-weight: 500;
          height: 34px;
          padding: 0 14px;
          transition: background-color var(--hl-ease, 140ms ease);
        }

        .buttons > div:hover {
          background: var(--hl-surface-2, #f5f7f9);
        }

        .buttons > div:active {
          background: var(--hl-surface-3, #eceff3);
          box-shadow: none;
        }
      </style>
    `;
  }

  _decreaseMovesAhead() {
    if (this.movesAhead > 1) {
      this.movesAhead--;
      this.el.shadowRoot.querySelector(".value").innerHTML = this.movesAhead;
      this._onChange();
    }
  }

  _increaseMovesAhead() {
    this.movesAhead++;
    this.el.shadowRoot.querySelector(".value").innerHTML = this.movesAhead;
    this._onChange();
  }

  _loadStoredHistory() {
    const storedHistory =
      typeof localStorage !== "undefined" && localStorage.getItem(this.localStorageKey);
    if (storedHistory) {
      let storedHistoryParsed;
      try {
        storedHistoryParsed = JSON.parse(storedHistory);
      } catch (e) {}
      if (storedHistoryParsed) {
        this.history = storedHistoryParsed;
      }
    }
  }

  _newGame() {
    this.history = [{ state: this.initialState, player: 1 }];
    this._updateLocalStorage();
  }

  _onChange() {
    if (this.onChange) {
      this.onChange({ minnie: this });
    }
  }

  _popState() {
    if (this.history.length < 2) {
      return;
    }
    this.history.pop();
    this._updateLocalStorage();
  }

  _updateLocalStorage() {
    this._onChange();
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(this.localStorageKey, JSON.stringify(this.history));
    }
  }
}

if (typeof module === "object" && module.exports) {
  module.exports = MinnieMax;
}
