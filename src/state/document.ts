import type { Drawing } from "../drawings/types";
import type { ChartState, IndicatorState } from "./types";

type Contents = Pick<ChartState, "drawings" | "indicators">;
type Slice = keyof Contents;
type List<S extends Slice> = Contents[S][string];

interface Edit {
  slice: Slice;
  key: string;
  before: List<Slice>;
  after: List<Slice>;
}

const HISTORY_LIMIT = 200;
const EMPTY: readonly never[] = [];
const id = (edit: { slice: Slice; key: string }) => `${edit.slice}:${edit.key}`;
const same = (a: List<Slice>, b: List<Slice>): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * The user's work on one chart: drawings and indicators per scope key, with undo. Lists are
 * immutable, so an undo step is just the list before and the list after.
 */
export class ChartDocument {
  #contents: Contents;
  #undo: Edit[][] = [];
  #redo: Edit[][] = [];
  /** Edits of the open transaction, by slice and key. */
  #open: Map<string, Edit> | null = null;
  /** Which lists are on screen. Undo leaves the others alone. */
  #active: Record<Slice, string>;
  readonly #changed: () => void;

  constructor(contents: Contents, active: Record<Slice, string>, changed: () => void) {
    this.#contents = contents;
    this.#active = active;
    this.#changed = changed;
  }

  get contents(): Contents {
    return this.#contents;
  }

  get drawings(): readonly Drawing[] {
    return this.#contents.drawings[this.#active.drawings] ?? EMPTY;
  }

  set drawings(next: readonly Drawing[]) {
    this.#edit("drawings", next);
  }

  get indicators(): readonly IndicatorState[] {
    return this.#contents.indicators[this.#active.indicators] ?? EMPTY;
  }

  set indicators(next: readonly IndicatorState[]) {
    this.#edit("indicators", next);
  }

  /** False when nothing was ever stored under the active indicator key. */
  get hasIndicatorSet(): boolean {
    return Object.hasOwn(this.#contents.indicators, this.#active.indicators);
  }

  /** Puts a list in place without an undo step. */
  seedIndicators(list: readonly IndicatorState[]): void {
    this.#write("indicators", this.#active.indicators, list);
  }

  /** Replaces everything, as when a saved state is opened. There is nothing to undo afterwards. */
  load(contents: Contents, active: Record<Slice, string>): void {
    this.#contents = contents;
    this.#active = active;
    this.#undo = [];
    this.#redo = [];
    this.#open = null;
    this.#changed();
  }

  activate(active: Record<Slice, string>): void {
    this.commit();
    this.#active = active;
    this.#changed();
  }

  /** Everything until `commit` becomes one undo step: a drag, or a visit to a settings dialog. */
  begin(): void {
    this.#open ??= new Map();
  }

  commit(): void {
    const edits = [...(this.#open?.values() ?? [])].filter(
      ({ before, after }) => !same(before, after),
    );
    this.#open = null;
    if (!edits.length) return;
    this.#record(edits);
    this.#changed();
  }

  /** Drops the open transaction and puts back what it changed. */
  cancel(): void {
    const edits = [...(this.#open?.values() ?? [])];
    this.#open = null;
    for (const edit of edits) this.#write(edit.slice, edit.key, edit.before);
    if (edits.length) this.#changed();
  }

  get canUndo(): boolean {
    return this.#next(this.#undo) >= 0;
  }

  get canRedo(): boolean {
    return this.#next(this.#redo) >= 0;
  }

  undo(): void {
    this.commit();
    this.#step(this.#undo, this.#redo, "before");
  }

  redo(): void {
    this.commit();
    this.#step(this.#redo, this.#undo, "after");
  }

  #edit(slice: Slice, next: List<Slice>): void {
    const key = this.#active[slice];
    const before = this.#contents[slice][key] ?? EMPTY;
    // Removing what is not there must not leave a step that undoes nothing.
    if (same(before, next)) return;
    const edit = { slice, key, before, after: next };
    this.#write(slice, key, next);
    if (this.#open) {
      const first = this.#open.get(id(edit));
      this.#open.set(id(edit), first ? { ...first, after: next } : edit);
    } else {
      this.#record([edit]);
    }
    this.#changed();
  }

  #record(edits: Edit[]): void {
    this.#undo = [...this.#undo, edits].slice(-HISTORY_LIMIT);
    this.#redo = [];
  }

  #write(slice: Slice, key: string, list: List<Slice>): void {
    this.#contents = {
      ...this.#contents,
      [slice]: { ...this.#contents[slice], [key]: list },
    };
  }

  /**
   * Latest step that only touches what is on screen. A step for another symbol is skipped, and so
   * is anything older that shares a list with it, because lists must be restored in order.
   */
  #next(stack: readonly Edit[][]): number {
    const skipped = new Set<string>();
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const step = stack[i]!;
      if (step.every((edit) => this.#active[edit.slice] === edit.key && !skipped.has(id(edit))))
        return i;
      for (const edit of step) skipped.add(id(edit));
    }
    return -1;
  }

  #step(from: Edit[][], to: Edit[][], side: "before" | "after"): void {
    const index = this.#next(from);
    if (index < 0) return;
    const [step] = from.splice(index, 1);
    for (const edit of step!) this.#write(edit.slice, edit.key, edit[side]);
    to.push(step!);
    this.#changed();
  }
}
