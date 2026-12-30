import { describe, expect, it } from "vitest";
import type { Drawing } from "../src/drawings/types";
import { ChartDocument } from "../src/state/document";
import type { IndicatorState } from "../src/state/types";

const drawing = (id: string): Drawing => ({
  id,
  type: "trendLine",
  pane: "main",
  points: [],
  style: {},
  locked: false,
  hidden: false,
});
const indicator = (id: string): IndicatorState => ({
  id,
  type: "ema",
  params: {},
  styles: {},
  visible: true,
  pane: "main",
  timeframe: null,
});

const BTC = { drawings: "BTC", indicators: "" };
const ETH = { drawings: "ETH", indicators: "" };

const create = () => {
  const document = new ChartDocument({ drawings: {}, indicators: {} }, BTC, () => {});
  return {
    document,
    draw: (id: string) => void (document.drawings = [...document.drawings, drawing(id)]),
    indicate: (id: string) => void (document.indicators = [...document.indicators, indicator(id)]),
    drawn: () => document.drawings.map(({ id }) => id).join(""),
    indicated: () => document.indicators.map(({ id }) => id).join(""),
  };
};

describe("undo and redo", () => {
  it("walks back and forward one edit at a time", () => {
    const { document, draw, drawn } = create();
    draw("a");
    draw("b");
    document.undo();
    expect(drawn()).toBe("a");
    document.undo();
    expect(drawn()).toBe("");
    expect(document.canUndo).toBe(false);
    document.redo();
    document.redo();
    expect(drawn()).toBe("ab");
    expect(document.canRedo).toBe(false);
  });

  it("forgets what was undone once something else is edited", () => {
    const { document, draw, drawn } = create();
    draw("a");
    document.undo();
    draw("b");
    expect(document.canRedo).toBe(false);
    document.redo();
    expect(drawn()).toBe("b");
  });

  it("leaves no step for removing something that is not there", () => {
    const { document, draw, drawn } = create();
    draw("a");
    document.drawings = document.drawings.filter(({ id }) => id !== "missing");
    document.undo();
    expect(drawn()).toBe("");
  });

  it("goes back 200 steps", () => {
    const { document, draw } = create();
    for (let i = 0; i < 205; i += 1) draw(".");
    for (let i = 0; i < 300; i += 1) document.undo();
    expect(document.drawings).toHaveLength(5);
  });

  it("has nothing to undo after a saved state was opened", () => {
    const { document, draw, drawn } = create();
    draw("a");
    document.load({ drawings: { BTC: [drawing("x")] }, indicators: {} }, BTC);
    expect(document.canUndo).toBe(false);
    document.undo();
    expect(drawn()).toBe("x");
  });
});

describe("grouped edits", () => {
  it("are one step", () => {
    const { document, draw, indicate, drawn, indicated } = create();
    draw("a");
    document.begin();
    draw("b");
    indicate("i");
    draw("c");
    document.commit();
    document.undo();
    expect([drawn(), indicated()]).toEqual(["a", ""]);
    document.redo();
    expect([drawn(), indicated()]).toEqual(["abc", "i"]);
  });

  it("can be dropped, which keeps what can be redone", () => {
    const { document, draw, drawn } = create();
    draw("a");
    draw("b");
    document.undo();
    document.begin();
    draw("c");
    document.cancel();
    expect(drawn()).toBe("a");
    document.redo();
    expect(drawn()).toBe("ab");
  });

  it("leave no step when nothing changed", () => {
    const { document } = create();
    document.begin();
    document.commit();
    expect(document.canUndo).toBe(false);
  });

  it("end when the chart moves to another market", () => {
    const { document, draw, drawn } = create();
    document.begin();
    draw("a");
    document.activate(ETH);
    draw("e");
    document.undo();
    expect(drawn()).toBe("");
    document.activate(BTC);
    expect(drawn()).toBe("a");
    document.undo();
    expect(drawn()).toBe("");
  });
});

describe("undo across markets", () => {
  it("never changes drawings of a symbol that is not on screen", () => {
    const { document, draw, drawn } = create();
    draw("a");
    document.activate(ETH);
    expect(document.canUndo).toBe(false);
    draw("e");
    document.activate(BTC);
    document.undo();
    expect(drawn()).toBe("");
    document.activate(ETH);
    expect(drawn()).toBe("e");
  });

  it("does not reach past a skipped step that changed the same list", () => {
    const { document, draw, indicate, drawn, indicated } = create();
    indicate("i");
    document.begin();
    draw("a");
    indicate("j");
    document.commit();
    document.activate(ETH);
    // The step that added "j" also drew on BTC. Undoing the one before it would lose "j".
    expect(document.canUndo).toBe(false);
    document.undo();
    expect(indicated()).toBe("ij");
    document.activate(BTC);
    document.undo();
    expect([drawn(), indicated()]).toEqual(["", "i"]);
  });
});
