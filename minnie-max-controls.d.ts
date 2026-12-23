// Type definitions for MinnieMax controls 7.1.0
// The <minnie-max-controls> element. Importing "minnie-max/controls" defines it.
import MinnieMax, { type PlaysetPlugin } from "./minnie-max.js";

/** The words on the bar. */
export interface Labels {
  p1: string;
  p2: string;
  manual: string;
  ai: string;
  low: string;
  medium: string;
  high: string;
  highlight: string;
  /** What a screen reader calls the "?" beside the checkbox, when forceHighlight is a sentence. */
  why: string;
  newGame: string;
  undo: string;
}

/**
 * The control bar for a MinnieMax game: who plays each side, "Highlight best move", New Game and
 * Undo Move. Attributes: sides ("Red,Blue"), hide-players, hide-highlight.
 */
export declare class MinnieMaxControls extends HTMLElement {
  /** The MinnieMax this bar controls, or null. `new MinnieMax({ el })` sets it. */
  engine: MinnieMax | null;
  /** The words on the bar. Set any; the rest keep their defaults. */
  get labels(): Labels;
  set labels(labels: Partial<Labels>);
}

/** Draws the control bar for a game in an element (what `new MinnieMax({ el })` calls). */
export declare function mount(minnie: MinnieMax, el: Element): void;

/** A Playset <ps-seats> element, as far as bindSeats needs it. */
export interface SeatsElement extends HTMLElement {
  value: string[];
  thinking(side: number): void;
}

/**
 * Runs a game from Playset's <ps-seats> in place of the bar's rows. Returns a function that
 * disconnects them.
 */
export declare function bindSeats(minnie: MinnieMax, seats: SeatsElement): () => void;

/** The bar as a Playset plugin: it needs the "minniemax" plugin, and adds Playset.MinnieMaxControls. */
export declare const plugin: PlaysetPlugin;
export declare const version: string;
export declare const labels: Labels;

export default MinnieMaxControls;

declare global {
  interface HTMLElementTagNameMap {
    "minnie-max-controls": MinnieMaxControls;
  }
  interface Window {
    MinnieMaxControls: typeof MinnieMaxControls;
  }
}
