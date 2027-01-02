import type { Card } from "./types";

export type Score = number[];

export const HAND_NAMES = [
  "High card",
  "One pair",
  "Two pair",
  "Three of a kind",
  "Straight",
  "Flush",
  "Full house",
  "Four of a kind",
  "Straight flush",
] as const;

const SUITS = new Set(["S", "H", "D", "C"]);
const RANKS = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);

export function isValidCard(card: Card): boolean {
  return Number.isInteger(card.rank) && RANKS.has(card.rank) && SUITS.has(card.suit);
}

export function compareScore(a: Score, b: Score): number {
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return left - right;
  }
  return 0;
}

function rankFive(cards: Card[]): Score {
  if (cards.length !== 5) throw new Error("rankFive requires exactly five cards.");
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  const unique = [...new Set(ranks)];
  if (unique.includes(14)) unique.push(1);
  let straightHigh = 0;
  for (let index = 0; index <= unique.length - 5; index += 1) {
    if (unique[index]! - unique[index + 4]! === 4) {
      straightHigh = unique[index]!;
      break;
    }
  }

  const flush = cards.every((card) => card.suit === cards[0]!.suit);
  if (flush && straightHigh) return [8, straightHigh];
  if (groups[0]![1] === 4) return [7, groups[0]![0], groups[1]![0]];
  if (groups[0]![1] === 3 && groups[1]?.[1] === 2) return [6, groups[0]![0], groups[1]![0]];
  if (flush) return [5, ...ranks];
  if (straightHigh) return [4, straightHigh];
  if (groups[0]![1] === 3) {
    return [
      3,
      groups[0]![0],
      ...groups
        .filter((group) => group[1] === 1)
        .map((group) => group[0])
        .sort((a, b) => b - a),
    ];
  }

  const pairs = groups
    .filter((group) => group[1] === 2)
    .map((group) => group[0])
    .sort((a, b) => b - a);
  if (pairs.length >= 2) {
    const kicker = groups
      .filter((group) => group[1] === 1)
      .map((group) => group[0])
      .sort((a, b) => b - a)[0];
    return [2, pairs[0]!, pairs[1]!, kicker ?? 0];
  }
  if (pairs.length === 1) {
    return [
      1,
      pairs[0]!,
      ...groups
        .filter((group) => group[1] === 1)
        .map((group) => group[0])
        .sort((a, b) => b - a),
    ];
  }
  return [0, ...ranks];
}

export function evaluate(cards: Card[]): Score {
  if (cards.length < 5) {
    return [0, ...cards.map((card) => card.rank).sort((a, b) => b - a)];
  }
  let best: Score = [];
  for (let a = 0; a < cards.length - 4; a += 1) {
    for (let b = a + 1; b < cards.length - 3; b += 1) {
      for (let c = b + 1; c < cards.length - 2; c += 1) {
        for (let d = c + 1; d < cards.length - 1; d += 1) {
          for (let e = d + 1; e < cards.length; e += 1) {
            const score = rankFive([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
            if (best.length === 0 || compareScore(score, best) > 0) best = score;
          }
        }
      }
    }
  }
  return best;
}

export function handName(cards: Card[]): string {
  if (cards.length < 2) return "Waiting for cards";
  const score = evaluate(cards);
  if (score[0] === 8 && score[1] === 14) return "Royal flush";
  return HAND_NAMES[score[0] ?? 0] ?? "High card";
}
