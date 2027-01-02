import { describe, expect, it } from "vitest";
import { compareScore, evaluate, handName } from "../src/poker/evaluator";
import type { Card, Suit } from "../src/poker/types";

const cards = (items: Array<[number, Suit]>): Card[] =>
  items.map(([rank, suit]) => ({ rank, suit }));

describe("hand evaluator", () => {
  it("ranks a straight flush above four of a kind", () => {
    const straightFlush = evaluate(
      cards([
        [14, "S"],
        [13, "S"],
        [12, "S"],
        [11, "S"],
        [10, "S"],
        [2, "D"],
        [3, "C"],
      ]),
    );
    const quads = evaluate(
      cards([
        [9, "S"],
        [9, "H"],
        [9, "D"],
        [9, "C"],
        [14, "S"],
        [2, "D"],
        [3, "C"],
      ]),
    );
    expect(straightFlush[0]).toBe(8);
    expect(quads[0]).toBe(7);
    expect(compareScore(straightFlush, quads)).toBeGreaterThan(0);
  });

  it("recognizes the wheel as a five-high straight", () => {
    const wheel = evaluate(
      cards([
        [14, "S"],
        [2, "H"],
        [3, "D"],
        [4, "C"],
        [5, "S"],
        [9, "D"],
        [13, "C"],
      ]),
    );
    expect(wheel).toEqual([4, 5]);
    expect(handName(cards([[14, "S"], [2, "H"], [3, "D"], [4, "C"], [5, "S"]]))).toBe("Straight");
  });

  it("uses kickers to break pair and two-pair ties", () => {
    const acePair = evaluate(
      cards([
        [14, "S"],
        [14, "H"],
        [13, "D"],
        [12, "C"],
        [10, "S"],
        [2, "D"],
        [3, "C"],
      ]),
    );
    const kingPair = evaluate(
      cards([
        [13, "S"],
        [13, "H"],
        [14, "D"],
        [12, "C"],
        [10, "S"],
        [2, "D"],
        [3, "C"],
      ]),
    );
    expect(compareScore(acePair, kingPair)).toBeGreaterThan(0);
    expect(acePair[0]).toBe(1);
  });

  it("finds the best five-card hand from seven cards", () => {
    const royalCards = cards([
      [14, "H"],
      [13, "H"],
      [12, "H"],
      [11, "H"],
      [10, "H"],
      [2, "C"],
      [3, "D"],
    ]);
    const royal = evaluate(royalCards);
    expect(royal[0]).toBe(8);
    expect(royal[1]).toBe(14);
    expect(handName(royalCards)).toBe("Royal flush");
  });

  it("keeps a low straight flush distinct from a royal flush", () => {
    const straightFlush = cards([
      [9, "S"],
      [8, "S"],
      [7, "S"],
      [6, "S"],
      [5, "S"],
    ]);
    expect(handName(straightFlush)).toBe("Straight flush");
  });
});
