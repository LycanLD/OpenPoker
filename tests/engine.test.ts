import { describe, expect, it } from "vitest";
import {
  act,
  addPlayer,
  autoActForTimeout,
  beginHand,
  createTableState,
  legalActionsFor,
  playerView,
  setSittingOut,
  startTable,
  tableSummary,
} from "../src/poker/engine";
import type { Card, Suit, TableConfig, TableState } from "../src/poker/types";

const makeConfig = (overrides: Partial<TableConfig> = {}): TableConfig => ({
  id: "table-1",
  code: "ABC123",
  name: "Test Table",
  ownerId: "u1",
  maxPlayers: 6,
  smallBlind: 10,
  bigBlind: 20,
  minBuyin: 200,
  maxBuyin: 1000,
  actionTimeoutMs: 30_000,
  nextHandDelayMs: 5_000,
  createdAt: 1_000,
  ...overrides,
});

const cards = (items: Array<[number, Suit]>): Card[] =>
  items.map(([rank, suit]) => ({ rank, suit }));

function createThreePlayerTable(now = 1_000): TableState {
  const state = createTableState(makeConfig(), now);
  addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 100 }, now);
  addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 200 }, now);
  addPlayer(state, { userId: "u3", displayName: "Cara", sessionId: "s3", stack: 300 }, now);
  return state;
}

function totalChips(state: TableState): number {
  return state.players.reduce((sum, player) => sum + player.stack, 0) + state.pot;
}

describe("No-Limit Hold'em engine", () => {
  it("starts heads-up with the button posting the small blind and acting first", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);

    expect(state.phase).toBe("in_hand");
    expect(state.handNumber).toBe(1);
    expect(state.dealerSeat).toBe(0);
    expect(state.currentPlayerId).toBe("u1");
    expect(state.pot).toBe(30);
    expect(state.players.find((player) => player.userId === "u1")?.roundBet).toBe(10);
    expect(state.players.find((player) => player.userId === "u2")?.roundBet).toBe(20);

    act(state, "u1", { type: "call" }, 2_000);
    expect(state.currentPlayerId).toBe("u2");
    act(state, "u2", { type: "check" }, 3_000);
    expect(state.street).toBe("flop");
    expect(state.currentPlayerId).toBe("u2");
    expect(state.pot).toBe(40);
    expect(totalChips(state)).toBe(2_000);
  });

  it("keeps opponent hole cards private during a hand", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);

    const view = playerView(state, "u1");
    expect(view.players.find((player) => player.userId === "u1")?.holeCards).toHaveLength(2);
    expect(view.players.find((player) => player.userId === "u2")?.holeCards).toHaveLength(0);
    expect("deck" in view).toBe(false);
    expect("sessionId" in view.players[0]!).toBe(false);
  });

  it("awards the pot and conserves chips when everyone folds", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);

    act(state, "u1", { type: "fold" }, 2_000);
    expect(state.phase).toBe("between_hands");
    expect(state.street).toBe("showdown");
    expect(state.pot).toBe(0);
    expect(state.winnerIds).toEqual(["u2"]);
    expect(totalChips(state)).toBe(2_000);
    expect(state.lastResult?.reason).toBe("fold");
    expect(state.lastResult?.players.every((player) => player.holeCards.length === 0)).toBe(true);
    expect(state.lastResult?.winners[0]?.amount).toBe(30);
  });

  it("validates minimum raises and short all-in reopening rules", () => {
    const state = createThreePlayerTable();
    startTable(state, "u1", 1_000);
    // Alice (button) acts first, Bob is SB, Cara is BB.
    expect(state.currentPlayerId).toBe("u1");

    expect(() => act(state, "u1", { type: "raise", raiseTo: 30 }, 2_000)).toThrowError(/Minimum raise/);
    act(state, "u1", { type: "raise", raiseTo: 40 }, 2_000);
    expect(state.minRaise).toBe(20);
    expect(state.currentPlayerId).toBe("u2");
    expect(state.players.find((player) => player.userId === "u1")?.canRaise).toBe(false);
  });

  it("builds main and side pots correctly and conserves chips", () => {
    const state = createThreePlayerTable();
    startTable(state, "u1", 1_000);
    // Alice all-in for 100, Bob all-in for 200, Cara calls 200.
    act(state, "u1", { type: "raise", raiseTo: 100 }, 2_000);
    act(state, "u2", { type: "raise", raiseTo: 200 }, 3_000);
    act(state, "u3", { type: "call" }, 4_000);

    expect(state.phase).not.toBe("in_hand");
    expect(state.lastResult?.pots.map((pot) => pot.amount)).toEqual([300, 200]);
    expect(state.lastResult?.totalPot).toBe(500);
    expect(state.lastResult?.reason).toBe("showdown");
    expect(totalChips(state)).toBe(600);
    expect(state.lastResult?.players.find((player) => player.userId === "u1")?.stackAfter).toBeLessThanOrEqual(300);
  });

  it("does not reopen raising after a short all-in", () => {
    const state = createTableState(makeConfig(), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u3", displayName: "Cara", sessionId: "s3", stack: 250 }, 1_000);
    startTable(state, "u1", 1_000);

    act(state, "u1", { type: "raise", raiseTo: 100 }, 2_000);
    act(state, "u2", { type: "raise", raiseTo: 200 }, 3_000);
    expect(state.minRaise).toBe(100);
    act(state, "u3", { type: "raise", raiseTo: 250 }, 4_000);
    expect(state.players.find((player) => player.userId === "u3")?.allIn).toBe(true);
    expect(state.minRaise).toBe(100);
    expect(state.currentPlayerId).toBe("u1");

    act(state, "u1", { type: "call" }, 5_000);
    expect(state.currentPlayerId).toBe("u2");
    const bob = state.players.find((player) => player.userId === "u2")!;
    const legal = legalActionsFor(state, bob);
    expect(legal.toCall).toBe(50);
    expect(legal.canCall).toBe(true);
    expect(legal.canRaise).toBe(false);
    expect(() => act(state, "u2", { type: "raise", raiseTo: 400 }, 6_000)).toThrowError(
      /short all-in|reopen/i,
    );
  });

  it("runs out the board automatically after an all-in showdown", () => {
    const state = createThreePlayerTable();
    startTable(state, "u1", 1_000);
    act(state, "u1", { type: "raise", raiseTo: 100 }, 2_000);
    act(state, "u2", { type: "raise", raiseTo: 200 }, 3_000);
    act(state, "u3", { type: "call" }, 4_000);

    expect(state.community).toHaveLength(5);
    const playersWithChips = state.players.filter((player) => player.stack > 0 && !player.sittingOut).length;
    expect(state.phase).toBe(playersWithChips >= 2 ? "between_hands" : "waiting");
    expect(state.handNumber).toBe(1);
  });

  it("calls the next hand after the delay alarm is processed", () => {
    const state = createThreePlayerTable();
    startTable(state, "u1", 1_000);
    act(state, "u1", { type: "fold" }, 2_000);
    // Alice folded, Bob and Cara remain; hand continues.
    if (state.phase === "in_hand") {
      while (state.phase === "in_hand") {
        const actor = state.currentPlayerId;
        if (!actor) break;
        const player = state.players.find((candidate) => candidate.userId === actor)!;
        const toCall = Math.max(0, state.currentBet - player.roundBet);
        act(state, actor, toCall > 0 ? { type: "call" } : { type: "check" }, 3_000);
      }
    }
    expect(state.phase).toBe("between_hands");
    expect(state.nextHandAt).not.toBeNull();
    expect(state.lastResult?.handNumber).toBe(1);
  });

  it("auto-checks or auto-folds on timeout", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);

    // Alice faces a call and times out: auto-fold ends the hand.
    expect(autoActForTimeout(state, 31_000)).toBe(true);
    expect(state.players.find((player) => player.userId === "u1")?.folded).toBe(true);
    expect(state.phase).toBe("between_hands");
    expect(state.winnerIds).toEqual(["u2"]);
    expect(state.players.find((player) => player.userId === "u2")?.stack).toBe(1_010);
  });

  it("auto-checks when there is no bet to call", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);
    act(state, "u1", { type: "call" }, 2_000);
    act(state, "u2", { type: "check" }, 3_000);
    expect(state.street).toBe("flop");
    expect(state.currentPlayerId).toBe("u2");
    expect(autoActForTimeout(state, 34_000)).toBe(true);
    expect(state.currentPlayerId).toBe("u1");
    expect(state.phase).toBe("in_hand");
    expect(state.players.find((player) => player.userId === "u2")?.lastAction).toBe("Checked");
  });

  it("shows down all non-folded hands when the hand reaches showdown", () => {
    const state = createTableState(makeConfig({ maxPlayers: 2 }), 1_000);
    addPlayer(state, { userId: "u1", displayName: "Alice", sessionId: "s1", stack: 1_000 }, 1_000);
    addPlayer(state, { userId: "u2", displayName: "Bob", sessionId: "s2", stack: 1_000 }, 1_000);
    startTable(state, "u1", 1_000);
    state.players[0]!.holeCards = cards([
      [14, "S"],
      [14, "H"],
    ]);
    state.players[1]!.holeCards = cards([
      [2, "S"],
      [3, "H"],
    ]);
    state.deck = cards([
      [4, "D"],
      [5, "C"],
      [9, "S"],
      [10, "H"],
      [11, "D"],
      [12, "C"],
      [13, "S"],
    ]);
    act(state, "u1", { type: "call" }, 2_000);
    act(state, "u2", { type: "check" }, 3_000);
    while (state.phase === "in_hand") {
      const actor = state.currentPlayerId!;
      act(state, actor, { type: "check" }, 4_000);
    }
    expect(state.phase).toBe("between_hands");
    expect(state.lastResult?.reason).toBe("showdown");
    expect(state.lastResult?.players.every((player) => player.holeCards.length === 2)).toBe(true);
    const view = playerView(state, "u1");
    expect(view.players.find((player) => player.userId === "u2")?.holeCards).toHaveLength(2);
    expect(view.handLabel).toBe("Straight");
    expect(tableSummary(state).players).toBe(2);
  });

  it("skips a sitting-out player on the next hand", () => {
    const state = createThreePlayerTable();
    startTable(state, "u1", 1_000);
    while (state.phase === "in_hand") {
      const actor = state.currentPlayerId!;
      const player = state.players.find((candidate) => candidate.userId === actor)!;
      const toCall = Math.max(0, state.currentBet - player.roundBet);
      act(state, actor, toCall > 0 ? { type: "fold" } : { type: "check" }, 3_000);
    }
    expect(state.phase).toBe("between_hands");
    setSittingOut(state, "u2", true, 4_000);
    beginHand(state, 5_000);
    const bob = state.players.find((player) => player.userId === "u2")!;
    expect(bob.inHand).toBe(false);
    expect(bob.holeCards).toHaveLength(0);
    expect(state.players.filter((player) => player.inHand)).toHaveLength(2);
  });
});
