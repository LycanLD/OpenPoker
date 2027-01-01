import React, { useEffect, useState } from 'react';
import { Coins, Trophy } from 'lucide-react';
import PlayingCard from './PlayingCard';

const STAGE_LABELS = {
  WAITING: 'Đang chờ bắt đầu',
  PRE_FLOP: 'Pre-Flop',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Showdown',
};

export default function CommunityBoard({ gameState, serverOffsetMs }) {
  const [nextHandSec, setNextHandSec] = useState(null);

  useEffect(() => {
    if (!gameState.nextHandDeadline) {
      setNextHandSec(null);
      return;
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
    <div className="flex flex-col items-center justify-center gap-2 sm:gap-3 px-2 z-10 w-full max-w-md">
      {/* Stage + Total Pot */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="px-2.5 py-0.5 rounded-full bg-slate-950/60 border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold uppercase tracking-wider">
          {STAGE_LABELS[gameState.stage] || gameState.stage}
        </span>

        {gameState.pot > 0 && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/80 border border-amber-400/50 text-amber-300 text-xs sm:text-sm font-extrabold shadow-lg">
            <Coins className="w-4 h-4 text-amber-400" />
            <span>Pot: {gameState.pot.toLocaleString('en-US')}</span>
          </div>
        )}
      </div>

      {/* Side Pot Breakdown Pills */}
      {showSidePots && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {contestedPots.map((p, idx) => (
            <span
              key={`${p.name}-${idx}`}
              className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-amber-300/30 text-[10px] sm:text-[11px] text-amber-200 font-medium"
            >
              {p.name}: <strong>{p.amount.toLocaleString('en-US')}</strong>
            </span>
          ))}
        </div>
      )}

      {/* 5 Community Card Slots */}
      {gameState.stage !== 'WAITING' ? (
        <div className="flex items-center justify-center gap-1.5 sm:gap-2">
          {[0, 1, 2, 3, 4].map((slotIdx) => {
            const card = community[slotIdx];
            if (card) {
              return <PlayingCard key={`${card}-${slotIdx}`} card={card} size="md" />;
            }
            return (
              <div
                key={`empty-${slotIdx}`}
                className="w-12 h-[68px] sm:w-14 sm:h-20 rounded-lg border border-dashed border-emerald-200/25 bg-emerald-950/35"
              />
            );
          })}
        </div>
      ) : (
        <div className="text-center px-4 py-3 rounded-2xl bg-slate-950/45 border border-emerald-300/20 max-w-xs">
          <p className="text-emerald-100 text-xs sm:text-sm font-semibold">
            Mời bạn bè bằng mã phòng <span className="font-mono text-amber-300">{gameState.roomCode}</span>
          </p>
          <p className="text-emerald-200/70 text-[11px] mt-1">
            Cần tối thiểu 2 người (có thể bấm <strong>+ Thêm Bot</strong> để bắt đầu ngay)
          </p>
        </div>
      )}

      {/* Showdown Result Banner */}
      {gameState.stage === 'SHOWDOWN' && showdown && showdown.potResults?.length > 0 && (
        <div className="w-full rounded-2xl bg-slate-950/90 border border-amber-400/50 px-3 py-2 shadow-2xl text-center space-y-1 animate-dealIn">
          {showdown.potResults.map((pr, idx) => (
            <div key={idx} className="text-xs sm:text-sm flex flex-wrap items-center justify-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              {showdown.potResults.length > 1 && (
                <span className="text-slate-400 text-[11px]">[{pr.potName}]</span>
              )}
              {pr.winners.map((w, wIdx) => (
                <span key={`${w.playerId}-${wIdx}`} className="text-white font-semibold">
                  <span className="text-amber-300">{w.playerName}</span> +{w.amount.toLocaleString('en-US')}
                  {w.handName ? (
                    <span className="text-emerald-300 font-normal ml-1">({w.handName})</span>
                  ) : null}
                  {wIdx < pr.winners.length - 1 ? ', ' : ''}
                </span>
              ))}
            </div>
          ))}
          {nextHandSec !== null && nextHandSec > 0 && (
            <div className="text-[11px] text-slate-400">
              Ván tiếp theo tự động bắt đầu sau <strong className="text-emerald-300">{nextHandSec}s</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
