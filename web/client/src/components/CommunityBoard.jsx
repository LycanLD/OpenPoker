import { useEffect, useState } from 'react';
import { Coins, Trophy } from 'lucide-react';
import PlayingCard from './PlayingCard';
import { useSettings } from '../context/SettingsContext';
import { formatNumber, translateHandDescription } from '../lib/format';

const STAGE_KEYS = {
  WAITING: 'waiting',
  PRE_FLOP: 'preflop',
  FLOP: 'flop',
  TURN: 'turn',
  RIVER: 'river',
  SHOWDOWN: 'showdown',
};

export default function CommunityBoard({ gameState, serverOffsetMs }) {
  const { t, language } = useSettings();
  const [nextHandSec, setNextHandSec] = useState(null);

  useEffect(() => {
    if (!gameState.nextHandDeadline) {
      setNextHandSec(null);
      return undefined;
    }
    const tick = () => {
      const ms = Math.max(0, gameState.nextHandDeadline - (Date.now() + serverOffsetMs));
      setNextHandSec(Math.ceil(ms / 1000));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [gameState.nextHandDeadline, serverOffsetMs]);

  const community = gameState.communityCards || [];
  const contestedPots = (gameState.pots || []).filter((p) => p.amount > 0 && !p.isUncalled);
  const hasAnyAllIn = (gameState.seats || []).some((s) => s && s.inHand && s.allIn);
  const showSidePots = contestedPots.length > 1 && (hasAnyAllIn || gameState.stage === 'SHOWDOWN');
  const showdown = gameState.showdownResult;

  return (
    <div data-table-center className="z-10 flex w-full max-w-md flex-col items-center justify-center gap-2 px-2 sm:gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-[#c6d6ea]">
          {t(STAGE_KEYS[gameState.stage] || 'waiting')}
        </span>
        {gameState.pot > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#7fb3ff]/35 bg-black/35 px-3 py-1 text-xs font-semibold text-[#cfe4ff]">
            <Coins className="size-3.5 text-[#9ecbff]" />
            <span>
              {t('pot')} {formatNumber(gameState.pot, language)}
            </span>
          </div>
        )}
      </div>

      {showSidePots && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {contestedPots.map((pot, idx) => (
            <span
              key={`${pot.name}-${idx}`}
              className="rounded-md border border-white/10 bg-black/25 px-2 py-0.5 text-[10px] text-[#d6e2f2]"
            >
              {pot.name}: <strong>{formatNumber(pot.amount, language)}</strong>
            </span>
          ))}
        </div>
      )}

      {gameState.stage !== 'WAITING' ? (
        <div className="flex items-center justify-center gap-1.5 sm:gap-2">
          {[0, 1, 2, 3, 4].map((slotIdx) => {
            const card = community[slotIdx];
            if (card) {
              return (
                <PlayingCard
                  key={`${card}-${slotIdx}`}
                  card={card}
                  size="md"
                  animateDeal
                  dealDelay={slotIdx * 70}
                />
              );
            }
            return (
              <div
                key={`empty-${slotIdx}`}
                className="h-[68px] w-12 rounded-[6px] border border-dashed border-white/10 bg-black/10 sm:h-20 sm:w-14"
              />
            );
          })}
        </div>
      ) : (
        <div className="max-w-xs rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-center">
          <p className="text-xs font-medium text-[#dbe7f5]">
            {t('inviteHint', { code: gameState.roomCode })}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#8ea3bf]">{t('inviteHintBot')}</p>
        </div>
      )}

      {gameState.stage === 'SHOWDOWN' && showdown && showdown.potResults?.length > 0 && (
        <div className="animate-rise-in w-full rounded-xl border border-[#7fb3ff]/25 bg-black/40 px-3 py-2 text-center">
          <div className="space-y-1">
            {showdown.potResults.map((pr, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-center gap-1 text-xs sm:text-sm">
                <Trophy className="size-3.5 shrink-0 text-[#9ecbff]" />
                {showdown.potResults.length > 1 && (
                  <span className="text-[10px] text-[#8ea3bf]">[{pr.potName}]</span>
                )}
                {pr.winners.map((winner, winnerIdx) => (
                  <span key={`${winner.playerId}-${winnerIdx}`} className="font-medium text-[#f0f5fc]">
                    <span className="text-[#9ecbff]">{winner.playerName}</span>{' '}
                    +{formatNumber(winner.amount, language)}
                    {winner.handName ? (
                      <span className="ml-1 font-normal text-[#93c5fd]">
                        ({translateHandDescription(winner.handName, t)})
                      </span>
                    ) : null}
                    {winnerIdx < pr.winners.length - 1 ? ', ' : ''}
                  </span>
                ))}
              </div>
            ))}
          </div>
          {nextHandSec !== null && nextHandSec > 0 && (
            <div className="mt-1.5 text-[10px] text-[#8ea3bf]">
              {t('nextHandIn', { seconds: nextHandSec })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
