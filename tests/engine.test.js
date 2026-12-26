// Checks for the MinnieMax engine. Run with: node tests/engine.test.js
"use strict";
const path = require("path");

const MinnieMax = require(path.join(__dirname, "..", "minnie-max.js"));
const VERSION = require(path.join(__dirname, "..", "package.json")).version;

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else {
    failed++;
    console.log("FAIL " + name + (detail !== undefined ? ": " + JSON.stringify(detail) : ""));
  }
}
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
async function rejects(name, promiseOrFn, pattern) {
  try {
    await (typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn);
    check(name, false, "no error");
  } catch (error) {
    check(name, pattern.test(error.message), error.message);
  }
}
const other = (player) => (player === 1 ? 2 : 1);

/** The engine on its own: no control bar, nothing saved. */
const engine = (game, config = {}) => new MinnieMax(Object.assign({}, game, config));
/** Exactly this many moves ahead: no time limit, so the answer never depends on how fast the machine is. */
const exactly = (movesAhead) => ({ maxMovesAhead: movesAhead, efforts: { medium: Infinity } });
const scored = (game, state, player, movesAhead, config = {}) =>
  engine(game, Object.assign(exactly(movesAhead), config)).getScoredMoves(state, player);
const pairs = (moves) => moves.map((m) => [m.move, m.score]);

/* A game written as a tree: each node lists its moves, leaves hold player 1's score. */
function treeGame(tree) {
  return {
    getMoves: ({ state }) => Object.keys(tree[state] || {}),
    getNextState: ({ state, player, move }) => ({ state: tree[state][move], player: other(player) }),
    getStateScore: ({ state, player }) => (typeof state === "number" && player === 1 ? state : 0),
    isGameOver: ({ state }) => typeof state === "number",
  };
}

/* Nim: take 1, 2 or 3 from a pile; whoever takes the last one wins. A pile that's a
   multiple of 4 loses for the player to move. */
const nim = {
  getMoves: ({ state }) => [1, 2, 3].filter((n) => n <= state),
  getNextState: ({ state, player, move }) => ({ state: state - move, player: other(player) }),
  // The player who took the last one wins; sooner is better.
  getStateScore: ({ state, player, movesRemaining, lastPlayer }) =>
    state === 0 && lastPlayer === player ? 100 + movesRemaining : 0,
  isGameOver: ({ state }) => state === 0,
};
const nimKey = { getStateKey: ({ state, player }) => state + ":" + player };

/* A random game: positions are strings of moves, with 0 to 4 moves each, some extra
   turns, some early ends, and scores that depend on everything the engine passes. */
function randomGame(seed) {
  const hash = (text) => {
    let h = seed;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 2654435761) >>> 0;
    return h;
  };
  return {
    getMoves: ({ state }) => ["a", "b", "c", "d"].slice(0, hash(state + "m") % 5),
    getNextState: ({ state, player, move }) => {
      const next = state + move;
      return { state: next, player: hash(next + "t") % 6 === 0 ? player : other(player) };
    },
    getStateScore: ({ state, player, movesRemaining, lastPlayer }) =>
      (hash(state + player + lastPlayer) % 21) - 10 + (hash(state + "e") % 9 === 0 ? 50 + movesRemaining : 0),
    isGameOver: ({ state }) => state.length > 1 && hash(state + "e") % 9 === 0,
    getStateKey: ({ state, player }) => state + player,
  };
}

/* A plain minimax with no pruning and no memo, to check the engine against. */
function bruteLeaf(game, state, asker, movesRemaining, lastPlayer) {
  const facts = { state, movesRemaining, lastPlayer };
  return game.getStateScore({ ...facts, player: asker }) - game.getStateScore({ ...facts, player: other(asker) });
}
function bruteMinimax(game, state, toMove, asker, movesRemaining, lastPlayer) {
  const moves = movesRemaining < 1 || game.isGameOver({ state }) ? [] : game.getMoves({ state, player: toMove });
  if (moves.length === 0) return bruteLeaf(game, state, asker, movesRemaining, lastPlayer);
  const values = moves.map((move) => {
    const next = game.getNextState({ state, player: toMove, move });
    return bruteMinimax(game, next.state, next.player, asker, movesRemaining - 1, toMove);
  });
  return toMove === asker ? Math.max(...values) : Math.min(...values);
}
function bruteScores(game, state, player, depth) {
  return game.getMoves({ state, player }).map((move) => {
    const next = game.getNextState({ state, player, move });
    return bruteMinimax(game, next.state, next.player, player, depth - 1, player);
  });
}

/* A stand-in for the browser's localStorage. */
function fakeStorage() {
  const items = new Map();
  return {
    items,
    limit: Infinity,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem(key, value) {
      if (value.length > this.limit) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
      items.set(key, String(value));
    },
  };
}

(async () => {
  eq("has the package's version", MinnieMax.version, VERSION);

  /* ---------- a trap: nine good replies and one disaster ---------- */
  const trap = {
    root: { risky: "r", safe: "s" },
    r: { a: 10, b: 10, c: 10, d: 10, e: 10, f: 10, g: 10, h: 10, i: 10, j: -50 },
    s: { a: 0, b: 0 },
  };
  const mm = await scored(treeGame(trap), "root", 1, 2);
  eq("avoids the trap", mm[0].move, "safe");
  eq("the trap is worth its worst reply", mm.find((m) => m.move === "risky").score, -50);
  eq("every move is scored, with how far it looked", mm, [
    { move: "safe", score: 0, depth: 2 },
    { move: "risky", score: -50, depth: 2 },
  ]);

  /* ---------- deeper trees: player 1 picks the max, player 2 the min ---------- */
  const deep = {
    root: { L: "l", R: "r" },
    l: { a: "la", b: "lb" },
    r: { a: "ra", b: "rb" },
    la: { x: 3, y: 5 },
    lb: { x: 6, y: 9 },
    ra: { x: 1, y: 2 },
    rb: { x: 0, y: -1 },
  };
  // L: O picks min(max(3,5), max(6,9)) = 5. R: O picks min(max(1,2), max(0,-1)) = 0.
  eq("minimax three moves deep", pairs(await scored(treeGame(deep), "root", 1, 3)), [
    ["L", 5],
    ["R", 0],
  ]);
  eq("and for player 2 (lower for X is better for O)", pairs(await scored(treeGame(deep), "l", 2, 2)), [
    ["a", -5],
    ["b", -9],
  ]);

  /* ---------- against a plain search, on 60 random games ---------- */
  const wrong = { minimax: [], memo: [] };
  for (let seed = 1; seed <= 60; seed++) {
    const game = randomGame(seed);
    const { getStateKey, ...noKey } = game;
    for (const depth of [1, 2, 3, 4, 5]) {
      const want = bruteScores(game, "", 1, depth);
      const byMove = (moves) =>
        game.getMoves({ state: "", player: 1 }).map((m) => moves.find((x) => x.move === m).score);
      const label = seed + "@" + depth;
      if (JSON.stringify(byMove(await scored(noKey, "", 1, depth))) !== JSON.stringify(want)) wrong.minimax.push(label);
      if (JSON.stringify(byMove(await scored(game, "", 1, depth))) !== JSON.stringify(want)) wrong.memo.push(label);
    }
  }
  eq("matches a plain minimax (extra turns, early ends, dead ends)", wrong.minimax, []);
  eq("and with getStateKey, which also tries the shallower pass's best move first", wrong.memo, []);

  /* ---------- Nim, solved ---------- */
  for (const config of [{}, nimKey]) {
    const label = config.getStateKey ? " (with getStateKey)" : "";
    const bad = [];
    for (let pile = 1; pile <= 13; pile++) {
      const moves = await scored(nim, pile, 1, pile, config);
      if (pile % 4) {
        if ((pile - moves[0].move) % 4 !== 0 || moves[0].score <= 0) bad.push(pile);
      } else if (!moves.every((m) => m.score < 0)) bad.push(pile);
    }
    eq("Nim: takes the right amount from every pile up to 13, or knows it's lost" + label, bad, []);
  }
  eq("takes the whole pile when it can", (await scored(nim, 3, 1, 5))[0].move, 3);
  eq(
    "ties keep the order getMoves gave",
    (await scored(nim, 8, 1, 1)).map((m) => m.move),
    [1, 2, 3],
  );
  eq(
    "one move ahead just scores each move",
    (await scored(nim, 2, 1, 1)).map((m) => m.move),
    [2, 1],
  );

  /* ---------- extra turns: who moves next comes from getNextState ---------- */
  const bonus = Object.assign({}, nim, {
    // Taking 2 earns another turn.
    getNextState: ({ state, player, move }) => ({ state: state - move, player: move === 2 ? player : other(player) }),
  });
  // Pile 4: take 2 (go again), then take 2 to win. Plain Nim says 4 is lost.
  const extraTurn = await scored(bonus, 4, 1, 4);
  check("extra turns: plays them for itself", extraTurn[0].move === 2 && extraTurn[0].score > 0, extraTurn);

  /* ---------- effort: a time limit ---------- */
  const slow = Object.assign({}, nim, {
    getMoves: ({ state }) => {
      const until = Date.now() + 2;
      while (Date.now() < until); // 2 ms a position
      return [1, 2, 3].filter((n) => n <= state);
    },
  });
  const started = Date.now();
  const hurried = await scored(slow, 30, 1, 12, { efforts: { medium: 150 } });
  const took = Date.now() - started;
  check("the effort's time stops the search in time", took < 600, took);
  check(
    "and keeps the deepest answer it finished",
    hurried.length === 3 && hurried[0].depth >= 2 && hurried[0].depth < 12,
    hurried,
  );
  check(
    "every move has the same depth",
    hurried.every((m) => m.depth === hurried[0].depth),
    hurried,
  );
  const tiny = await scored(slow, 30, 1, 6, { efforts: { medium: 1 } });
  check("it always looks at least one move ahead", tiny.length === 3 && tiny[0].depth === 1, tiny);
  eq("it stops once every line has ended, with time to spare", (await scored(nim, 3, 1, Infinity))[0].depth, 3);
  eq("and at maxMovesAhead", (await scored(nim, 30, 1, 5))[0].depth, 5);
  const low = engine(slow, { efforts: { low: 40, high: 400 }, effort: "low" });
  const lowDepth = (await low.getScoredMoves(30, 1))[0].depth;
  low.effort = "high";
  const highDepth = (await low.getScoredMoves(30, 1))[0].depth;
  check("High looks further ahead than Low", highDepth > lowDepth, [lowDepth, highDepth]);
  eq(
    "the efforts' times, and the config's on top",
    [MinnieMax.efforts, low.efforts],
    [
      { low: 450, medium: 900, high: 4600 },
      { low: 40, medium: 900, high: 400 },
    ],
  );
  // The page gets a turn between passes: a timer set during a long search runs before it's done.
  const busy = engine(slow, { initialState: 30, efforts: { medium: 200 } });
  let ticked = 0;
  const ticking = setInterval(() => ticked++, 10);
  const long = await busy.getScoredMoves();
  clearInterval(ticking);
  check("the page gets a turn while it thinks", long.length === 3 && ticked >= 3, ticked);
  const midway = busy.getScoredMoves();
  setTimeout(() => busy.pushState(29, 2), 60);
  eq("a change while it thinks makes the answer stale: null", await midway, null);

  /* ---------- the page keeps its turns while it thinks ---------- */
  // A pass stops every sliceTime ms and carries on after the page has had a turn. The answers
  // must be exactly the same as searching in one go: stop every few positions, and remember
  // only a handful, on the 60 random games.
  const sliceTime = MinnieMax.sliceTime;
  const memoSize = MinnieMax.memoSize;
  MinnieMax.sliceTime = 0;
  MinnieMax.memoSize = 4;
  const choppy = { minimax: [], memo: [] };
  for (let seed = 1; seed <= 60; seed++) {
    const game = randomGame(seed);
    const { getStateKey, ...noKey } = game;
    for (const depth of [1, 3, 5]) {
      const want = bruteScores(game, "", 1, depth);
      const byMove = (moves) =>
        game.getMoves({ state: "", player: 1 }).map((m) => moves.find((x) => x.move === m).score);
      if (JSON.stringify(byMove(await scored(noKey, "", 1, depth))) !== JSON.stringify(want))
        choppy.minimax.push(seed + "@" + depth);
      if (JSON.stringify(byMove(await scored(game, "", 1, depth))) !== JSON.stringify(want))
        choppy.memo.push(seed + "@" + depth);
    }
  }
  MinnieMax.sliceTime = sliceTime;
  MinnieMax.memoSize = memoSize;
  eq("stopping for the page every few positions gives the same answers", choppy.minimax, []);
  eq("and with getStateKey, remembering only a few positions", choppy.memo, []);
  eq("sliceTime and memoSize", [MinnieMax.sliceTime, MinnieMax.memoSize], [10, 131072]);

  // A wide game where each move takes a millisecond to play: even the first pass (1 move
  // ahead, 300 moves) takes a third of a second. The page must still get a turn every few ms.
  let played = 0;
  const wide = {
    getMoves: ({ state }) => (state < 3 ? Array.from({ length: 300 }, (_, i) => i) : []),
    getNextState: ({ state, player }) => {
      played++;
      const until = Date.now() + 1;
      while (Date.now() < until);
      return { state: state + 1, player: other(player) };
    },
    getStateScore: () => 0,
  };
  const watchGaps = () => {
    let last = Date.now();
    let longest = 0;
    const timer = setInterval(() => {
      longest = Math.max(longest, Date.now() - last);
      last = Date.now();
    }, 1);
    return () => {
      clearInterval(timer);
      return Math.max(longest, Date.now() - last);
    };
  };
  const stopWatching = watchGaps();
  const firstPass = await engine(wide, { initialState: 0, efforts: { medium: 400 } }).getScoredMoves(0, 1);
  const gap = stopWatching();
  check(
    "the first pass gets its answer, however long it takes",
    firstPass.length === 300 && firstPass[0].depth >= 1,
    firstPass.length,
  );
  check("and the page gets a turn every few ms all the while, not only between passes", gap < 50, gap);

  // A change in the middle of the first pass: the answer is null, at the next turn, and the work stops.
  const changing = engine(wide, { initialState: 0, efforts: { medium: 4000 } });
  const dropped = changing.getScoredMoves();
  const changeDue = Date.now() + 50; // the tap comes 50 ms in, and must not wait for the pass to end
  setTimeout(() => changing.pushState(1, 2), 50);
  eq("a change during the first pass makes the answer stale: null", await dropped, null);
  check("as soon as the change is made", Date.now() - changeDue < 40, Date.now() - changeDue);
  const playedThen = played;
  await new Promise((done) => setTimeout(done, 60));
  eq("and it looks at no more positions", played, playedThen);
  eq(
    "Medium unless told otherwise; timeLimit is the effort's time",
    [engine(nim).effort, engine(nim).timeLimit, low.timeLimit],
    ["medium", 900, 400],
  );

  /* ---------- the edges ---------- */
  eq("no moves, nothing to score", await scored(nim, 0, 1, 3), []);
  const overButMoves = Object.assign({}, nim, { isGameOver: () => true });
  eq("a finished game has nothing to suggest, whatever getMoves says", await scored(overButMoves, 5, 1, 3), []);
  const noEnd = Object.assign({}, nim);
  delete noEnd.isGameOver;
  eq("isGameOver is optional: the game ends when nobody can move", (await scored(noEnd, 3, 1, 5))[0].move, 3);
  eq("and minnie.isGameOver is still there to call", engine(noEnd).isGameOver({ state: 3 }), false);
  let calledWith = null;
  const spy = Object.assign({}, nim, {
    getStateScore: (args) => {
      calledWith = calledWith || args;
      return nim.getStateScore(args);
    },
  });
  await scored(spy, 2, 1, 1);
  check(
    "the scorer gets lastPlayer, and currPlayer (its version 3 name)",
    calledWith.lastPlayer === 1 && calledWith.currPlayer === 1 && calledWith.minnie instanceof MinnieMax,
    Object.keys(calledWith),
  );
  const quarto = Object.assign({}, nim, { getStateScore: ({ player, currPlayer }) => (player === currPlayer ? 1 : 0) });
  eq("a version 3 scorer that reads currPlayer still works", (await scored(quarto, 5, 1, 1))[0].score, 1);

  /* ---------- mistakes get clear messages ---------- */
  await rejects(
    "getMoves is required",
    () => new MinnieMax({ getNextState() {}, getStateScore() {} }),
    /getMoves must be a function/,
  );
  await rejects(
    "effort must be low, medium or high",
    () => engine(nim, { effort: "max" }),
    /effort must be "low", "medium" or "high"/,
  );
  await rejects(
    "and when it's set",
    () => {
      engine(nim).effort = 3;
    },
    /effort must be "low", "medium" or "high"/,
  );
  await rejects(
    "efforts can only set the three",
    () => engine(nim, { efforts: { extreme: 9000 } }),
    /efforts can set "low", "medium" and "high"/,
  );
  await rejects(
    "each a time more than 0",
    () => engine(nim, { efforts: { low: 0 } }),
    /efforts.low must be a number of milliseconds/,
  );
  await rejects(
    "maxMovesAhead must be a whole number, 1 or more",
    () => engine(nim, { maxMovesAhead: 2.5 }),
    /maxMovesAhead must be a whole number/,
  );
  await rejects("player must be 1 or 2", engine(nim).getScoredMoves(5, 0), /player must be 1 or 2/);
  await rejects(
    "pushState checks the player too",
    () => engine(nim, { initialState: 5 }).pushState(4, "2"),
    /player must be 1 or 2/,
  );
  const broken = Object.assign({}, nim, {
    getMoves: ({ state }) => {
      if (state < 5) throw new Error("bad rule");
      return [1];
    },
  });
  await rejects(
    "an error in the rules rejects the promise (rather than leaving it waiting)",
    engine(broken).getScoredMoves(6, 1),
    /bad rule/,
  );

  /* ---------- the game history ---------- */
  const seen = [];
  const game = engine(nim, {
    initialState: 10,
    ...exactly(3),
    onChange: ({ minnie }) => seen.push(minnie.getState().state),
  });
  eq("onChange fires once at the start, to draw the first board", seen, [10]);
  eq("getState is the first step", game.getState(), { state: 10, player: 1 });
  game.pushState(7, 2);
  game.pushState(5, 1);
  eq("pushState adds steps and fires onChange", [game.history.length, seen], [3, [10, 7, 5]]);
  game.replaceState(6, 2);
  eq("replaceState swaps the current step", [game.history.length, game.getState()], [3, { state: 6, player: 2 }]);
  eq("undo goes back a step", [game.undo(), game.getState()], [true, { state: 7, player: 2 }]);
  game.undo();
  eq("and does nothing at the start", [game.undo(), game.history.length], [false, 1]);
  game.pushState(9, 2);
  game.newGame();
  eq("newGame starts again", game.history, [{ state: 10, player: 1 }]);
  game.effort = "high";
  check("setting the effort fires onChange, so the page can ask again", seen.length === 9, seen);
  game.effort = "high";
  check("setting the same effort again does nothing", seen.length === 9, seen);

  const objectStart = { pile: [1, 2] };
  const mutating = engine(nim, { initialState: objectStart });
  mutating.getState().state.pile.push(3);
  mutating.newGame();
  eq("changing a state in place can't change initialState", mutating.getState().state, { pile: [1, 2] });

  /* ---------- stale requests ---------- */
  const live = engine(nim, { initialState: 9, ...exactly(3) });
  const before = live.getScoredMoves();
  live.pushState(8, 2);
  eq("a request made before the game changed is skipped: null", await before, null);
  eq("getScoredMoves() with no arguments scores the current step", (await live.getScoredMoves()).length, 3);
  const again = live.getScoredMoves();
  live.effort = "low";
  eq("changing the effort skips it too", await again, null);
  const both = await Promise.all([live.getScoredMoves(8, 2), live.getScoredMoves(5, 1)]);
  check(
    "two requests at once both get answers",
    both.every((moves) => Array.isArray(moves) && moves.length === 3),
    both,
  );

  /* ---------- saving ---------- */
  global.localStorage = fakeStorage();
  const saving = engine(nim, { initialState: 12, localStorageKey: "nim" });
  saving.pushState(9, 2);
  eq("each change is saved", JSON.parse(localStorage.getItem("nim")), [
    { state: 12, player: 1 },
    { state: 9, player: 2 },
  ]);
  eq("and loaded next time", engine(nim, { initialState: 12, localStorageKey: "nim" }).getState(), {
    state: 9,
    player: 2,
  });
  localStorage.setItem("nim", "{not json");
  eq("a save that isn't JSON: a new game", engine(nim, { initialState: 12, localStorageKey: "nim" }).history, [
    { state: 12, player: 1 },
  ]);
  localStorage.setItem("nim", JSON.stringify({ state: 3 }));
  eq(
    "a save that isn't a list: a new game",
    engine(nim, { initialState: 12, localStorageKey: "nim" }).history.length,
    1,
  );
  localStorage.setItem(
    "nim",
    JSON.stringify([{ state: 12, player: 1 }, null, { state: 8, player: 3 }, { player: 2 }, { state: 11, player: 2 }]),
  );
  eq(
    "steps without a state or a player 1 or 2 are dropped",
    engine(nim, { initialState: 12, localStorageKey: "nim" }).history,
    [
      { state: 12, player: 1 },
      { state: 11, player: 2 },
    ],
  );
  localStorage.setItem(
    "nim",
    JSON.stringify([
      { state: 12, player: 1 },
      { state: -4, player: 2 },
      { state: "x", player: 1 },
    ]),
  );
  const validated = engine(nim, {
    initialState: 12,
    localStorageKey: "nim",
    isValidState: ({ state }) => state >= 0 && state.toFixed(0) !== "", // throws on a string
  });
  eq("isValidState drops the steps it says no to (or throws on)", validated.history, [{ state: 12, player: 1 }]);
  localStorage.setItem("nim", JSON.stringify([{ state: -1, player: 1 }]));
  eq(
    "and with nothing left, a new game",
    engine(nim, { initialState: 12, localStorageKey: "nim", isValidState: ({ state }) => state >= 0 }).history,
    [{ state: 12, player: 1 }],
  );
  localStorage.items.clear();
  const full = engine(nim, { initialState: 100, localStorageKey: "nim" });
  localStorage.limit = 120;
  for (let pile = 99; pile > 80; pile--) full.pushState(pile, (pile % 2) + 1);
  const kept = JSON.parse(localStorage.getItem("nim"));
  check(
    "when storage is full, the oldest steps are left out of the save",
    kept.length > 1 && kept.length < 20 && kept[kept.length - 1].state === 81,
    kept,
  );
  eq("but the game keeps them all", full.history.length, 20);
  global.localStorage = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  const denied = engine(nim, { initialState: 5, localStorageKey: "nim" });
  denied.pushState(4, 2);
  eq("with no storage at all, it plays on unsaved", denied.history.length, 2);
  delete global.localStorage;

  /* ---------- playing against MinnieMax ---------- */
  /** Waits (up to ten seconds, however slow the machine's timers are) until test() is true. */
  const until = async (test) => {
    const giveUp = Date.now() + 10000;
    while (!test() && Date.now() < giveUp) await new Promise((done) => setTimeout(done, 5));
    return test();
  };
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const changes = [];
  const vs = engine(nim, {
    initialState: 6,
    ...exactly(4),
    onChange: ({ minnie }) => changes.push(minnie.getState().state),
  });
  eq(
    "both players are Manual at first: MinnieMax plays neither",
    [vs.p1, vs.p2, vs.aiPlayer, vs.isAi(1), vs.isAi(2), vs.isAiTurn()],
    ["manual", "manual", 0, false, false, false],
  );
  vs.pushState(5, 2);
  await pause(30);
  eq("and then doesn't move by itself", vs.getState(), { state: 5, player: 2 });
  vs.p2 = "medium";
  check("given player 2, it's MinnieMax's turn", vs.isAiTurn());
  eq("aiPlayer says which players it plays", [vs.aiPlayer, vs.isAi(1), vs.isAi(2)], [2, false, true]);
  check("so it plays its best move: takes 1, leaving 4", await until(() => vs.getState().state === 4), vs.history);
  eq("and it's the other player's turn again", [vs.getState().player, vs.isAiTurn()], [1, false]);
  eq("onChange ran for the new choice and for its move", changes.slice(-2), [5, 4]);
  vs.pushState(2, 2);
  check("it answers each move", await until(() => vs.getState().state === 0), vs.history);
  eq("and stops once the game is over", [vs.getState(), vs.isAiTurn()], [{ state: 0, player: 1 }, false]);
  eq(
    "Undo goes back to the other player's last turn, taking back MinnieMax's reply too",
    [vs.undo(), vs.getState()],
    [true, { state: 4, player: 1 }],
  );
  eq("and again", [vs.undo(), vs.getState()], [true, { state: 6, player: 1 }]);
  eq("but not past the start", vs.undo(), false);

  const first = engine(nim, { initialState: 7, ...exactly(4), p1: "medium" });
  check(
    "p1 in the config: it moves first when it's its turn at the start",
    await until(() => first.getState().state === 4),
    first.history,
  );
  eq("Undo with nothing of the other player's to go back to does nothing", first.undo(), false);

  // Its search is over in a moment (4 moves ahead at most), and with minMoveTime 0 it plays as soon as it's done.
  const patient = engine(nim, {
    initialState: 9,
    maxMovesAhead: 4,
    efforts: { medium: 60 },
    minMoveTime: 0,
    p2: "medium",
  });
  patient.pushState(6, 2);
  check(
    "minMoveTime 0: a search over in a moment is played at once",
    await until(() => patient.getState().player === 1),
    patient.history,
  );
  patient.pushState(6, 2);
  patient.replaceState(6, 1); // before its search has started
  await pause(90);
  eq("a move it was working out is dropped when the game changes first", patient.getState(), { state: 6, player: 1 });
  patient.pushState(5, 2);
  patient.p2 = "manual";
  await pause(90);
  eq("and when its player is set to Manual", patient.getState(), { state: 5, player: 2 });
  patient.p1 = "medium";
  await pause(90);
  eq("switching sides: it plays player 1 now, so it waits for player 2", patient.getState(), { state: 5, player: 2 });
  patient.p1 = "manual";
  patient.p2 = "medium";
  check("and switching back, it moves", await until(() => patient.getState().state === 4));

  // Extra turns: taking 2 earns another go, so it keeps moving while it's still its turn.
  const greedy = {
    ...nim,
    getNextState: ({ state, player, move }) => ({ state: state - move, player: move === 2 ? player : other(player) }),
  };
  const extra = engine(greedy, { initialState: 7, ...exactly(3), p1: "medium" });
  check("with extra turns, it keeps moving until the turn passes", await until(() => !extra.isAiTurn()), extra.history);
  check(
    "each of its moves is a step",
    extra.history.slice(0, -1).every((step) => step.player === 1),
    extra.history,
  );

  // With no isGameOver, the game ends when the player to move has no moves: then it isn't MinnieMax's turn.
  const stuck = engine(noEnd, { initialState: 1, ...exactly(2), p2: "medium" });
  stuck.pushState(0, 2);
  eq("with no isGameOver, a player with no moves has no turn to take", stuck.isAiTurn(), false);

  const deeper = engine(nim, {
    initialState: 9,
    maxMovesAhead: 4,
    efforts: { medium: Infinity, high: 5 },
    p1: "medium",
  });
  deeper.p1 = "high";
  check(
    "changing its effort while it thinks: it starts again, and still moves",
    await until(() => deeper.getState().state === 8),
    deeper.history,
  );

  // Playing both sides: it plays the whole game against itself.
  const watched = engine(nim, { initialState: 10, ...exactly(4) });
  const turns = [];
  watched.onChange = ({ minnie }) => turns.push(minnie.getState().player);
  watched.p1 = "medium";
  watched.p2 = "medium";
  eq("both players on an effort: aiPlayer is 3", watched.aiPlayer, 3);
  check(
    "it plays both sides, to the end of the game",
    await until(() => watched.isGameOver({ state: watched.getState().state })),
    watched.history,
  );
  check("moving for player 1 and player 2 in turn", turns.includes(1) && turns.includes(2), turns);
  eq("and stops when the game is over", watched.isAiTurn(), false);
  eq(
    "Undo does nothing while it plays both sides: it would only play the same move again",
    [watched.undo(), watched.history.length > 1],
    [false, true],
  );
  watched.newGame();
  check("New Game: it starts playing again", await until(() => watched.history.length > 2), watched.history);
  watched.p2 = "manual";
  watched.newGame();
  await until(() => watched.history.length > 1);
  await pause(30);
  eq(
    "switching to one side from both: it waits for the other player again",
    [watched.history.length, watched.getState().player],
    [2, 2],
  );
  eq("and Undo is back", watched.undo(), false);

  await rejects(
    "p1 and p2 must be manual, low, medium or high",
    () => {
      vs.p1 = "max";
    },
    /p1 must be "manual", "low", "medium" or "high"/,
  );
  await rejects(
    "in the config too",
    () => engine(nim, { initialState: 3, p2: 2 }),
    /p2 must be "manual", "low", "medium" or "high"/,
  );
  await rejects(
    "aiPlayer is read only since version 6",
    () => {
      vs.aiPlayer = 2;
    },
    /aiPlayer is read only/,
  );
  await rejects(
    "and an old config with aiPlayer says what to use instead",
    () => engine(nim, { initialState: 3, aiPlayer: 2 }),
    /Choose who plays each side with p1 and p2/,
  );
  await rejects("isAi checks the player", () => vs.isAi(3), /player must be 1 or 2/);

  // How long it takes over a move: until the search is done, but never less than minMoveTime, so its moves
  // are easy to follow. The effort is the most it thinks, not the least it takes (since 6.0.1).
  const quick = engine(nim, { initialState: 9, maxMovesAhead: 4, efforts: { medium: 3000, low: 100 }, p2: "medium" });
  eq("minMoveTime is a third of a second unless the config says otherwise", quick.minMoveTime, 333);
  const asked = Date.now();
  quick.pushState(6, 2);
  await pause(150);
  eq("a search done early: it still takes a third of a second over the move", quick.getState(), {
    state: 6,
    player: 2,
  });
  check(
    "then it moves, long before Medium's 3 seconds are up",
    await until(() => quick.getState().player === 1),
    quick.history,
  );
  const moveTook = Date.now() - asked;
  check("so the move took about a third of a second", moveTook >= 320 && moveTook < 2000, moveTook);
  await rejects(
    "minMoveTime must be a number of milliseconds, 0 or more",
    () => engine(nim, { minMoveTime: -1 }),
    /minMoveTime must be a number of milliseconds/,
  );
  eq(
    "the P1 and P2 rows are there unless the config says playAs: false",
    [engine(nim).playAs, engine(nim, { playAs: false }).playAs],
    [true, false],
  );

  // Each player has an effort of their own: how long it may think follows whose turn it is. A game with
  // no end, where each position takes a millisecond, uses all of it, so the efforts show.
  const endless = {
    getMoves: () => {
      const wait = Date.now() + 1;
      while (Date.now() < wait); // 1 ms a position
      return [1, 2];
    },
    getNextState: ({ state, player, move }) => ({ state: state + move, player: other(player) }),
    getStateScore: () => 0,
    isGameOver: () => false,
  };
  const uneven = engine(endless, {
    initialState: 0,
    efforts: { low: 20, high: 300 },
    effort: "medium",
    p1: "low",
    p2: "high",
  });
  eq(
    "getTimeLimit is each player's own effort's time",
    [uneven.getTimeLimit(1), uneven.getTimeLimit(2), uneven.timeLimit],
    [20, 300, 900],
  );
  check("P1 at Low moves quickly", await until(() => uneven.history.length === 2), uneven.history);
  await pause(60);
  eq(
    "while P2 at High is still thinking over its reply: a search with more to see takes its effort's time",
    [uneven.history.length, uneven.getState().player],
    [2, 2],
  );
  uneven.effort = "low";
  check(
    "changing the effort for suggestions doesn't stop it moving",
    await until(() => uneven.history.length >= 3),
    uneven.history,
  );
  uneven.p2 = "manual";
  eq("for a player on Manual, a search thinks for the effort's time (a suggestion)", uneven.getTimeLimit(2), 20);
  uneven.p1 = "manual";
  const suggestion = await uneven.getScoredMoves();
  eq(
    "and both players on Manual: suggestions, and no moves of its own",
    [suggestion.length > 0, uneven.isAiTurn(), uneven.aiPlayer],
    [true, false, 0],
  );

  global.localStorage = fakeStorage();
  const saved = engine(nim, { initialState: 12, localStorageKey: "nim" });
  saved.p2 = "high";
  eq(
    "the choices are saved beside the game",
    [localStorage.getItem("nim-p1"), localStorage.getItem("nim-p2")],
    ['"manual"', '"high"'],
  );
  const reloaded = engine(nim, { initialState: 12, localStorageKey: "nim", p1: "low", p2: "low" });
  eq("and loaded next time, over the config's", [reloaded.p1, reloaded.p2], ["manual", "high"]);
  localStorage.setItem("nim-p2", '"extreme"');
  eq("a broken choice: the config's", engine(nim, { initialState: 12, localStorageKey: "nim", p2: "low" }).p2, "low");
  saved.newGame();
  eq("New Game keeps who plays what", [saved.p1, saved.p2], ["manual", "high"]);
  saved.p1 = "low";
  const sides = engine(nim, { initialState: 12, localStorageKey: "nim" });
  eq("playing both sides is saved too", [sides.p1, sides.p2, sides.aiPlayer], ["low", "high", 3]);
  sides.effort = "high";
  eq(
    "the effort for suggestions isn't saved: it's the config's",
    engine(nim, { initialState: 12, localStorageKey: "nim", effort: "low" }).effort,
    "low",
  );
  // A game last played with version 5 saved "-ai" (who MinnieMax played) and "-effort" instead.
  const old = (ai, effort) => {
    localStorage.items.clear();
    localStorage.setItem("nim-ai", JSON.stringify(ai));
    if (effort !== undefined) localStorage.setItem("nim-effort", JSON.stringify(effort));
    const minnie = engine(nim, { initialState: 12, localStorageKey: "nim" });
    return [minnie.p1, minnie.p2];
  };
  eq("version 5's Neither at Low: both players at Low", old(3, "low"), ["low", "low"]);
  eq("its P1 (MinnieMax playing player 2) at High: P1 Manual, P2 High", old(2, "high"), ["manual", "high"]);
  eq("its P2 with no effort saved: P1 at Medium, P2 Manual", old(1), ["medium", "manual"]);
  eq("its Both: both Manual", old(0, "high"), ["manual", "manual"]);
  old(3, "low");
  const migrated = engine(nim, { initialState: 12, localStorageKey: "nim" });
  migrated.p1 = "manual";
  eq("changing one keeps the other, saved now", engine(nim, { initialState: 12, localStorageKey: "nim" }).p2, "low");

  // "Highlight best move": for whoever is on Manual, saved like the rows, and it skips stale suggestions.
  localStorage.items.clear();
  let announced = 0;
  const lit = engine(nim, { initialState: 12, localStorageKey: "nim", onChange: () => announced++ });
  eq(
    "Highlight best move starts ticked: show the best move to a player on Manual",
    [lit.highlight, lit.shouldShowBestMove()],
    [true, true],
  );
  lit.p2 = "high";
  eq("and still with MinnieMax playing the other side, on the Manual player's turn", lit.shouldShowBestMove(), true);
  lit.p1 = "high";
  check("but not on MinnieMax's own turn", !lit.shouldShowBestMove());
  lit.p1 = "manual";
  lit.p2 = "manual";
  const stale = lit.getScoredMoves();
  const announcedBefore = announced;
  lit.highlight = false;
  eq(
    "unticked: no best move to show, and onChange runs",
    [lit.shouldShowBestMove(), announced - announcedBefore],
    [false, 1],
  );
  eq("a suggestion asked for before the change resolves to null", await stale, null);
  eq("the choice is saved beside the game", localStorage.getItem("nim-highlight"), "false");
  eq(
    "and loaded next time, over the config's",
    engine(nim, { initialState: 12, localStorageKey: "nim", highlight: true }).highlight,
    false,
  );
  lit.highlight = false;
  eq("setting it to what it already is changes nothing", announced - announcedBefore, 1);
  localStorage.items.clear();
  eq(
    "a config can start it unticked",
    engine(nim, { initialState: 12, localStorageKey: "nim", highlight: false }).shouldShowBestMove(),
    false,
  );
  const alwaysLit = engine(nim, {
    initialState: 12,
    localStorageKey: "nim",
    highlight: false,
    forceHighlight: "To learn.",
  });
  eq(
    "forceHighlight shows the best move whatever highlight says",
    [alwaysLit.highlight, alwaysLit.shouldShowBestMove()],
    [true, true],
  );
  alwaysLit.highlight = false;
  eq("it can't be unticked", [alwaysLit.highlight, localStorage.getItem("nim-highlight")], [true, null]);
  alwaysLit.p1 = "low";
  check("MinnieMax's own turns still show nothing", !alwaysLit.shouldShowBestMove());
  alwaysLit.p1 = "manual";
  alwaysLit.forceHighlight = false;
  eq("off again, the player's choice is back", [alwaysLit.forceHighlight, alwaysLit.highlight], [false, false]);
  localStorage.items.clear();
  for (const bad of [1, "", " ", null]) {
    await rejects(
      `forceHighlight can't be ${JSON.stringify(bad)}`,
      () => {
        alwaysLit.forceHighlight = bad;
      },
      /forceHighlight must be true, false or a sentence/,
    );
  }
  await rejects(
    "highlight must be true or false",
    () => engine(nim, { highlight: "yes" }),
    /highlight must be true or false/,
  );
  await rejects(
    "from code too",
    () => {
      lit.highlight = 1;
    },
    /highlight must be true or false/,
  );
  delete global.localStorage;

  /* ---------- going round in circles ---------- */
  // A back-and-forth game: from A, player 1 can only go to B; from B, player 2 can go back to A
  // or on to C, which ends it. Player 1 likes A (10) and C (3), so player 2 would rather go on to C
  // than back to A, unless going back to A is a repeat, which is a draw (0).
  const circle = {
    getMoves: ({ state }) => ({ A: ["toB"], B: ["back", "on"], C: [] })[state],
    getNextState: ({ state, move }) =>
      state === "A" ? { state: "B", player: 2 } : { state: move === "back" ? "A" : "C", player: 1 },
    getStateScore: ({ state, player }) => (player === 1 ? { A: 10, B: 0, C: 3 }[state] : 0),
    isGameOver: ({ state }) => state === "C",
  };
  eq("with no history behind it, going back to A scores as usual", (await scored(circle, "B", 2, 1))[0].move, "on");
  const looped = engine(circle, { initialState: "A", ...exactly(1) });
  looped.pushState("B", 2);
  eq("going back to a position the game has been in scores as a draw", pairs(await looped.getScoredMoves()), [
    ["back", 0],
    ["on", -3],
  ]);
  for (const memo of [false, true]) {
    const keyed = engine(
      { ...circle, ...(memo ? { getStateKey: ({ state }) => state } : {}) },
      { initialState: "A", ...exactly(3) },
    );
    keyed.pushState("B", 2);
    eq(
      `looking further ahead, a repeat deeper down is a draw too${memo ? " (with getStateKey)" : ""}`,
      pairs(await keyed.getScoredMoves()),
      [
        ["back", 0],
        ["on", -3],
      ],
    );
  }
  // A page may ask with a copy of the current step (as Quixo does): it's still the current step.
  const boxed = {
    getMoves: ({ state }) => circle.getMoves({ state: state.at }),
    getNextState: ({ state, move }) => {
      const n = circle.getNextState({ state: state.at, move });
      return { state: { at: n.state }, player: n.player };
    },
    getStateScore: ({ state, player }) => circle.getStateScore({ state: state.at, player }),
    isGameOver: ({ state }) => state.at === "C",
    getStateKey: ({ state }) => state.at,
  };
  const copied = engine(boxed, { initialState: { at: "A" }, ...exactly(1) });
  copied.pushState({ at: "B" }, 2);
  eq(
    "asking with a copy of the current step still counts the game so far",
    (await copied.getScoredMoves({ at: "B" }, 2))[0].move,
    "back",
  );
  // Used only to score positions, with no initialState, getStateKey is never asked about a missing one.
  const scorer = engine(boxed, exactly(1));
  eq(
    "with no initialState, scoring a position works as before",
    (await scorer.getScoredMoves({ at: "B" }, 2))[0].move,
    "on",
  );
  eq("and it's no draw", scorer.isDrawByRepetition(), false);

  // Ties: a move that goes somewhere new beats one that goes back, whatever getMoves' order.
  const even = { ...circle, getStateScore: () => 0 };
  const tied = engine(even, { initialState: "A", ...exactly(2) });
  tied.pushState("B", 2);
  eq(
    "of two equal moves, the one that doesn't repeat comes first",
    (await tied.getScoredMoves()).map((m) => m.move),
    ["on", "back"],
  );

  // The third time a position comes up, the game is a draw.
  const repeats = engine(circle, { initialState: "A", ...exactly(1) });
  eq("a new game isn't a draw", repeats.isDrawByRepetition(), false);
  repeats.pushState("B", 2);
  repeats.pushState("A", 1);
  repeats.pushState("B", 2);
  eq("twice isn't a draw yet", repeats.isDrawByRepetition(), false);
  repeats.pushState("A", 1);
  eq("three times is", repeats.isDrawByRepetition(), true);
  eq("and there's nothing to suggest", await repeats.getScoredMoves(), []);
  repeats.p1 = "medium";
  repeats.p2 = "medium";
  eq("and it isn't MinnieMax's turn", repeats.isAiTurn(), false);
  eq(
    "the same board with the other player to move is another position",
    engine(circle, { initialState: "A" }).isDrawByRepetition(),
    false,
  );
  repeats.p1 = "manual";
  repeats.p2 = "manual";
  repeats.undo();
  eq("Undo takes the draw back", [repeats.isDrawByRepetition(), repeats.getState().state], [false, "B"]);

  // Only positions reached by moves count. Setting up the same board again (an edit, a new
  // variant) or handing over the turn starts the count again.
  const setUp = engine(circle, { initialState: "A", ...exactly(1) });
  setUp.pushState("B", 2);
  setUp.pushState("A", 1);
  setUp.pushState("A", 1); // the board set up again: no move leads from A to A
  setUp.pushState("B", 2);
  setUp.pushState("A", 1);
  eq("a board set up again isn't a repeat", setUp.isDrawByRepetition(), false);
  eq(
    "and going back scores as usual until the game passes through it again",
    (await setUp.getScoredMoves("A", 1)).length,
    1,
  );
  setUp.pushState("B", 2);
  setUp.pushState("A", 1);
  eq("three times in play since then is a draw", setUp.isDrawByRepetition(), true);
  const handed = engine(circle, { initialState: "A", ...exactly(1) });
  for (const [state, player] of [
    ["B", 2],
    ["A", 1],
    ["B", 2],
  ])
    handed.pushState(state, player);
  handed.replaceState("B", 1); // the turn handed over
  handed.pushState("A", 1);
  eq("handing the turn over starts the count again", handed.isDrawByRepetition(), false);

  // Playing itself, it won't make the move that brings a position up a third time: it plays one of the
  // others at random, so the game goes on. Here going back is player 2's best (a draw beats losing).
  const escape = {
    ...circle,
    getMoves: ({ state }) => ({ A: ["toB"], B: ["back", "on", "off"], C: [], D: [] })[state],
    getNextState: ({ state, move }) =>
      state === "A" ? { state: "B", player: 2 } : { state: { back: "A", on: "C", off: "D" }[move], player: 1 },
    getStateScore: ({ state, player }) => (player === 1 ? { A: 10, B: 0, C: 3, D: 5 }[state] : 0),
    isGameOver: ({ state }) => state === "C" || state === "D",
  };
  const random = Math.random;
  try {
    for (const [roll, end] of [
      [0, "C"],
      [0.99, "D"],
    ]) {
      Math.random = () => roll;
      const watching = engine(escape, { initialState: "A", ...exactly(2), p1: "medium", p2: "medium" });
      check(
        `playing itself, it plays another move at random instead of a third repeat (${end})`,
        await until(() => escape.isGameOver({ state: watching.getState().state })),
        watching.history,
      );
      eq(
        `and the game ends in play, not in a draw (${end})`,
        [watching.history.map((step) => step.state).join(""), watching.isDrawByRepetition()],
        ["ABAB" + end, false],
      );
    }
  } finally {
    Math.random = random;
  }
  const choice = engine(escape, { initialState: "A", ...exactly(2) });
  for (const [state, player] of [
    ["B", 2],
    ["A", 1],
    ["B", 2],
  ])
    choice.pushState(state, player);
  eq("what it suggests is still its best move, going back", (await choice.getScoredMoves())[0].move, "back");

  // Watching it play itself in a game that can only go round: it stops at the third time.
  const forced = { ...circle, getMoves: ({ state }) => ({ A: ["toB"], B: ["back"] })[state], isGameOver: () => false };
  const spinning = engine(forced, { initialState: "A", ...exactly(2), p1: "medium", p2: "medium" });
  check(
    "playing itself, it stops when the same position comes up a third time",
    await until(() => spinning.isDrawByRepetition()),
    spinning.history,
  );
  await pause(30);
  eq("and plays no more", spinning.history.map((step) => step.state).join(""), "ABABA");
  eq("MinnieMax.repeatsForDraw is 3", MinnieMax.repeatsForDraw, 3);

  /* ---------- listening, and the engine alone ---------- */
  const heard = [];
  const loud = engine(nim, { initialState: 5, onChange: () => heard.push("onChange") });
  const stop = loud.on("change", ({ minnie, type }) => heard.push(type + (minnie === loud ? "" : "?")));
  loud.pushState(4, 2);
  eq('on("change") runs with every change, just before onChange', heard, ["onChange", "change", "onChange"]);
  loud.highlight = false;
  loud.p2 = "low";
  loud.p2 = "manual";
  eq("for the choices too", heard.length, 9);
  stop();
  loud.pushState(3, 1);
  eq("the function on() returns stops it", heard.slice(9), ["onChange"]);
  const twice = () => heard.push("again");
  loud.on("change", twice);
  loud.on("change", twice);
  loud.off("change", twice);
  loud.pushState(2, 2);
  eq("off() stops it, and adding a function twice adds it once", heard.slice(10), ["onChange"]);
  await rejects(
    "on() says what it takes",
    () => loud.on("move", () => {}),
    /on\(\) takes "change" or "thinking", not "move"/,
  );
  await rejects("and needs a function", () => loud.on("change"), /needs a function/);

  check("canUndo: no at the start", !engine(nim, { initialState: 5 }).canUndo());
  check("canUndo: yes after a move", loud.canUndo());
  const selfPlay = engine(nim, { initialState: 5, p1: "low", p2: "low", minMoveTime: 0 });
  check("canUndo: no while MinnieMax plays both sides", !selfPlay.canUndo());

  const thinker = engine(nim, { initialState: 9, ...exactly(3) });
  const thoughts = [];
  thinker.on("thinking", ({ minnie }) =>
    thoughts.push([minnie.isThinking(1), minnie.isThinking(2), minnie.isThinking()]),
  );
  check("isThinking: not before a search", !thinker.isThinking() && !thinker.isThinking(1));
  const search = thinker.getScoredMoves(9, 2);
  check(
    "isThinking: for the player the search is for",
    thinker.isThinking(2) && !thinker.isThinking(1) && thinker.isThinking(),
  );
  await search;
  check("isThinking: not once it's done", !thinker.isThinking());
  eq('on("thinking") runs when it starts and when it stops', thoughts, [
    [false, true, true],
    [false, false, false],
  ]);
  await rejects("isThinking checks the player", () => thinker.isThinking(3), /player must be 1 or 2/);

  /* ---------- suggestions ---------- */

  const advised = engine(nim, { initialState: 5, ...exactly(3) });
  eq("getSuggestions: the scored moves", pairs(await advised.getSuggestions()), pairs(await advised.getScoredMoves()));
  const outdated = advised.getSuggestions();
  advised.pushState(4, 2);
  eq("null once the game has changed", await outdated, null);
  advised.highlight = false;
  eq("null with highlight off", await advised.getSuggestions(), null);
  advised.highlight = true;
  advised.pushState(0, 1);
  eq("null when the game is over", await advised.getSuggestions(), null);

  eq(
    "readScore: a win, a loss and neither",
    [
      MinnieMax.readScore({ score: 1002, depth: 5 }, 1000),
      MinnieMax.readScore({ score: -1000, depth: 4 }, 1000),
      MinnieMax.readScore({ score: 999, depth: 4 }, 1000),
    ],
    [
      { outcome: "win", moves: 3 },
      { outcome: "lose", moves: 4 },
      { outcome: "even", moves: 0 },
    ],
  );
  await rejects(
    "readScore needs the score of a win",
    () => MinnieMax.readScore({ score: 1, depth: 1 }),
    /score of a win/,
  );

  /* ---------- editing ---------- */

  const edited = [];
  const desk = engine(nim, {
    initialState: { n: 5 },
    getMoves: ({ state }) => nim.getMoves({ state: state.n }),
    getNextState: ({ state, player, move }) => ({ state: { n: state.n - move }, player: 3 - player }),
    getStateScore: () => 0,
    isGameOver: ({ state }) => state.n === 0,
    onChange: ({ minnie }) => edited.push(minnie.editing && minnie.editing.player),
    minMoveTime: 0,
    ...exactly(2),
  });
  eq("not editing at first", [desk.editing, desk.stopEditing(), desk.cancelEditing()], [null, false, false]);
  const waiting = desk.getSuggestions();
  const draft = desk.startEditing();
  eq("startEditing gives a copy of the board", [draft, desk.editing === draft], [{ state: { n: 5 }, player: 1 }, true]);
  eq("runs onChange", edited, [null, 1]);
  eq("and a suggestion on its way is dropped", await waiting, null);
  check("starting twice keeps the draft", desk.startEditing() === draft);
  draft.state.n = 9;
  eq("the game keeps its own board", desk.getState().state, { n: 5 });
  eq("no suggestions meanwhile", [desk.shouldShowBestMove(), await desk.getSuggestions()], [false, null]);
  desk.p1 = "low";
  eq("a new choice keeps the draft, and MinnieMax waits", [desk.editing === draft, desk.isAiTurn()], [true, false]);
  desk.p1 = "manual";
  desk.switchTurn();
  eq("switchTurn turns the draft", [draft.player, desk.getState().player, edited.at(-1)], [2, 1, 2]);
  check("stopEditing says it did", desk.stopEditing());
  eq(
    "a changed board is a new step",
    [desk.history, desk.editing],
    [
      [
        { state: { n: 5 }, player: 1 },
        { state: { n: 9 }, player: 2 },
      ],
      null,
    ],
  );
  desk.undo();
  eq("which Undo takes back", desk.getState(), { state: { n: 5 }, player: 1 });

  desk.startEditing();
  desk.switchTurn();
  desk.stopEditing();
  eq("only the turn changed: the step is swapped", desk.history, [{ state: { n: 5 }, player: 2 }]);
  desk.switchTurn();
  eq("switchTurn without editing hands over the turn", desk.history, [{ state: { n: 5 }, player: 1 }]);
  desk.switchTurn({ n: 4 });
  eq("with another state when given one", desk.history, [{ state: { n: 4 }, player: 2 }]);

  desk.pushState({ n: 3 }, 1);
  desk.startEditing({ pile: "|||" }).state.pile = "||";
  desk.stopEditing({ n: 2 }, 2);
  eq("a draft in a shape of its own", desk.getState(), { state: { n: 2 }, player: 2 });
  desk.startEditing({ pile: "||" });
  desk.stopEditing({ n: 2, tidy: true });
  eq("nothing changed: the step stays as it was", [desk.history.length, desk.getState().state], [3, { n: 2 }]);

  for (const [name, act] of [
    ["a move", () => desk.pushState({ n: 1 }, 1)],
    ["undo", () => desk.undo()],
    ["a swapped step", () => desk.replaceState({ n: 2 }, 1)],
    ["a new game", () => desk.newGame()],
  ]) {
    desk.startEditing().state.n = 7;
    act();
    eq(name + " drops the draft", [desk.editing, desk.getState().state.n === 7], [null, false]);
  }

  desk.startEditing().state.n = 8;
  desk.p1 = "low";
  await new Promise((done) => setTimeout(done, 60));
  eq("MinnieMax makes no move while the board is edited", [desk.history.length, desk.isThinking()], [1, false]);
  check("cancelEditing says it did", desk.cancelEditing());
  check("then MinnieMax plays on from the same board", await until(() => desk.history.length === 2));
  check("without the edit", desk.getState().state.n < 5, desk.getState());
  desk.newGame();
  desk.startEditing(); // on MinnieMax's own turn: the move it was working out is dropped
  await new Promise((done) => setTimeout(done, 60));
  eq("editing on its turn stops its move", [desk.history.length, desk.isThinking()], [1, false]);
  desk.stopEditing();
  check("and it starts again after", await until(() => desk.history.length === 2));

  /* ---------- what changed, suggest and isPast ---------- */

  {
    const steps = [];
    const echoes = [];
    const askedAbout = [];
    const tell = engine(nim, {
      initialState: { n: 5 },
      getMoves: ({ minnie, state }) => {
        askedAbout.push([state.n, minnie.isPast(state)]);
        return nim.getMoves({ state: state.n });
      },
      getNextState: ({ state, player, move }) => ({ state: { n: state.n - move }, player: 3 - player }),
      getStateScore: () => 0,
      isGameOver: ({ state }) => state.n === 0,
      onChange: ({ stepped, before }) => steps.push([stepped, before && before.state.n]),
      minMoveTime: 0,
      ...exactly(2),
    });
    tell.on("change", ({ type, stepped, before }) => echoes.push([type, stepped, before && before.state.n]));
    tell.pushState({ n: 4 }, 2);
    tell.undo();
    tell.effort = "low";
    tell.startEditing().state.n = 9;
    const wasEdited = tell.isEdited;
    tell.stopEditing();
    tell.switchTurn();
    tell.newGame();
    eq("onChange says whether the game moved, and from where", steps, [
      [true, null], // the start
      [true, 5], // a move
      [true, null], // Undo
      [false, null], // a setting
      [false, null], // editing starts
      [true, 5], // the edited board
      [true, null], // the turn handed over
      [true, null], // New Game
    ]);
    eq("and on() hears the same", echoes[0], ["change", true, 5]);
    eq("isEdited", [wasEdited, tell.isEdited], [true, false]);
    tell.startEditing();
    const untouched = tell.isEdited;
    tell.switchTurn();
    eq("isEdited doesn't count the turn", [untouched, tell.isEdited], [false, false]);
    tell.cancelEditing();
    tell.p1 = "low";
    await until(() => tell.history.length === 2);
    eq("a move of MinnieMax's own has a before", steps.at(-1), [true, 5]);
    tell.p1 = "manual";

    tell.newGame();
    const drawn = [];
    const best = await tell.suggest((moves) => drawn.push(moves));
    check("suggest draws at once, then with the moves", drawn[0] === null && drawn[1] === best && best.length > 0);
    tell.highlight = false;
    drawn.length = 0;
    eq("and only once when there are none to show", [await tell.suggest((m) => drawn.push(m)), drawn], [null, [null]]);
    tell.highlight = true;
    await rejects("suggest needs a function", () => tell.suggest(), /suggest\(\) needs a function/);

    const [first] = tell.history;
    tell.pushState({ n: 4 }, 2);
    eq(
      "isPast: the steps before this one, and not a copy",
      [tell.isPast(first.state), tell.isPast(tell.getState().state), tell.isPast({ n: 5 })],
      [true, false, false],
    );
    // Back and forth between two states, with only half of the moves listed, except for steps already played.
    const wag = engine(nim, {
      initialState: { n: 0 },
      getMoves: ({ minnie, state }) => {
        askedAbout.push([state.n, minnie.isPast(state)]);
        return minnie.isPast(state) ? [0, 1] : [1];
      },
      getNextState: ({ state, player, move }) => ({ state: { n: move ? 1 - state.n : state.n }, player: 3 - player }),
      getStateScore: () => 0,
      isGameOver: () => false,
    });
    askedAbout.length = 0;
    for (let i = 0; i < 4; i++) wag.pushState({ n: 0 }, 2 - (i % 2)); // a move that isn't in the short list
    check("getMoves can ask it, so a repeat by a move left out is still seen", wag.isDrawByRepetition(), askedAbout);
  }

  await rejects(
    "el without the controls file says what to load",
    () => engine(nim, { initialState: 5, el: {} }),
    /config\.el draws the control bar.*Load minnie-max-controls\.js/,
  );
  const mounted = [];
  MinnieMax.mount = (minnie, el) => mounted.push([minnie instanceof MinnieMax, el]);
  engine(nim, { initialState: 5, el: "an element" });
  eq("with it, el is handed to MinnieMax.mount", mounted, [[true, "an element"]]);
  MinnieMax.mount = null;

  eq("it's a Playset plugin", [MinnieMax.plugin.name, MinnieMax.plugin.version], ["minniemax", VERSION]);
  check("which queues itself for Playset", globalThis.PlaysetPlugins.includes(MinnieMax.plugin));
  check("and it's the global MinnieMax", globalThis.MinnieMax === MinnieMax);

  console.log(passed + " passed, " + failed + " failed");
  process.exitCode = failed ? 1 : 0;
})();
