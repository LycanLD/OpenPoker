const { Hand } = require('pokersolver');

/**
 * Calculates Main Pot and Side Pots based on each player's totalContribution in the hand.
 * Folded players' chips remain in the pots as dead money, but folded players are ineligible to win.
 * Adjacent tiers with the exact same eligible players are merged.
 *
 * @param {Array<{id: string, seatIndex: number, totalContribution: number, folded: boolean}>} players
 * @returns {Array<{name: string, amount: number, eligiblePlayerIds: string[], isUncalled: boolean}>}
 */
function calculatePots(players) {
  const contributors = players.filter((p) => p && p.totalContribution > 0);
  if (contributors.length === 0) {
    return [];
  }

  const levels = [...new Set(contributors.map((p) => p.totalContribution))].sort((a, b) => a - b);
  const rawPots = [];
  let prevLevel = 0;

  for (const level of levels) {
    let amount = 0;
    const eligiblePlayerIds = [];

    for (const p of contributors) {
      if (p.totalContribution > prevLevel) {
        amount += Math.min(p.totalContribution, level) - prevLevel;
      }
      if (!p.folded && p.totalContribution >= level) {
        eligiblePlayerIds.push(p.id);
      }
    }

    if (amount > 0) {
      rawPots.push({ amount, eligiblePlayerIds });
    }
    prevLevel = level;
  }

  // Merge adjacent pots with identical eligible players (or fold dead-only tiers into previous pot)
  const merged = [];
  for (const pot of rawPots) {
    if (pot.eligiblePlayerIds.length === 0 && merged.length > 0) {
      merged[merged.length - 1].amount += pot.amount;
      continue;
    }
    const key = [...pot.eligiblePlayerIds].sort().join(',');
    const prev = merged[merged.length - 1];
    if (prev && prev._key === key) {
      prev.amount += pot.amount;
    } else {
      merged.push({
        amount: pot.amount,
        eligiblePlayerIds: [...pot.eligiblePlayerIds],
        _key: key,
      });
    }
  }

  let sidePotCount = 0;
  return merged.map((pot, idx) => {
    const isUncalled = pot.eligiblePlayerIds.length === 1;
    let name;
    if (isUncalled && idx > 0) {
      name = 'Tiền cược thừa';
    } else if (idx === 0) {
      name = 'Main Pot';
    } else {
      sidePotCount += 1;
      name = `Side Pot ${sidePotCount}`;
    }
    return {
      name,
      amount: pot.amount,
      eligiblePlayerIds: pot.eligiblePlayerIds,
      isUncalled,
    };
  });
}

function clockwiseDistanceFromDealer(seatIndex, dealerSeatIndex, maxSeats) {
  const base = dealerSeatIndex === null || dealerSeatIndex === undefined ? 0 : dealerSeatIndex;
  return (seatIndex - base - 1 + maxSeats * 2) % maxSeats;
}

/**
 * Evaluates showdown and computes exact chip payouts for Main Pot and all Side Pots.
 *
 * @param {Object} params
 * @param {Array} params.players - Players participating in the hand
 * @param {string[]} params.communityCards - 5 community cards (for showdown) or fewer (if fold-win)
 * @param {number} params.dealerSeatIndex - Current dealer seat index for odd-chip rule
 * @param {number} [params.maxSeats=6]
 */
function resolveShowdown({ players, communityCards, dealerSeatIndex = 0, maxSeats = 6 }) {
  const activeContributors = players.filter((p) => p && (p.totalContribution > 0 || p.inHand));
  const pots = calculatePots(activeContributors);
  const payouts = {};
  const handEvaluations = {};
  const potResults = [];

  const nonFolded = activeContributors.filter((p) => !p.folded);

  // Uncontested win: everyone else folded
  if (nonFolded.length === 1) {
    const winner = nonFolded[0];
    const totalPot = pots.reduce((sum, pot) => sum + pot.amount, 0);
    if (totalPot > 0) {
      payouts[winner.id] = totalPot;
    }
    potResults.push({
      potName: 'Main Pot',
      amount: totalPot,
      isUncalled: false,
      winners: [
        {
          playerId: winner.id,
          playerName: winner.name,
          amount: totalPot,
          handName: 'Thắng do đối thủ Fold',
        },
      ],
    });
    return {
      payouts,
      pots,
      potResults,
      handEvaluations,
      isShowdownRevealed: false,
    };
  }

  // Real Showdown: evaluate all non-folded hands with pokersolver
  const solvedByPlayerId = new Map();
  const playerById = new Map();

  for (const p of activeContributors) {
    playerById.set(p.id, p);
  }

  for (const p of nonFolded) {
    const allCards = [...(p.holeCards || []), ...(communityCards || [])];
    const solved = Hand.solve(allCards);
    solvedByPlayerId.set(p.id, solved);
    handEvaluations[p.id] = {
      name: solved.name,
      descr: solved.descr,
      rank: solved.rank,
    };
  }

  for (const pot of pots) {
    if (pot.amount <= 0) continue;

    // Uncalled bet or single eligible player
    if (pot.eligiblePlayerIds.length === 1) {
      const onlyId = pot.eligiblePlayerIds[0];
      const player = playerById.get(onlyId);
      payouts[onlyId] = (payouts[onlyId] || 0) + pot.amount;
      potResults.push({
        potName: pot.name,
        amount: pot.amount,
        isUncalled: true,
        winners: [
          {
            playerId: onlyId,
            playerName: player ? player.name : onlyId,
            amount: pot.amount,
            handName: pot.isUncalled ? 'Hoàn cược dư' : handEvaluations[onlyId]?.descr || '',
          },
        ],
      });
      continue;
    }

    const eligibleHands = [];
    const handToPlayerId = new Map();

    for (const pid of pot.eligiblePlayerIds) {
      const solved = solvedByPlayerId.get(pid);
      if (solved) {
        eligibleHands.push(solved);
        handToPlayerId.set(solved, pid);
      }
    }

    if (eligibleHands.length === 0) continue;

    const winningHands = Hand.winners(eligibleHands);
    const winnerIds = winningHands.map((h) => handToPlayerId.get(h));

    // Standard odd-chip rule: sort winners clockwise starting left of Dealer
    winnerIds.sort((a, b) => {
      const pa = playerById.get(a);
      const pb = playerById.get(b);
      const da = clockwiseDistanceFromDealer(pa ? pa.seatIndex : 0, dealerSeatIndex, maxSeats);
      const db = clockwiseDistanceFromDealer(pb ? pb.seatIndex : 0, dealerSeatIndex, maxSeats);
      return da - db;
    });

    const baseShare = Math.floor(pot.amount / winnerIds.length);
    const remainder = pot.amount % winnerIds.length;

    const winnersSummary = winnerIds.map((pid, idx) => {
      const wonAmount = baseShare + (idx < remainder ? 1 : 0);
      payouts[pid] = (payouts[pid] || 0) + wonAmount;
      const player = playerById.get(pid);
      const evalInfo = handEvaluations[pid];
      return {
        playerId: pid,
        playerName: player ? player.name : pid,
        amount: wonAmount,
        handName: evalInfo ? evalInfo.descr : '',
      };
    });

    potResults.push({
      potName: pot.name,
      amount: pot.amount,
      isUncalled: false,
      winners: winnersSummary,
    });
  }

  return {
    payouts,
    pots,
    potResults,
    handEvaluations,
    isShowdownRevealed: true,
  };
}

module.exports = {
  calculatePots,
  resolveShowdown,
};
