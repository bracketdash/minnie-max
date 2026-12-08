// Checks for the MinnieMax engine. Run with: node logic/tests/minnie-max.test.js
// (The same file is test.js in the standalone minnie-max repository.)
"use strict";
const fs = require("fs");
const path = require("path");

const here = [path.join(__dirname, "minnie-max.js"), path.join(__dirname, "..", "minnie-max.js")].find((p) => fs.existsSync(p));
const MinnieMax = require(here);

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else { failed++; console.log("FAIL " + name + (detail !== undefined ? ": " + JSON.stringify(detail) : "")); }
}
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/* The engine without a page: getScoredMoves on a plain object with the game's functions.
   No control bar, no requestAnimationFrame: this is how it runs in Node. */
function engine(game, movesAhead, extra = {}) {
  return Object.assign({ movesAhead }, game, extra);
}
const scored = (game, state, player, movesAhead, extra) =>
  MinnieMax.prototype.getScoredMoves.call(engine(game, movesAhead, extra), state, player);
const minimax = (game, state, player, movesAhead, extra = {}) =>
  scored(game, state, player, movesAhead, Object.assign({ mode: "minimax", _minimaxScores: MinnieMax.prototype._minimaxScores }, extra));

/* A game written as a tree: each node lists its moves, leaves hold player 1's score. */
function treeGame(tree) {
  return {
    getMoves: ({ state }) => Object.keys(tree[state] || {}),
    getNextState: ({ state, player, move }) => ({ state: tree[state][move], player: player === 1 ? 2 : 1 }),
    getStateScore: ({ state, player }) => (typeof state === "number" ? (player === 1 ? state : 0) : 0),
    isGameOver: ({ state }) => typeof state === "number",
  };
}

/* Nim: take 1, 2 or 3 from a pile; whoever takes the last one wins. A pile that's a
   multiple of 4 loses for the player to move. */
const nim = {
  getMoves: ({ state }) => [1, 2, 3].filter((n) => n <= state),
  getNextState: ({ state, player, move }) => ({ state: state - move, player: player === 1 ? 2 : 1 }),
  // The player who just took the last one wins; sooner is better.
  getStateScore: ({ state, player, movesRemaining, currPlayer }) => (state === 0 && currPlayer === player ? 100 + movesRemaining : 0),
  isGameOver: ({ state }) => state === 0,
};

(async () => {
  check("has a version", /^3\.\d+\.\d+$/.test(MinnieMax.version), MinnieMax.version);

  /* ---------- a trap: nine good replies and one disaster ---------- */
  const trap = {
    root: { risky: "r", safe: "s" },
    r: { a: 10, b: 10, c: 10, d: 10, e: 10, f: 10, g: 10, h: 10, i: 10, j: -50 },
    s: { a: 0, b: 0 },
  };
  const avg = await scored(treeGame(trap), "root", 1, 2);
  eq("average: falls for the trap (that's what averaging does)", avg[0].move, "risky");
  const mm = await minimax(treeGame(trap), "root", 1, 2);
  eq("minimax: avoids the trap", mm[0].move, "safe");
  eq("minimax: the trap is worth its worst reply", mm.find((m) => m.move === "risky").score, -50);
  eq("minimax: scores every move", mm.length, 2);
  eq("without mode, it averages as before", (await scored(treeGame(trap), "root", 1, 2, { mode: "average" }))[0].move, "risky");

  /* ---------- deeper trees: player 1 picks the max, player 2 the min ---------- */
  const deep = {
    root: { L: "l", R: "r" },
    l: { a: "la", b: "lb" }, r: { a: "ra", b: "rb" },
    la: { x: 3, y: 5 }, lb: { x: 6, y: 9 },
    ra: { x: 1, y: 2 }, rb: { x: 0, y: -1 },
  };
  // L: O picks min(max(3,5), max(6,9)) = 5. R: O picks min(max(1,2), max(0,-1)) = 0.
  eq("minimax three moves deep", (await minimax(treeGame(deep), "root", 1, 3)).map((m) => [m.move, m.score]), [["L", 5], ["R", 0]]);
  eq("and for player 2 (lower for X is better for O)", (await minimax(treeGame(deep), "l", 2, 2)).map((m) => [m.move, m.score]), [["a", -5], ["b", -9]]);

  /* ---------- Nim, solved ---------- */
  for (const withKey of [false, true]) {
    const extra = withKey ? { getStateKey: ({ state, player }) => state + ":" + player } : {};
    const label = withKey ? " (with getStateKey)" : "";
    let wrong = [];
    for (let pile = 1; pile <= 13; pile++) {
      const moves = await minimax(nim, pile, 1, pile, extra);
      if (pile % 4) {
        if ((pile - moves[0].move) % 4 !== 0 || moves[0].score <= 0) wrong.push(pile);
      } else if (!moves.every((m) => m.score < 0)) wrong.push(pile);
    }
    eq("Nim: takes the right amount from every pile up to 13, or knows it's lost" + label, wrong, []);
  }
  const quick = await minimax(nim, 3, 1, 5);
  eq("takes the whole pile when it can", quick[0].move, 3);
  eq("ties keep the order the moves came in", (await minimax(nim, 8, 1, 1)).map((m) => m.move), [1, 2, 3]);

  /* ---------- the table doesn't change any score ---------- */
  let same = true;
  for (let pile = 1; pile <= 16; pile++) {
    for (const depth of [1, 2, 3, 5, 8]) {
      const a = await minimax(nim, pile, 1, depth);
      const b = await minimax(nim, pile, 1, depth, { getStateKey: ({ state, player }) => state + ":" + player });
      if (JSON.stringify(a) !== JSON.stringify(b)) same = false;
    }
  }
  check("getStateKey gives the same scores, only faster", same);

  /* ---------- extra turns: who moves next comes from getNextState ---------- */
  // Taking 2 earns another turn; the same player moves again.
  const bonus = Object.assign({}, nim, {
    getNextState: ({ state, player, move }) => ({ state: state - move, player: move === 2 ? player : player === 1 ? 2 : 1 }),
  });
  // Pile 4: take 2 (go again), then take 2 to win. Plain Nim says 4 is lost.
  const extraTurn = await minimax(bonus, 4, 1, 4);
  check("extra turns: plays them for itself", extraTurn[0].move === 2 && extraTurn[0].score > 0, extraTurn);

  /* ---------- edges ---------- */
  eq("no moves, nothing to score", await minimax(nim, 0, 1, 3), []);
  eq("one move ahead just scores each move", (await minimax(nim, 2, 1, 1)).map((m) => m.move), [2, 1]);

  console.log(passed + " passed, " + failed + " failed");
  process.exitCode = failed ? 1 : 0;
})();
