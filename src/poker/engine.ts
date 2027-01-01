import { compareScore, evaluate, handName, type Score } from "./evaluator";
import type {
  Card,
  HandPlayerResult,
  HandResult,
  HandWinner,
  LegalActions,
  Player,
  PlayerAction,
  PlayerView,
  PotAward,
  PublicPlayer,
  Street,
  TableConfig,
  TableState,
  TableSummary,
} from "./types";

export class PokerError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PokerError";
    this.code = code;
  }
}

type AddPlayerInput = {
  userId: string;
  displayName: string;
  sessionId: string;
  stack: number;
  seat?: number;
};

export type JoinResult =
  | { ok: true; seat: number; stack: number; alreadySeated: boolean }
  | { ok: false; code: string; message: string };

export type CashoutResult =
  | { ok: true; sessionId: string; userId: string; amount: number }
  | { ok: false; code: string; message: string };


function randomIndex(max: number): number {
  if (!Number.isInteger(max) || max <= 0) throw new Error("randomIndex requires a positive integer.");
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0]! >= limit);
  return buffer[0]! % max;
}

export function makeDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of ["S", "H", "D", "C"] as const) {
    for (let rank = 2; rank <= 14; rank += 1) deck.push({ rank, suit });
  }
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1);
    const current = deck[index]!;
    deck[index] = deck[swap]!;
    deck[swap] = current;
  }
  return deck;
}

function touch(state: TableState, now: number): void {
  state.updatedAt = now;
  state.version += 1;
}

function seatDistance(fromSeat: number, seat: number, maxPlayers: number): number {
  const distance = (seat - fromSeat + maxPlayers) % maxPlayers;
  return distance === 0 ? maxPlayers : distance;
}

function orderedAfterSeat(
  state: TableState,
  fromSeat: number,
  predicate: (player: Player) => boolean,
): Player[] {
  return state.players
    .filter(predicate)
    .sort(
      (a, b) =>
        seatDistance(fromSeat, a.seat, state.config.maxPlayers) -
        seatDistance(fromSeat, b.seat, state.config.maxPlayers),
    );
}

function nextAfter(
  state: TableState,
  fromSeat: number,
  predicate: (player: Player) => boolean,
): Player | null {
  return orderedAfterSeat(state, fromSeat, predicate)[0] ?? null;
}

function eligiblePlayers(state: TableState): Player[] {
  return state.players.filter((player) => player.stack > 0 && !player.sittingOut);
}

function actionablePlayers(state: TableState): Player[] {
  return state.players.filter(
    (player) => player.inHand && !player.folded && !player.allIn && player.stack > 0,
  );
}

function playersStillIn(state: TableState): Player[] {
  return state.players.filter((player) => player.inHand && !player.folded);
}

function takeChips(state: TableState, player: Player, amount: number): number {
  const paid = Math.max(0, Math.min(Math.floor(amount), player.stack));
  player.stack -= paid;
  player.roundBet += paid;
  player.contributed += paid;
  state.pot += paid;
  if (player.stack === 0) player.allIn = true;
  return paid;
}

function dealCard(state: TableState): Card {
  const card = state.deck.pop();
  if (!card) throw new PokerError("DECK_EXHAUSTED", "The deck ran out of cards.");
  return card;
}

export function createTableState(config: TableConfig, now: number): TableState {
  return {
    config,
    phase: "waiting",
    started: false,
    players: [],
    handNumber: 0,
    dealerSeat: -1,
    street: null,
    deck: [],
    community: [],
    pot: 0,
    currentBet: 0,
    minRaise: config.bigBlind,
    currentPlayerId: null,
    actionDeadline: null,
    nextHandAt: null,
    winnerIds: [],
    lastResult: null,
    notice: "Table created. Waiting for players.",
    createdAt: now,
    updatedAt: now,
    version: 0,
  };
}

export function addPlayer(state: TableState, input: AddPlayerInput, now: number): JoinResult {
  if (state.phase === "closed") {
    return { ok: false, code: "TABLE_CLOSED", message: "This table is closed." };
  }
  const existingSession = state.players.find((player) => player.sessionId === input.sessionId);
  if (existingSession) {
    return { ok: true, seat: existingSession.seat, stack: existingSession.stack, alreadySeated: true };
  }
  if (state.players.some((player) => player.userId === input.userId)) {
    return { ok: false, code: "ALREADY_SEATED", message: "You already have a seat at this table." };
  }
  if (state.players.length >= state.config.maxPlayers) {
    return { ok: false, code: "TABLE_FULL", message: "This table is full." };
  }

  let seat = input.seat;
  if (seat !== undefined) {
    if (!Number.isInteger(seat) || seat < 0 || seat >= state.config.maxPlayers) {
      return { ok: false, code: "INVALID_SEAT", message: "That seat does not exist." };
    }
    if (state.players.some((player) => player.seat === seat)) {
      return { ok: false, code: "SEAT_TAKEN", message: "That seat is already taken." };
    }
  } else {
    const occupied = new Set(state.players.map((player) => player.seat));
    for (let candidate = 0; candidate < state.config.maxPlayers; candidate += 1) {
      if (!occupied.has(candidate)) {
        seat = candidate;
        break;
      }
    }
  }
  if (seat === undefined) {
    return { ok: false, code: "TABLE_FULL", message: "This table is full." };
  }

  const player: Player = {
    userId: input.userId,
    displayName: input.displayName,
    seat,
    sessionId: input.sessionId,
    stack: input.stack,
    connected: false,
    sittingOut: false,
    inHand: false,
    folded: false,
    allIn: false,
    acted: false,
    canRaise: false,
    roundBet: 0,
    contributed: 0,
    holeCards: [],
    lastAction: "Waiting",
  };
  state.players.push(player);
  state.players.sort((a, b) => a.seat - b.seat);
  state.notice = `${input.displayName} took seat ${seat + 1}.`;
  touch(state, now);
  return { ok: true, seat, stack: input.stack, alreadySeated: false };
}

export function removePlayerBySession(
  state: TableState,
  sessionId: string,
  now: number,
): Player | null {
  if (state.phase === "in_hand") {
    throw new PokerError("HAND_IN_PROGRESS", "Finish the current hand before leaving the table.");
  }
  const index = state.players.findIndex((player) => player.sessionId === sessionId);
  if (index < 0) return null;
  const [player] = state.players.splice(index, 1);
  if (!player) return null;

  if (state.phase === "between_hands" && eligiblePlayers(state).length < 2) {
    state.phase = "waiting";
    state.nextHandAt = null;
  }
  if (state.players.length === 0 && state.phase !== "closed") {
    state.phase = "waiting";
    state.nextHandAt = null;
    state.currentPlayerId = null;
    state.actionDeadline = null;
  }
  state.notice = `${player.displayName} left the table with ${player.stack} chips.`;
  touch(state, now);
  return player;
}

export function setSittingOut(
  state: TableState,
  userId: string,
  sittingOut: boolean,
  now: number,
): void {
  const player = state.players.find((candidate) => candidate.userId === userId);
  if (!player) throw new PokerError("PLAYER_NOT_FOUND", "Player is not seated at this table.");
  if (player.sittingOut === sittingOut) return;
  player.sittingOut = sittingOut;
  player.lastAction = sittingOut ? "Sitting out" : "Sitting in";
  state.notice = `${player.displayName} is ${sittingOut ? "sitting out" : "back in"}.`;
  if (!sittingOut) {
    scheduleNextHandIfReady(state, now);
  } else if (state.phase === "between_hands" && eligiblePlayers(state).length < 2) {
    state.phase = "waiting";
    state.nextHandAt = null;
  }
  touch(state, now);
}

export function startTable(state: TableState, userId: string, now: number): void {
  if (state.config.ownerId !== userId) {
    throw new PokerError("FORBIDDEN", "Only the table owner can start the game.");
  }
  if (state.phase === "closed") throw new PokerError("TABLE_CLOSED", "This table is closed.");
  if (state.phase === "in_hand") throw new PokerError("HAND_IN_PROGRESS", "A hand is already in progress.");
  const eligible = eligiblePlayers(state);
  if (eligible.length < 2) {
    throw new PokerError("NOT_ENOUGH_PLAYERS", "At least two players with chips are required.");
  }
  state.started = true;
  if (state.phase === "between_hands" && state.nextHandAt !== null) {
    touch(state, now);
    return;
  }
  beginHand(state, now);
}

export function scheduleNextHandIfReady(state: TableState, now: number): boolean {
  if (!state.started || state.phase === "closed" || state.phase === "in_hand") return false;
  if (eligiblePlayers(state).length < 2) return false;
  state.phase = "between_hands";
  if (state.nextHandAt === null) {
    state.nextHandAt = now + state.config.nextHandDelayMs;
    touch(state, now);
  }
  return true;
}

export function beginHand(state: TableState, now: number): void {
  if (state.phase === "in_hand") throw new PokerError("HAND_IN_PROGRESS", "A hand is already in progress.");
  const eligible = eligiblePlayers(state);
  if (eligible.length < 2) throw new PokerError("NOT_ENOUGH_PLAYERS", "At least two players are required.");

  state.handNumber += 1;
  state.phase = "in_hand";
  state.street = "preflop";
  state.deck = makeDeck();
  state.community = [];
  state.pot = 0;
  state.currentBet = 0;
  state.minRaise = state.config.bigBlind;
  state.winnerIds = [];
  state.lastResult = null;
  state.nextHandAt = null;
  state.actionDeadline = null;

  const eligibleIds = new Set(eligible.map((player) => player.userId));
  for (const player of state.players) {
    player.roundBet = 0;
    player.contributed = 0;
    player.holeCards = [];
    player.folded = false;
    player.allIn = false;
    if (eligibleIds.has(player.userId)) {
      player.inHand = true;
      player.acted = false;
      player.canRaise = true;
      player.lastAction = "In hand";
    } else {
      player.inHand = false;
      player.acted = true;
      player.canRaise = false;
      player.lastAction = player.stack === 0 ? "Out of chips" : "Sitting out";
    }
  }

  const nextDealer = nextAfter(state, state.dealerSeat, (player) => eligibleIds.has(player.userId));
  if (!nextDealer) throw new PokerError("NO_DEALER", "Could not assign the button.");
  state.dealerSeat = nextDealer.seat;

  for (let round = 0; round < 2; round += 1) {
    for (const player of orderedAfterSeat(state, state.dealerSeat, (candidate) => candidate.inHand)) {
      player.holeCards.push(dealCard(state));
    }
  }

  const headsUp = eligible.length === 2;
  const smallBlindPlayer = headsUp
    ? nextDealer
    : nextAfter(state, state.dealerSeat, (player) => player.inHand);
  const bigBlindPlayer = smallBlindPlayer
    ? nextAfter(state, smallBlindPlayer.seat, (player) => player.inHand)
    : null;
  if (!smallBlindPlayer || !bigBlindPlayer) {
    throw new PokerError("BLINDS_FAILED", "Could not assign the blinds.");
  }

  const smallPaid = takeChips(state, smallBlindPlayer, state.config.smallBlind);
  smallBlindPlayer.lastAction = smallBlindPlayer.allIn
    ? `All-in small blind ${smallPaid}`
    : `Small blind ${smallPaid}`;
  const bigPaid = takeChips(state, bigBlindPlayer, state.config.bigBlind);
  bigBlindPlayer.lastAction = bigBlindPlayer.allIn
    ? `All-in big blind ${bigPaid}`
    : `Big blind ${bigPaid}`;
  state.currentBet = Math.max(smallBlindPlayer.roundBet, bigBlindPlayer.roundBet);
  state.minRaise = state.config.bigBlind;
  state.notice = `Hand ${state.handNumber} started. ${smallBlindPlayer.displayName} posted ${smallPaid}, ${bigBlindPlayer.displayName} posted ${bigPaid}.`;

  const first = nextAfter(
    state,
    bigBlindPlayer.seat,
    (player) => player.inHand && !player.folded && !player.allIn && player.stack > 0,
  );
  if (!first) {
    progressStreet(state, now);
    return;
  }

  state.currentPlayerId = first.userId;
  state.actionDeadline = now + state.config.actionTimeoutMs;
  touch(state, now);
}

export function act(state: TableState, userId: string, action: PlayerAction, now: number): void {
  if (state.phase !== "in_hand") throw new PokerError("NO_ACTIVE_HAND", "There is no active hand.");
  const player = state.players.find((candidate) => candidate.userId === userId);
  if (!player) throw new PokerError("PLAYER_NOT_FOUND", "Player is not seated at this table.");
  if (state.currentPlayerId !== userId) throw new PokerError("NOT_YOUR_TURN", "It is not your turn.");
  if (!player.inHand || player.folded || player.allIn) {
    throw new PokerError("CANNOT_ACT", "You cannot act in this hand.");
  }

  const toCall = Math.max(0, state.currentBet - player.roundBet);

  if (action.type === "fold") {
    player.folded = true;
    player.acted = true;
    player.canRaise = false;
    player.lastAction = "Folded";
  } else if (action.type === "check") {
    if (toCall !== 0) throw new PokerError("MUST_CALL", `Call ${toCall} or fold.`);
    player.acted = true;
    player.canRaise = false;
    player.lastAction = "Checked";
  } else if (action.type === "call") {
    const paid = takeChips(state, player, toCall);
    player.acted = true;
    player.canRaise = false;
    if (paid === 0) player.lastAction = "Checked";
    else if (paid < toCall) player.lastAction = `All-in ${player.roundBet}`;
    else player.lastAction = `Called ${paid}`;
  } else {
    if (!player.canRaise) {
      throw new PokerError("RAISE_NOT_ALLOWED", "A short all-in did not reopen the betting for you.");
    }
    const maximum = player.roundBet + player.stack;
    const requested = Math.floor(action.raiseTo);
    if (!Number.isFinite(requested) || requested <= state.currentBet) {
      throw new PokerError("INVALID_RAISE", "Raise must be higher than the current bet.");
    }
    const raiseTo = Math.min(requested, maximum);
    if (raiseTo <= state.currentBet) {
      throw new PokerError("INVALID_RAISE", "You do not have enough chips to raise.");
    }
    const raiseSize = raiseTo - state.currentBet;
    const isAllIn = raiseTo === maximum;
    if (raiseSize < state.minRaise && !isAllIn) {
      throw new PokerError(
        "MIN_RAISE",
        `Minimum raise is to ${state.currentBet + state.minRaise}.`,
      );
    }

    takeChips(state, player, raiseTo - player.roundBet);
    const fullRaise = raiseSize >= state.minRaise;
    if (fullRaise) {
      state.minRaise = raiseSize;
      for (const other of state.players) {
        if (
          other.userId !== player.userId &&
          other.inHand &&
          !other.folded &&
          !other.allIn &&
          other.stack > 0
        ) {
          other.acted = false;
          other.canRaise = true;
        }
      }
    }
    state.currentBet = player.roundBet;
    player.acted = true;
    player.canRaise = false;
    player.lastAction = player.allIn
      ? `All-in ${player.roundBet}`
      : `Raised to ${player.roundBet}`;
  }

  state.notice = `${player.displayName} ${player.lastAction.toLowerCase()}.`;
  const remaining = playersStillIn(state);
  if (remaining.length === 1) {
    settleWithoutShowdown(state, remaining[0]!, now);
    return;
  }

  if (bettingRoundComplete(state)) {
    progressStreet(state, now);
    return;
  }

  const next = nextAfter(
    state,
    player.seat,
    (candidate) => candidate.inHand && !candidate.folded && !candidate.allIn && candidate.stack > 0,
  );
  if (!next) {
    progressStreet(state, now);
    return;
  }
  state.currentPlayerId = next.userId;
  state.actionDeadline = now + state.config.actionTimeoutMs;
  touch(state, now);
}

function bettingRoundComplete(state: TableState): boolean {
  const actionable = actionablePlayers(state);
  if (actionable.length === 0) return true;
  return actionable.every((player) => player.acted && player.roundBet === state.currentBet);
}

export function autoActForTimeout(state: TableState, now: number): boolean {
  if (state.phase !== "in_hand" || !state.currentPlayerId) return false;
  const player = state.players.find((candidate) => candidate.userId === state.currentPlayerId);
  if (!player || !player.inHand || player.folded || player.allIn) return false;
  const toCall = Math.max(0, state.currentBet - player.roundBet);
  act(state, player.userId, toCall > 0 ? { type: "fold" } : { type: "check" }, now);
  state.notice = `${player.displayName} timed out and ${toCall > 0 ? "folded" : "checked"}.`;
  return true;
}

function progressStreet(state: TableState, now: number): void {
  state.currentPlayerId = null;
  state.actionDeadline = null;
  state.currentBet = 0;
  state.minRaise = state.config.bigBlind;

  for (const player of state.players) {
    player.roundBet = 0;
    if (player.inHand && !player.folded && !player.allIn && player.stack > 0) {
      player.acted = false;
      player.canRaise = true;
      player.lastAction = "In hand";
    } else {
      player.acted = true;
      player.canRaise = false;
    }
  }

  if (state.street === "river") {
    settleShowdown(state, now);
    return;
  }

  if (state.street === "preflop") {
    state.street = "flop";
    state.community.push(dealCard(state), dealCard(state), dealCard(state));
    state.notice = "Flop dealt.";
  } else if (state.street === "flop") {
    state.street = "turn";
    state.community.push(dealCard(state));
    state.notice = "Turn dealt.";
  } else if (state.street === "turn") {
    state.street = "river";
    state.community.push(dealCard(state));
    state.notice = "River dealt.";
  }

  const actionable = actionablePlayers(state);
  if (actionable.length <= 1) {
    progressStreet(state, now);
    return;
  }

  const first = nextAfter(
    state,
    state.dealerSeat,
    (player) => player.inHand && !player.folded && !player.allIn && player.stack > 0,
  );
  if (!first) {
    progressStreet(state, now);
    return;
  }
  state.currentPlayerId = first.userId;
  state.actionDeadline = now + state.config.actionTimeoutMs;
  touch(state, now);
}

function buildHandResult(
  state: TableState,
  reason: "fold" | "showdown",
  now: number,
  pots: PotAward[],
  winnerAmounts: Map<string, number>,
  awarded: Map<string, number>,
  totalPot: number,
): HandResult {
  const players: HandPlayerResult[] = state.players
    .filter((player) => player.inHand)
    .sort((a, b) => a.seat - b.seat)
    .map((player) => {
      const reveal = reason === "showdown" && !player.folded;
      const cards = reveal ? player.holeCards : [];
      const result: HandPlayerResult = {
        userId: player.userId,
        displayName: player.displayName,
        seat: player.seat,
        holeCards: cards,
        folded: player.folded,
        stackAfter: player.stack,
        net: (awarded.get(player.userId) ?? 0) - player.contributed,
      };
      if (reveal && cards.length + state.community.length >= 5) {
        result.handLabel = handName([...cards, ...state.community]);
      }
      return result;
    });

  const winners: HandWinner[] = [...winnerAmounts.entries()].map(([userId, amount]) => {
    const player = state.players.find((candidate) => candidate.userId === userId);
    return {
      userId,
      displayName: player?.displayName ?? "Unknown",
      seat: player?.seat ?? -1,
      amount,
    };
  });

  return {
    handNumber: state.handNumber,
    endedAt: now,
    reason,
    community: [...state.community],
    pots,
    winners,
    players,
    totalPot,
  };
}

function finishHand(
  state: TableState,
  result: HandResult,
  now: number,
  notice: string,
): void {
  state.pot = 0;
  state.deck = [];
  state.currentPlayerId = null;
  state.actionDeadline = null;
  state.street = "showdown";
  state.winnerIds = result.winners.map((winner) => winner.userId);
  state.lastResult = result;
  state.notice = notice;
  if (eligiblePlayers(state).length >= 2) {
    state.phase = "between_hands";
    state.nextHandAt = now + state.config.nextHandDelayMs;
  } else {
    state.phase = "waiting";
    state.nextHandAt = null;
  }
  touch(state, now);
}

function settleShowdown(state: TableState, now: number): void {
  const contenders = playersStillIn(state);
  if (contenders.length === 0) {
    throw new PokerError("NO_CONTENDERS", "No players remain for showdown.");
  }
  if (contenders.length === 1) {
    settleWithoutShowdown(state, contenders[0]!, now);
    return;
  }

  const levels = [...new Set(state.players.map((player) => player.contributed).filter((value) => value > 0))].sort(
    (a, b) => a - b,
  );
  const pots: PotAward[] = [];
  const winnerAmounts = new Map<string, number>();
  const awarded = new Map<string, number>();
  let previous = 0;
  let totalPot = 0;

  for (const level of levels) {
    const participants = state.players.filter(
      (player) => player.inHand && player.contributed >= level,
    );
    const amount = (level - previous) * participants.length;
    previous = level;
    if (amount <= 0) continue;
    const eligible = contenders.filter((player) => player.contributed >= level);
    if (eligible.length === 0) {
      throw new PokerError("POT_UNMATCHED", "Could not match a side pot to any live hand.");
    }

    let best: Score | null = null;
    let winners: Player[] = [];
    for (const player of eligible) {
      const score = evaluate([...player.holeCards, ...state.community]);
      if (best === null) {
        best = score;
        winners = [player];
        continue;
      }
      const comparison = compareScore(score, best);
      if (comparison > 0) {
        best = score;
        winners = [player];
      } else if (comparison === 0) {
        winners.push(player);
      }
    }

    const orderedWinners = [...winners].sort(
      (a, b) =>
        seatDistance(state.dealerSeat, a.seat, state.config.maxPlayers) -
        seatDistance(state.dealerSeat, b.seat, state.config.maxPlayers),
    );
    const share = Math.floor(amount / orderedWinners.length);
    let remainder = amount - share * orderedWinners.length;
    for (const winner of orderedWinners) {
      const won = share + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
      winner.stack += won;
      winnerAmounts.set(winner.userId, (winnerAmounts.get(winner.userId) ?? 0) + won);
      awarded.set(winner.userId, (awarded.get(winner.userId) ?? 0) + won);
    }
    totalPot += amount;
    pots.push({
      amount,
      eligibleUserIds: eligible.map((player) => player.userId),
      winnerUserIds: orderedWinners.map((player) => player.userId),
    });
  }

  const result = buildHandResult(state, "showdown", now, pots, winnerAmounts, awarded, totalPot);
  const winnerNames = result.winners.map((winner) => winner.displayName).join(" & ");
  finishHand(
    state,
    result,
    now,
    `${winnerNames} won ${totalPot} chips at showdown.`,
  );
}

function settleWithoutShowdown(state: TableState, winner: Player, now: number): void {
  const amount = state.pot;
  winner.stack += amount;
  const winnerAmounts = new Map<string, number>([[winner.userId, amount]]);
  const awarded = new Map<string, number>([[winner.userId, amount]]);
  const pots: PotAward[] = [
    {
      amount,
      eligibleUserIds: [winner.userId],
      winnerUserIds: [winner.userId],
    },
  ];
  const result = buildHandResult(
    state,
    "fold",
    now,
    pots,
    winnerAmounts,
    awarded,
    amount,
  );
  finishHand(
    state,
    result,
    now,
    `${winner.displayName} won ${amount} chips without showdown.`,
  );
}

export function legalActionsFor(state: TableState, player: Player): LegalActions {
  const canAct =
    state.phase === "in_hand" &&
    state.currentPlayerId === player.userId &&
    player.inHand &&
    !player.folded &&
    !player.allIn &&
    player.stack > 0;
  const toCall = Math.max(0, state.currentBet - player.roundBet);
  const maxRaiseTo = player.roundBet + player.stack;
  const canRaise = canAct && player.canRaise && player.stack > toCall;
  const minRaiseTo = canRaise ? Math.min(state.currentBet + state.minRaise, maxRaiseTo) : 0;
  return {
    canFold: canAct,
    canCheck: canAct && toCall === 0,
    canCall: canAct && toCall > 0,
    canRaise,
    toCall: canAct ? toCall : 0,
    minRaiseTo,
    maxRaiseTo: canAct ? maxRaiseTo : 0,
  };
}

export function playerView(state: TableState, viewerId: string): PlayerView {
  const viewer = state.players.find((player) => player.userId === viewerId);
  if (!viewer) throw new PokerError("PLAYER_NOT_FOUND", "Player is not seated at this table.");

  const revealShowdown = state.phase !== "in_hand" && state.lastResult?.reason === "showdown";
  const players: PublicPlayer[] = state.players.map((player) => {
    const { sessionId: _sessionId, holeCards, ...publicPlayer } = player;
    void _sessionId;
    const visibleCards =
      player.userId === viewerId
        ? holeCards
        : revealShowdown && player.inHand && !player.folded
          ? holeCards
          : [];
    return { ...publicPlayer, holeCards: visibleCards };
  });

  return {
    config: state.config,
    viewerId,
    phase: state.phase,
    started: state.started,
    handNumber: state.handNumber,
    dealerSeat: state.dealerSeat,
    street: state.street,
    community: state.community,
    pot: state.pot,
    currentBet: state.currentBet,
    minRaise: state.minRaise,
    currentPlayerId: state.currentPlayerId,
    actionDeadline: state.actionDeadline,
    nextHandAt: state.nextHandAt,
    winnerIds: state.winnerIds,
    lastResult: state.lastResult,
    notice: state.notice,
    updatedAt: state.updatedAt,
    version: state.version,
    players,
    legalActions: legalActionsFor(state, viewer),
    handLabel: handName([...viewer.holeCards, ...state.community]),
  };
}

export function tableSummary(state: TableState): TableSummary {
  return {
    id: state.config.id,
    code: state.config.code,
    name: state.config.name,
    ownerId: state.config.ownerId,
    status: state.phase === "closed" ? "closed" : "open",
    phase: state.phase,
    started: state.started,
    handNumber: state.handNumber,
    players: state.players.length,
    seated: state.players.filter((player) => player.stack > 0 && !player.sittingOut).length,
    maxPlayers: state.config.maxPlayers,
    smallBlind: state.config.smallBlind,
    bigBlind: state.config.bigBlind,
    minBuyin: state.config.minBuyin,
    maxBuyin: state.config.maxBuyin,
    actionTimeoutMs: state.config.actionTimeoutMs,
    updatedAt: state.updatedAt,
  };
}

export function closeTable(state: TableState, userId: string, now: number): void {
  if (state.config.ownerId !== userId) {
    throw new PokerError("FORBIDDEN", "Only the table owner can close this table.");
  }
  if (state.phase === "in_hand") {
    throw new PokerError("HAND_IN_PROGRESS", "Cannot close a table during a hand.");
  }
  if (state.players.length > 0) {
    throw new PokerError("TABLE_NOT_EMPTY", "All players must leave before closing the table.");
  }
  state.phase = "closed";
  state.nextHandAt = null;
  state.notice = "Table closed.";
  touch(state, now);
}

export type { Street };
