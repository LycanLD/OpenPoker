export type Suit = "S" | "H" | "D" | "C";

export type Card = {
  rank: number;
  suit: Suit;
};

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";

export type TablePhase = "waiting" | "in_hand" | "between_hands" | "closed";

export type PlayerAction =
  | { type: "fold" }
  | { type: "check" }
  | { type: "call" }
  | { type: "raise"; raiseTo: number };

export type TableConfig = {
  id: string;
  code: string;
  name: string;
  ownerId: string;
  maxPlayers: number;
  smallBlind: number;
  bigBlind: number;
  minBuyin: number;
  maxBuyin: number;
  actionTimeoutMs: number;
  nextHandDelayMs: number;
  createdAt: number;
};

export type Player = {
  userId: string;
  displayName: string;
  seat: number;
  sessionId: string;
  stack: number;
  connected: boolean;
  sittingOut: boolean;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  canRaise: boolean;
  roundBet: number;
  contributed: number;
  holeCards: Card[];
  lastAction: string;
};

export type PotAward = {
  amount: number;
  eligibleUserIds: string[];
  winnerUserIds: string[];
};

export type HandPlayerResult = {
  userId: string;
  displayName: string;
  seat: number;
  holeCards: Card[];
  folded: boolean;
  stackAfter: number;
  net: number;
  handLabel?: string;
};

export type HandWinner = {
  userId: string;
  displayName: string;
  seat: number;
  amount: number;
};

export type HandResult = {
  handNumber: number;
  endedAt: number;
  reason: "fold" | "showdown";
  community: Card[];
  pots: PotAward[];
  winners: HandWinner[];
  players: HandPlayerResult[];
  totalPot: number;
};

export type TableState = {
  config: TableConfig;
  phase: TablePhase;
  started: boolean;
  players: Player[];
  handNumber: number;
  dealerSeat: number;
  street: Street | null;
  deck: Card[];
  community: Card[];
  pot: number;
  currentBet: number;
  minRaise: number;
  currentPlayerId: string | null;
  actionDeadline: number | null;
  nextHandAt: number | null;
  winnerIds: string[];
  lastResult: HandResult | null;
  notice: string;
  createdAt: number;
  updatedAt: number;
  version: number;
};

export type PublicPlayer = Omit<Player, "sessionId" | "holeCards"> & {
  holeCards: Card[];
};

export type LegalActions = {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  canRaise: boolean;
  toCall: number;
  minRaiseTo: number;
  maxRaiseTo: number;
};

export type TableSummary = {
  id: string;
  code: string;
  name: string;
  ownerId: string;
  status: "open" | "closed";
  phase: TablePhase;
  started: boolean;
  handNumber: number;
  players: number;
  seated: number;
  maxPlayers: number;
  smallBlind: number;
  bigBlind: number;
  minBuyin: number;
  maxBuyin: number;
  actionTimeoutMs: number;
  updatedAt: number;
};

export type PlayerView = {
  config: Omit<TableConfig, "ownerId"> & { ownerId: string };
  viewerId: string;
  phase: TablePhase;
  started: boolean;
  handNumber: number;
  dealerSeat: number;
  street: Street | null;
  community: Card[];
  pot: number;
  currentBet: number;
  minRaise: number;
  currentPlayerId: string | null;
  actionDeadline: number | null;
  nextHandAt: number | null;
  winnerIds: string[];
  lastResult: HandResult | null;
  notice: string;
  updatedAt: number;
  version: number;
  players: PublicPlayer[];
  legalActions: LegalActions;
  handLabel: string;
};
