/* The landing page: the Tic-Tac-Toe demo (the same game as demo.html, dressed for the site) and the copy buttons. */

/* ---------- the rules ---------- */

// A state is the nine squares as a string: "x", "o" or "." for empty.
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MARK = { 1: "x", 2: "o" };
const WIN = 100;

function winner(board) {
  const line = LINES.find(([a, b, c]) => board[a] !== "." && board[a] === board[b] && board[a] === board[c]);
  return line ? board[line[0]] : null;
}

const rules = {
  initialState: ".........",
  getMoves: ({ state }) => [4, 0, 2, 6, 8, 1, 3, 5, 7].filter((i) => state[i] === "."), // likely best first
  getNextState: ({ state, player, move }) => ({
    state: state.slice(0, move) + MARK[player] + state.slice(move + 1),
    player: player === 1 ? 2 : 1,
  }),
  // A win is worth more the sooner it comes; nothing else is worth anything.
  getStateScore: ({ state, player, movesRemaining }) => (winner(state) === MARK[player] ? WIN + movesRemaining : 0),
  isGameOver: ({ state }) => !!winner(state) || !state.includes("."),
  getStateKey: ({ state, player }) => state + player,
  isValidState: ({ state }) => /^[xo.]{9}$/.test(state),
};

/* ---------- the page ---------- */

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
document.getElementById("version").textContent = MinnieMax.version;

const squares = Array.from({ length: 9 }, (_, i) => {
  const square = document.createElement("button");
  square.type = "button";
  square.setAttribute("role", "gridcell");
  square.addEventListener("click", () => {
    const { state, player } = minnie.getState();
    if (state[i] !== "." || minnie.isGameOver({ state }) || minnie.isAiTurn()) return;
    const next = minnie.getNextState({ state, player, move: i });
    minnie.pushState(next.state, next.player);
  });
  boardEl.appendChild(square);
  return square;
});

function draw({ state, player }, thinking, playing) {
  squares.forEach((square, i) => {
    const mark = state[i];
    square.textContent = mark === "." ? "" : mark.toUpperCase();
    square.className = mark === "o" ? "o" : "";
    square.disabled = mark !== "." || thinking;
    square.setAttribute("aria-label", "Row " + (Math.floor(i / 3) + 1) + ", column " + ((i % 3) + 1) + (mark === "." ? ", empty" : ", " + mark.toUpperCase()));
  });
  const won = winner(state);
  if (won) statusEl.textContent = won.toUpperCase() + " wins! Press New Game to play again.";
  else if (!state.includes(".")) statusEl.textContent = "A draw. Nobody can win against best play.";
  else if (thinking) statusEl.textContent = "MinnieMax is thinking about " + MARK[player].toUpperCase() + "'s move…";
  else if (playing) statusEl.textContent = "Your move, " + MARK[player].toUpperCase() + ".";
  else statusEl.textContent = MARK[player].toUpperCase() + " to move…";
}

/** Highlights the best move and labels every empty square. */
function advise(moves, player) {
  const best = moves[0].move; // ties keep getMoves' order: center, corners, edges
  statusEl.textContent = MARK[player].toUpperCase() + " to move. MinnieMax suggests the highlighted square.";
  for (const { move, score } of moves) {
    const kind = score > WIN / 2 ? "win" : score < -WIN / 2 ? "lose" : "draw";
    const label = document.createElement("small");
    label.className = kind;
    label.textContent = kind;
    squares[move].appendChild(label);
    squares[move].setAttribute("aria-label", squares[move].getAttribute("aria-label") + ", " + kind + (move === best ? ", suggested" : ""));
    if (move === best) squares[move].classList.add("best");
  }
}

const minnie = new MinnieMax({
  ...rules,
  el: document.querySelector(".minniemax"),
  localStorageKey: "minniemax-site",
  // No depth to set: Tic-Tac-Toe is small enough to look to the end of the game within any effort's time, so every label is exact.
  onChange: ({ minnie }) => {
    const step = minnie.getState();
    const advising = minnie.shouldShowBestMove(); // "Highlight best move" is ticked and a person is to move
    draw(step, minnie.isAiTurn(), !advising);
    if (!advising) return;
    minnie.getScoredMoves().then((moves) => {
      if (moves && moves.length) advise(moves, step.player);
    });
  },
});

/* ---------- copy buttons ---------- */

document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    const text = document.getElementById(button.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch (error) {
      button.textContent = "Select and copy";
    }
    setTimeout(() => (button.textContent = "Copy"), 1600);
  });
});

/* ---------- the light / dark switch ---------- */

// The line in <head> has already set data-theme. This adds the button at the top right of the
// hero and keeps it in step with the device (until someone picks) and with other open tabs.
(() => {
  const KEY = "minniemax-theme";
  const root = document.documentElement;
  const device = matchMedia("(prefers-color-scheme: dark)");
  const meta = document.querySelector('meta[name="theme-color"]');
  const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };

  // A moon (go dark) or a sun (go light), as on Hatchlings.
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/>'
    + '<path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';

  const button = document.createElement("button");
  button.type = "button";
  button.className = "theme-toggle";
  document.querySelector(".hero").appendChild(button);

  function set(theme) {
    root.dataset.theme = theme;
    const dark = theme === "dark";
    button.innerHTML = dark ? SUN : MOON;
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.title = button.getAttribute("aria-label");
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--cream").trim(); // the phone's browser bar matches the hero
  }

  button.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEY, next); } catch (e) { /* private mode: still switches this page */ }
    set(next);
  });
  device.addEventListener("change", () => { if (!saved()) set(device.matches ? "dark" : "light"); });
  window.addEventListener("storage", (e) => { if (e.key === KEY) set(e.newValue || (device.matches ? "dark" : "light")); });

  set(root.dataset.theme === "dark" ? "dark" : "light");
})();
