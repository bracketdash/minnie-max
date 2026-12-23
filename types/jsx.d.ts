/**
 * This type can be used to create scoped tags for your components.
 *
 * Usage:
 *
 * ```ts
 * import type { ScopedElements } from "path/to/library/jsx-integration";
 *
 * declare module "my-library" {
 *   namespace JSX {
 *     interface IntrinsicElements
 *       extends ScopedElements<'test-', ''> {}
 *   }
 * }
 * ```
 *
 */
export type ScopedElements<Prefix extends string = "", Suffix extends string = ""> = {
  [Key in keyof CustomElements as `${Prefix}${Key}${Suffix}`]: CustomElements[Key];
};

type BaseProps = {
  /** Content added between the opening and closing tags of the element */
  children?: any;
  /** Used for declaratively styling one or more elements using CSS (Cascading Stylesheets) */
  class?: string;
  /** Used for declaratively styling one or more elements using CSS (Cascading Stylesheets) */
  className?: string;
  /** Takes an object where the key is the class name(s) and the value is a boolean expression. When true, the class is applied, and when false, it is removed. */
  classList?: Record<string, boolean | undefined>;
  /** Specifies the text direction of the element. */
  dir?: "ltr" | "rtl";
  /** Contains a space-separated list of the part names of the element that should be exposed on the host element. */
  exportparts?: string;
  /** For <label> and <output>, lets you associate the label with some control. */
  htmlFor?: string;
  /** Specifies whether the element should be hidden. */
  hidden?: boolean | string;
  /** A unique identifier for the element. */
  id?: string;
  /** Keys tell React which array item each component corresponds to */
  key?: string | number;
  /** Specifies the language of the element. */
  lang?: string;
  /** Contains a space-separated list of the part names of the element. Part names allows CSS to select and style specific elements in a shadow tree via the ::part pseudo-element. */
  part?: string;
  /** Use the ref attribute with a variable to assign a DOM element to the variable once the element is rendered. */
  ref?: unknown | ((e: unknown) => void);
  /** Adds a reference for a custom element slot */
  slot?: string;
  /** Prop for setting inline styles */
  style?: Record<string, string | number>;
  /** Overrides the default Tab button behavior. Avoid using values other than -1 and 0. */
  tabIndex?: number;
  /** Specifies the tooltip text for the element. */
  title?: string;
  /** Passing 'no' excludes the element content from being translated. */
  translate?: "yes" | "no";
};

type BaseEvents = {};

export type MinnieMaxControlsProps = {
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
  "minnie-max-controls": Partial<MinnieMaxControlsProps & BaseProps & BaseEvents>;
};
