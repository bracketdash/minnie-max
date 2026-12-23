import type { DefineComponent } from "vue";

type MinnieMaxControlsProps = {
  /** The two players' names, separated by a comma, in place of "P1,P2". */
  sides?: string;
  /** Leaves out the rows that choose who plays each side. */
  "hide-players"?: boolean;
  /** Leaves out the "Highlight best move" checkbox. */
  "hide-highlight"?: boolean;
  /** The MinnieMax this bar controls. `new MinnieMax({ el: thisElement })` sets it; set it
yourself to point the bar at another game, or to null to disconnect it. */
  engine?: object | null;
  /** The words on the bar. Set any of p1, p2, manual, ai, low, medium, high, highlight, why,
newGame and undo; the rest keep their defaults. */
  labels?: Record<string, string>;
};

export type CustomElements = {
  /**
   * The control bar for a MinnieMax game.
   * ---
   *
   *
   * ### **CSS Properties:**
   *  - **--minniemax-accent** - The thinking orb, the focus ring and the checkbox. _(default: undefined)_
   * - **--minniemax-ink** - The chosen choice's text. _(default: undefined)_
   * - **--minniemax-text** - Names, buttons and the checkbox's label. _(default: undefined)_
   * - **--minniemax-muted** - The other choices' text and the "AI" label. _(default: undefined)_
   * - **--minniemax-line-strong** - Outlines. _(default: undefined)_
   * - **--minniemax-surface** - Buttons and the chosen choice. _(default: undefined)_
   * - **--minniemax-surface-2** - A button under the pointer. _(default: undefined)_
   * - **--minniemax-surface-3** - The track behind the choices, and a resting orb. _(default: undefined)_
   * - **--minniemax-radius** - Corners. _(default: undefined)_
   *
   * ### **CSS Parts:**
   *  - **players** - Both players' rows.
   * - **player** - One player's row.
   * - **choice** - Each choice in a row: Manual, Low, Mid and High.
   * - **manual** - The Manual choice.
   * - **ai-label** - The "AI" label over Low, Mid and High.
   * - **orb** - A row's thinking orb.
   * - **highlight** - The "Highlight best move" checkbox and its label.
   * - **why** - The "?" beside the checkbox, when the game's forceHighlight is a sentence.
   * - **note** - The sentence it opens.
   * - **button** - New Game and Undo Move.
   */
  "minnie-max-controls": DefineComponent<MinnieMaxControlsProps>;
};

declare module "vue" {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  interface GlobalComponents extends CustomElements {}
}

declare global {
  namespace JSX {
    // eslint-disable-next-line @typescript-eslint/no-empty-interface
    interface IntrinsicElements extends CustomElements {}
  }
}
