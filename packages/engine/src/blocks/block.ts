/**
 * Calculation blocks: the part of a component that cannot be written as a composition, such as placing a tree or
 * scaling a chart. A component card picks one with { "type": "draw", "block": "tree" } and configures it.
 */
import type { Block, LayoutContext, OptionValues } from '../layout/context.js';

export interface BlockInput {
  /** Props of the component, already validated against its card. */
  props: Record<string, unknown>;
  /** Address of something inside the props, such as "steps.2.title". */
  pathOf: (path: string) => string;
  /** What the card fixed for this use of the block. */
  settings: Record<string, unknown>;
  style: OptionValues;
}

export interface CalculationBlock {
  /** One line for whoever writes cards. */
  about: string;
  /** Props the block reads. */
  reads: readonly string[];
  /** True when the design depends on the available height. */
  adapts?: boolean;
  measure: (input: BlockInput, ctx: LayoutContext, width: number) => Block | null;
}
