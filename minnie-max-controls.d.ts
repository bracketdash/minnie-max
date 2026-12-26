// Type definitions for MinnieMax controls 7.3.0
// The <minnie-max-controls> element. Importing "minnie-max/controls" defines it.
import MinnieMax, { type Draft, type PlaysetPlugin, type Player } from "./minnie-max.js";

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

/** The buttons beside a board, and how they work. Each button is yours, and any can be left out. */
export interface ToolsOptions {
  undo?: HTMLButtonElement | null;
  /** Gives the turn to the other player. */
  turn?: HTMLButtonElement | null;
  /** Starts editing the board, then finishes. */
  edit?: HTMLButtonElement | null;
  /** Clears the board being edited. Hidden the rest of the time. */
  clear?: HTMLButtonElement | null;
  /** The turn button's words, for the player who would get the turn. "P2's turn instead" unless you say. */
  turnText?(player: Player): string;
  /** "Edit board" unless you say. */
  editText?: string;
  /** "Done" unless you say. */
  doneText?: string;
  /** A class for the edit button while it says Done: "ps-btn--primary" unless you say, "" for none. */
  primaryClass?: string;
  /** Can the turn be handed over now? It never can while MinnieMax is choosing its move. */
  canTurn?(): boolean;
  /** Can editing start now? It never can while MinnieMax is choosing its move. */
  canEdit?(): boolean;
  /** Is the draft a board that could happen? Not asked when nothing was changed. */
  canFinish?(): boolean;
  /** Hands over the turn, in place of minnie.switchTurn(). */
  onTurn?(): void;
  /** Starts editing, in place of minnie.startEditing(). */
  onEdit?(): void;
  /** Finishes a draft that was changed, in place of minnie.stopEditing(). */
  onDone?(draft: Draft<any>): void;
  /** Empties the draft. */
  onClear?(draft: Draft<any>): void;
  /** Draws the draft after it was cleared. */
  onDraft?(): void;
}

/**
 * Runs a page's own Undo, turn, Edit board and Clear buttons. They follow the game by themselves; call
 * show() after changing the draft. stop() disconnects them.
 */
export declare function bindTools(minnie: MinnieMax, options: ToolsOptions): { show(): void; stop(): void };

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
