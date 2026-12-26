/*! MinnieMax controls v7.2.0: the control bar for a MinnieMax game. MIT License.
   https://github.com/bracketdash/minnie-max (the guide: https://bracketdash.github.io/minnie-max/)

   <minnie-max-controls></minnie-max-controls>
   <script src="minnie-max.js"></script>
   <script src="minnie-max-controls.js"></script>
   <script>
     new MinnieMax({ el: document.querySelector("minnie-max-controls"), ...the rules });
   </script>

   The bar has a row for each player, P1 and P2: Manual (a person plays that side), or Low, Mid or
   High (MinnieMax plays it, thinking that long), each with an orb that glows while MinnieMax
   thinks for that player. Under the rows are "Highlight best move", New Game and Undo Move.

   It draws in a shadow root, so a page's CSS can't break it. It takes its colors from the page's
   --minniemax-* custom properties, then from Playset's (--ps-*) when the page uses Playset, and
   has its own otherwise, light or dark to match the page's color-scheme. Its parts can be styled
   with ::part().

   Needs minnie-max.js, loaded first. With Playset on the page it's the "minniemax-controls"
   plugin, and MinnieMax.bindSeats() can run a game from Playset's own <ps-seats> instead.

   MinnieMax.bindTools() runs a page's own buttons: Undo, the other side's turn, Edit board, Clear. */
(function (root) {
  "use strict";

  const MinnieMax = root.MinnieMax || (typeof require === "function" ? require("./minnie-max.js") : null);
  if (!MinnieMax) throw new Error("minnie-max-controls.js needs minnie-max.js: load it first.");

  const VERSION = "7.2.0";
  const hasDom = typeof HTMLElement === "function" && typeof document === "object";

  /** The words on the bar. Change any with the element's `labels`. */
  const LABELS = {
    p1: "P1",
    p2: "P2",
    manual: "Manual",
    ai: "AI",
    low: "Low",
    medium: "Mid",
    high: "High",
    highlight: "Highlight best move",
    why: "Why is this always on?",
    newGame: "New Game",
    undo: "Undo Move",
  };

  const escape = (text) =>
    String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

  /* Each color is the page's --minniemax-* property, or Playset's, or the bar's own. Its own
     come in light and dark: light-dark() picks by the page's color-scheme, so a page that never
     asks for dark stays light. Browsers without light-dark() keep the light ones. */
  const TOKENS = [
    ["accent", "#36658c", "#6f9cc2"],
    ["accent-hover", "#2e5878", "#82abce"],
    ["accent-press", "#274b67", "#5d8ab0"],
    ["ink", "#1d2733", "#eef2f6"],
    ["text", "#2f3b48", "#d5dce3"],
    ["muted", "#5f6c7a", "#9aa6b2"],
    ["line-strong", "#c6cdd5", "#43505c"],
    ["surface", "#ffffff", "#161c22"],
    ["surface-2", "#f4f6f8", "#1e262e"],
    ["surface-3", "#e9edf1", "#27313a"],
    ["shadow-sm", "0 1px 2px rgb(16 24 40 / 0.06)", null],
    ["radius", "8px", null],
    ["ease", "140ms ease", null],
  ];
  const tokens = (dark) =>
    TOKENS.filter(([, , night]) => !dark || night)
      .map(
        ([name, day, night]) =>
          `--_${name}: var(--minniemax-${name}, var(--ps-${name}, ${dark ? `light-dark(${day}, ${night})` : day}));`,
      )
      .join("\n      ");

  const STYLE = `
    :host {
      display: block;
      ${tokens(false)}
    }

    @supports (color: light-dark(red, blue)) {
      :host {
        ${tokens(true)}
      }
    }

    :host([hidden]) {
      display: none;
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
      outline: 2px solid var(--_accent);
      outline-offset: 2px;
    }

    button:disabled {
      cursor: default;
      opacity: 0.45;
    }

    [hidden] {
      display: none !important;
    }

    /* A row for each player: Manual, or MinnieMax at Low, Mid or High, and its thinking orb. */
    .players {
      align-items: center;
      color: var(--_text);
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 24px auto 20px;
      user-select: none;
    }

    .player {
      align-items: center;
      display: flex;
      gap: 6px;
    }

    .player .who {
      font-size: 16px;
      font-variant-numeric: tabular-nums;
      margin-right: 4px;
      min-width: 20px;
    }

    /* The three AI choices sit together under an "AI" label whose line spans them, so Manual
       reads as a different kind of choice, not a lesser one. */
    .ai {
      position: relative;
    }

    .ai-label {
      align-items: center;
      bottom: calc(100% + 3px);
      color: var(--_muted);
      display: flex;
      font-size: 11px;
      font-weight: 600;
      gap: 6px;
      left: 4px;
      letter-spacing: 0.06em;
      line-height: 14px;
      position: absolute;
      right: 4px;
    }

    .ai-label::before,
    .ai-label::after {
      border-top: 1px solid var(--_line-strong);
      content: "";
      flex: 1;
    }

    .player + .player .ai-label {
      display: none;
    }

    .players:not([hidden]) .player:first-child {
      margin-top: 18px;
    }

    .choices {
      background: var(--_surface-3);
      border-radius: var(--_radius);
      display: inline-flex;
      gap: 2px;
      padding: 2px;
    }

    .choices button {
      border-radius: calc(var(--_radius) - 2px);
      color: var(--_muted);
      font-size: 14px;
      font-weight: 500;
      height: 30px;
      padding: 0 8px;
      transition:
        background-color var(--_ease),
        color var(--_ease);
    }

    .choices button:hover {
      color: var(--_ink);
    }

    .choices button[aria-pressed="true"] {
      background: var(--_surface);
      box-shadow: var(--_shadow-sm);
      color: var(--_ink);
    }

    /* Manual: the same shape, drawn as an outline rather than filled. */
    .choices.manual {
      background: none;
      box-shadow: inset 0 0 0 1px var(--_line-strong);
    }

    /* Glows and swirls while the engine is thinking. */
    .thinking-orb {
      background: var(--_surface-3);
      border-radius: 50%;
      flex: none;
      height: 28px;
      margin-left: 4px;
      overflow: hidden;
      position: relative;
      transition:
        background-color 0.6s ease,
        transform 0.6s ease;
      width: 28px;
    }

    .thinking-orb::before {
      animation: swirl 3s linear infinite paused;
      background: conic-gradient(
        from 0deg,
        var(--_accent),
        var(--_accent-press),
        var(--_accent-hover),
        var(--_accent)
      );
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
      background: var(--_accent);
    }

    .thinking-orb.active::before {
      animation-play-state: running;
      opacity: 0.6;
    }

    @keyframes swirl {
      from {
        transform: rotate(0deg);
      }
      to {
        transform: rotate(360deg);
      }
    }

    @keyframes pulse {
      0%,
      100% {
        transform: scale(1);
      }
      50% {
        transform: scale(1.08);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .thinking-orb.active,
      .thinking-orb::before {
        animation: none;
      }
    }

    /* "Highlight best move": its own line, apart from the efforts, for whoever is on Manual. */
    .highlight {
      align-items: center;
      color: var(--_text);
      cursor: pointer;
      display: flex;
      font-size: 14px;
      gap: 8px;
      user-select: none;
    }

    .highlight-row {
      align-items: center;
      display: flex;
      gap: 8px;
      justify-content: center;
      margin: 0 auto 16px;
      width: fit-content;
    }

    /* With forceHighlight: a "?" beside the checkbox, and what it says. */
    .why {
      align-items: center;
      background: var(--_surface);
      border: 1px solid var(--_line-strong);
      border-radius: 50%;
      color: var(--_text);
      display: inline-flex;
      font-size: 13px;
      font-weight: 600;
      height: 24px;
      justify-content: center;
      padding: 0;
      width: 24px;
    }

    .why:hover {
      background: var(--_surface-2);
    }

    .note {
      color: var(--_text);
      font-size: 13px;
      line-height: 1.45;
      margin: -8px auto 16px;
      max-width: 300px;
      text-align: center;
    }

    .highlight input {
      accent-color: var(--_accent);
      cursor: inherit;
      height: 18px;
      margin: 0;
      width: 18px;
    }

    .highlight input:focus-visible {
      outline: 2px solid var(--_accent);
      outline-offset: 2px;
    }

    .highlight:has(input:disabled) {
      cursor: default;
      opacity: 0.45;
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
      background: var(--_surface);
      border: 1px solid var(--_line-strong);
      border-radius: var(--_radius);
      box-shadow: var(--_shadow-sm);
      color: var(--_text);
      display: inline-flex;
      font-size: 14px;
      font-weight: 500;
      height: 34px;
      padding: 0 14px;
      transition: background-color var(--_ease);
    }

    .buttons button:not(:disabled):hover {
      background: var(--_surface-2);
    }

    .buttons button:not(:disabled):active {
      background: var(--_surface-3);
      box-shadow: none;
    }
  `;

  const markup = (labels) => {
    const l = Object.fromEntries(Object.entries(labels).map(([key, text]) => [key, escape(text)]));
    const row = (player, name, about) => `
      <div class="player" data-player="${player}" part="player" role="group" aria-label="${name}, ${about}">
        <span class="who" aria-hidden="true">${name}</span>
        <div class="choices manual">
          <button type="button" data-side="manual" part="choice manual">${l.manual}</button>
        </div>
        <div class="ai">
          <span class="ai-label" part="ai-label" aria-hidden="true">${l.ai}</span>
          <div class="choices">
            <button type="button" data-side="low" part="choice" aria-label="${l.ai}, ${l.low}">${l.low}</button>
            <button type="button" data-side="medium" part="choice" aria-label="${l.ai}, ${l.medium}">${l.medium}</button>
            <button type="button" data-side="high" part="choice" aria-label="${l.ai}, ${l.high}">${l.high}</button>
          </div>
        </div>
        <div class="thinking-orb" part="orb" aria-hidden="true"></div>
      </div>`;
    return `<style>${STYLE}</style>
      <div class="players" part="players">${row(1, l.p1, "player 1, who moves first")}${row(2, l.p2, "player 2")}
      </div>
      <div class="highlight-row">
        <label class="highlight" part="highlight"><input type="checkbox" /> ${l.highlight}</label>
        <button type="button" class="why" part="why" aria-label="${l.why}" aria-expanded="false" aria-controls="note" hidden>?</button>
      </div>
      <p class="note" id="note" part="note" hidden></p>
      <div class="buttons">
        <button type="button" class="reset" part="button">${l.newGame}</button>
        <button type="button" class="undo" part="button">${l.undo}</button>
      </div>`;
  };

  /**
   * A control bar drawn in a shadow root, for the game it's connected to. The element uses one,
   * and so does MinnieMax.mount() for a bar in a plain element.
   */
  class Bar {
    constructor(host, shadow) {
      this.host = host;
      this.shadow = shadow;
      this.engine = null;
      this.labels = { ...LABELS };
      this.hidePlayers = false;
      this.hideHighlight = false;
      this.showWhy = false; // is the reason for forceHighlight open?
      this.stop = [];
      shadow.addEventListener("change", (event) => {
        if (this.engine && event.target === this.parts.highlight) this.engine.highlight = event.target.checked;
      });
      shadow.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button || button.disabled || !this.engine) return;
        if (button.dataset.side) this.engine["p" + button.closest(".player").dataset.player] = button.dataset.side;
        else if (button.classList.contains("reset")) this.engine.newGame();
        else if (button.classList.contains("undo")) this.engine.undo();
        else if (button.classList.contains("why")) {
          this.showWhy = !this.showWhy;
          this.render();
        }
      });
      this.draw();
    }

    /** Builds the bar's markup (again, when its words change). */
    draw() {
      const shadow = this.shadow;
      shadow.innerHTML = markup(this.labels);
      const row = (player) => {
        const el = shadow.querySelector(`.player[data-player="${player}"]`);
        return { orb: el.querySelector(".thinking-orb"), choices: [...el.querySelectorAll("button[data-side]")] };
      };
      this.parts = {
        undo: shadow.querySelector(".undo"),
        reset: shadow.querySelector(".reset"),
        players: shadow.querySelector(".players"),
        highlightRow: shadow.querySelector(".highlight"),
        highlight: shadow.querySelector(".highlight input"),
        why: shadow.querySelector(".why"),
        note: shadow.querySelector(".note"),
        rows: { 1: row(1), 2: row(2) },
      };
      this.render();
    }

    /** Follow this game (or none, with null). */
    connect(engine) {
      for (const stop of this.stop) stop();
      this.engine = engine || null;
      this.stop = engine
        ? [engine.on("change", () => this.render()), engine.on("thinking", () => this.thinking())]
        : [];
      this.render();
    }

    /** Shows the game as it stands. */
    render() {
      const { engine, parts } = this;
      parts.players.hidden = this.hidePlayers || (!!engine && engine.playAs === false);
      parts.highlightRow.hidden = this.hideHighlight;
      parts.undo.disabled = !engine || !engine.canUndo();
      parts.reset.disabled = !engine;
      parts.highlight.checked = engine ? engine.highlight : false;
      // With neither player on Manual there's no one to show the best move to.
      const unseen = !engine || (engine.isAi(1) && engine.isAi(2));
      const force = engine ? engine.forceHighlight : false;
      parts.highlight.disabled = unseen || !!force;
      // The reason is a tooltip too, but only the "?" works by tap and by keyboard.
      const reason = typeof force === "string" && !unseen && !this.hideHighlight ? force : "";
      parts.highlightRow.title = reason;
      parts.why.hidden = parts.why.disabled = !reason;
      parts.why.title = reason;
      parts.why.setAttribute("aria-expanded", String(this.showWhy));
      parts.note.hidden = !reason || !this.showWhy;
      parts.note.textContent = reason;
      for (const player of [1, 2]) {
        for (const button of parts.rows[player].choices) {
          button.disabled = !engine;
          button.setAttribute("aria-pressed", String(!!engine && button.dataset.side === engine["p" + player]));
        }
      }
      this.thinking();
    }

    /** Lights the orb of each player MinnieMax is thinking for. */
    thinking() {
      const { engine, parts } = this;
      for (const player of [1, 2])
        parts.rows[player].orb.classList.toggle("active", !!engine && engine.isThinking(player));
      this.host.setAttribute("aria-busy", String(!!engine && engine.isThinking()));
    }
  }

  const bars = new WeakMap(); // a plain element → its Bar

  /**
   * Draws the control bar for a game in an element. A <minnie-max-controls> follows the game; any
   * other element gets the bar in a shadow root of its own. `new MinnieMax({ el })` calls this.
   */
  function mount(engine, el) {
    if (!hasDom || !(el instanceof HTMLElement)) {
      throw new TypeError("MinnieMax: el must be an element on the page, such as <minnie-max-controls>.");
    }
    if (el.localName === "minnie-max-controls" && "engine" in el) {
      el.engine = engine;
      return;
    }
    let bar = bars.get(el);
    if (!bar) bars.set(el, (bar = new Bar(el, el.shadowRoot || el.attachShadow({ mode: "open" }))));
    bar.connect(engine);
  }

  // Node has no elements: there the class is never made into one.
  const ElementBase = hasDom ? HTMLElement : Object;

  /**
   * The control bar for a MinnieMax game: who plays each side, "Highlight best move", New Game and
   * Undo Move.
   *
   * @tag minnie-max-controls
   * @summary The control bar for a MinnieMax game.
   * @attr {string} sides - The two players' names, separated by a comma, in place of "P1,P2".
   * @attr {boolean} hide-players - Leaves out the rows that choose who plays each side.
   * @attr {boolean} hide-highlight - Leaves out the "Highlight best move" checkbox.
   * @csspart players - Both players' rows.
   * @csspart player - One player's row.
   * @csspart choice - Each choice in a row: Manual, Low, Mid and High.
   * @csspart manual - The Manual choice.
   * @csspart ai-label - The "AI" label over Low, Mid and High.
   * @csspart orb - A row's thinking orb.
   * @csspart highlight - The "Highlight best move" checkbox and its label.
   * @csspart why - The "?" beside the checkbox, when the game's forceHighlight is a sentence.
   * @csspart note - The sentence it opens.
   * @csspart button - New Game and Undo Move.
   * @cssprop --minniemax-accent - The thinking orb, the focus ring and the checkbox.
   * @cssprop --minniemax-ink - The chosen choice's text.
   * @cssprop --minniemax-text - Names, buttons and the checkbox's label.
   * @cssprop --minniemax-muted - The other choices' text and the "AI" label.
   * @cssprop --minniemax-line-strong - Outlines.
   * @cssprop --minniemax-surface - Buttons and the chosen choice.
   * @cssprop --minniemax-surface-2 - A button under the pointer.
   * @cssprop --minniemax-surface-3 - The track behind the choices, and a resting orb.
   * @cssprop --minniemax-radius - Corners.
   */
  class MinnieMaxControls extends ElementBase {
    static get observedAttributes() {
      return ["sides", "hide-players", "hide-highlight"];
    }

    constructor() {
      super();
      this._labels = {};
      this._bar = new Bar(this, this.attachShadow({ mode: "open" }));
    }

    attributeChangedCallback() {
      this._sync();
    }

    /**
     * The MinnieMax this bar controls. `new MinnieMax({ el: thisElement })` sets it; set it
     * yourself to point the bar at another game, or to null to disconnect it.
     * @type {object | null}
     */
    get engine() {
      return this._bar.engine;
    }

    set engine(engine) {
      if (engine !== null && !(engine instanceof MinnieMax)) {
        throw new TypeError("<minnie-max-controls>: engine must be a MinnieMax, or null.");
      }
      this._bar.connect(engine);
    }

    /**
     * The words on the bar. Set any of p1, p2, manual, ai, low, medium, high, highlight, why,
     * newGame and undo; the rest keep their defaults.
     * @type {Record<string, string>}
     */
    get labels() {
      return { ...this._bar.labels };
    }

    set labels(labels) {
      this._labels = { ...labels };
      this._sync();
    }

    _sync() {
      const bar = this._bar;
      const [p1, p2] = (this.getAttribute("sides") || "").split(",").map((name) => name.trim());
      const labels = { ...LABELS, ...(p1 ? { p1 } : null), ...(p2 ? { p2 } : null), ...this._labels };
      bar.hidePlayers = this.hasAttribute("hide-players");
      bar.hideHighlight = this.hasAttribute("hide-highlight");
      if (JSON.stringify(labels) !== JSON.stringify(bar.labels)) {
        bar.labels = labels;
        bar.draw();
      } else bar.render();
    }
  }

  /**
   * Runs a game from Playset's <ps-seats> element in place of the bar's rows: the seats show and
   * set who plays each side, and the orb of the side MinnieMax is thinking for turns. Returns a
   * function that disconnects them.
   */
  function bindSeats(engine, seats) {
    if (!(engine instanceof MinnieMax))
      throw new TypeError("MinnieMax.bindSeats: the first argument must be a MinnieMax.");
    if (!seats || typeof seats.thinking !== "function") {
      throw new TypeError(
        "MinnieMax.bindSeats: the second argument must be a <ps-seats> element (is playset.js loaded?).",
      );
    }
    const show = () => {
      seats.value = [engine.p1, engine.p2];
      const mover = engine.getState().player;
      seats.thinking(engine.isThinking(mover) ? mover - 1 : engine.isThinking(1) ? 0 : engine.isThinking(2) ? 1 : -1);
    };
    const pick = (event) => {
      if (event.target === seats && event.detail) engine["p" + (event.detail.side + 1)] = event.detail.value;
    };
    seats.addEventListener("change", pick);
    const stop = [engine.on("change", show), engine.on("thinking", show)];
    show();
    return () => {
      seats.removeEventListener("change", pick);
      for (const fn of stop) fn();
      seats.thinking(-1);
    };
  }

  /**
   * Runs the buttons a page has beside its board. Each is your own element, and any can be left out:
   *   MinnieMax.bindTools(minnie, {
   *     undo,      // goes back a step; off when there's nothing to undo
   *     turn,      // gives the turn to the other player, and says turnText(player) for that player
   *     edit,      // "Edit board", then "Done" while the board is being edited
   *     clear,     // shown only while editing: clears the draft with onClear(draft), then runs onDraft
   *     turnText: (player) => `${NAMES[player]}'s turn instead`,
   *     onDraft: () => render(),
   *   });
   * While MinnieMax is choosing its own move, turn and edit are off. More, all optional: canTurn() and
   * canEdit() turn those off at other times, and canFinish() turns Done off while the draft isn't a
   * board that could happen. Done always works when nothing was changed. onEdit() and onDone(draft)
   * start and finish the editing in place of startEditing() and stopEditing(), for a draft with a
   * shape of its own, and onTurn() hands over the turn in place of switchTurn(). editText and doneText
   * are the edit button's words. As Done it gets the class primaryClass ("ps-btn--primary", Playset's
   * main button, unless you say).
   *
   * They follow the game by themselves. Call show() after changing the draft, so canFinish() is asked
   * again. Returns { show(), stop() }: stop() disconnects them.
   */
  function bindTools(
    engine,
    {
      undo,
      turn,
      edit,
      clear,
      turnText = (player) => `P${player}'s turn instead`,
      editText = "Edit board",
      doneText = "Done",
      primaryClass = "ps-btn--primary",
      canTurn = () => true,
      canEdit = () => true,
      canFinish = () => true,
      onTurn = () => engine.switchTurn(),
      onEdit = () => engine.startEditing(),
      onDone = () => engine.stopEditing(),
      onClear = () => {},
      onDraft = () => {},
    } = {},
  ) {
    if (!(engine instanceof MinnieMax))
      throw new TypeError("MinnieMax.bindTools: the first argument must be a MinnieMax.");
    const show = () => {
      const editing = !!engine.editing;
      const { player } = engine.editing || engine.getState();
      const waiting = engine.isAiTurn();
      if (undo) undo.disabled = !engine.canUndo();
      if (turn) {
        turn.textContent = turnText(player === 1 ? 2 : 1);
        turn.disabled = waiting || !canTurn();
      }
      if (edit) {
        edit.textContent = editing ? doneText : editText;
        edit.disabled = editing ? engine.isEdited && !canFinish() : waiting || !canEdit();
        if (primaryClass) edit.classList.toggle(primaryClass, editing);
      }
      if (clear) clear.hidden = !editing;
    };
    const taps = [
      [undo, () => engine.undo()],
      [turn, () => onTurn()],
      [
        edit,
        () => {
          const draft = engine.editing;
          if (!draft) return onEdit();
          const turned = draft.player !== engine.getState().player;
          // Left alone, the game goes on as it was, even one that canFinish() would turn down, such as one that's over.
          if ((engine.isEdited || turned) && canFinish()) onDone(draft);
          else if (!engine.isEdited) engine.cancelEditing();
        },
      ],
      [
        clear,
        () => {
          if (!engine.editing) return;
          onClear(engine.editing);
          show();
          onDraft();
        },
      ],
    ].filter(([el]) => el);
    for (const [el, tap] of taps) el.addEventListener("click", tap);
    const off = engine.on("change", show);
    show();
    return {
      show,
      stop() {
        off();
        for (const [el, tap] of taps) el.removeEventListener("click", tap);
      },
    };
  }

  const plugin = {
    name: "minniemax-controls",
    version: VERSION,
    requires: ["minniemax"],
    install(Playset) {
      Playset.MinnieMaxControls = hasDom ? MinnieMaxControls : null;
    },
  };

  MinnieMax.mount = mount;
  MinnieMax.bindSeats = bindSeats;
  MinnieMax.bindTools = bindTools;
  if (hasDom && !customElements.get("minnie-max-controls"))
    customElements.define("minnie-max-controls", MinnieMaxControls);

  const element = hasDom ? MinnieMaxControls : null;
  const api = {
    version: VERSION,
    MinnieMaxControls: element,
    mount,
    bindSeats,
    bindTools,
    labels: { ...LABELS },
    plugin,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  MinnieMax.controls = api; // where minnie-max-controls.mjs finds it
  root.MinnieMaxControls = element;
  (root.PlaysetPlugins = root.PlaysetPlugins || []).push(plugin);
})(typeof globalThis !== "undefined" ? globalThis : this);
