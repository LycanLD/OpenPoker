const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS = ['s', 'h', 'd', 'c'];

const RANK_VALUES = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

function createDeck() {
  const deck = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push(`${rank}${suit}`);
    }
  }
  return deck;
}

function secureRandomInt(max) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error('secureRandomInt requires a positive integer.');
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function secureRandom() {
  return secureRandomInt(0x100000000) / 0x100000000;
}

function shuffleDeck(deck, rng = secureRandom) {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function dealCards(deck, count) {
  if (count > deck.length) {
    throw new Error(`Cannot deal ${count} cards from deck of size ${deck.length}`);
  }
  return deck.splice(0, count);
}

function parseCard(card) {
  if (typeof card !== 'string' || card.length !== 2) {
    throw new Error(`Invalid card: ${card}`);
  }
  const rank = card[0];
  const suit = card[1];
  return {
    card,
    rank,
    suit,
    value: RANK_VALUES[rank],
  };
}

module.exports = {
  RANKS,
  SUITS,
  RANK_VALUES,
  createDeck,
  shuffleDeck,
  secureRandom,
  secureRandomInt,
  dealCards,
  parseCard,
};
