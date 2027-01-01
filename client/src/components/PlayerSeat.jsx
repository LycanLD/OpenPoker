import React, { useEffect, useState } from 'react';
import { Bot, Coins, Crown, WifiOff, X } from 'lucide-react';
import PlayingCard from './PlayingCard';

function getActionBadgeStyle(actionText) {
  if (!actionText) return '';
  const lower = actionText.toLowerCase();
  if (lower.includes('fold')) return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (lower.includes('all-in')) return 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/50';
  if (lower.includes('raise') || lower.includes('bet')) {
    return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
  }
  if (lower.includes('check') || lower.includes('call')) {
    return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40';
  }
  return 'bg-slate-800/90 text-slate-300 border-slate-600/60';
}

export default function PlayerSeat({
  player,
  isSelf = false,
  isCurrentTurn = false,
  isDealer = false,
  isSmallBlind = false,
  isBigBlind = false,
  isWinner = false,
  canRemoveBot = false,
  onRemoveBot,
  turnDeadline = null,
  turnDurationMs = 30000,
  serverOffsetMs = 0,
  compact = false,
}) {
  const [remainingMs, setRemainingMs] = useState(0);

  useEffect(() => {
    if (!isCurrentTurn || !turnDeadline) {
      setRemainingMs(0);
      return;
    }

    const update = () => {
      const nowServer = Date.now() + serverOffsetMs;
      setRemainingMs(Math.max(0, turnDeadline - nowServer));
    };

    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [isCurrentTurn, turnDeadline, serverOffsetMs]);

  if (!player) {
    return (
      <div
        className={`${
          compact ? 'w-24 py-2 px-2' : 'w-32 sm:w-36 py-3 px-3'
        } rounded-2xl border border-dashed border-emerald-300/20 bg-slate-950/35 text-center text-[11px] text-emerald-100/40 select-none`}
      >
        Ghế trống
      </div>
    );
  }

  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct =
    isCurrentTurn && turnDeadline && turnDurationMs > 0
      ? Math.max(0, Math.min(100, (remainingMs / turnDurationMs) * 100))
      : 0;

  let timerBarColor = 'bg-emerald-400';
  let timerTextColor = 'text-emerald-300';
  let timerUrgentClass = '';
  if (remainingMs <= 5000) {
    timerBarColor = 'bg-red-500';
    timerTextColor = 'text-red-400';
    timerUrgentClass = 'animate-timerUrgent';
  } else if (remainingMs <= 10000) {
    timerBarColor = 'bg-amber-400';
    timerTextColor = 'text-amber-300';
  }

  const showHoleCards = player.hasCards || (player.holeCards && player.holeCards.length > 0);
  const cardSize = isSelf ? 'md' : compact ? 'xs' : 'sm';

  return (
    <div className={`relative flex flex-col items-center select-none ${player.folded ? 'opacity-60' : ''}`}>
      {/* Current round bet chip pill */}
      {player.currentBet > 0 && (
        <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-200 px-2 py-0.5 text-[11px] font-bold shadow">
          <Coins className="w-3 h-3 text-amber-300" />
          <span>{player.currentBet}</span>
        </div>
      )}

      {/* Hole Cards */}
      {showHoleCards && (
        <div className={`flex items-center justify-center ${isSelf ? 'gap-1.5 -mb-2.5 z-10' : 'gap-1 -mb-2 z-10'}`}>
          {player.holeCards && player.holeCards.length === 2 ? (
            <>
              <PlayingCard card={player.holeCards[0]} size={cardSize} highlight={isWinner} />
              <PlayingCard card={player.holeCards[1]} size={cardSize} highlight={isWinner} />
            </>
          ) : (
            <>
              <PlayingCard faceDown size={cardSize} />
              <PlayingCard faceDown size={cardSize} />
            </>
          )}
        </div>
      )}

      {/* Seat Info Card */}
      <div
        className={`relative z-20 ${
          isSelf ? 'w-44 sm:w-52' : compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'
        } rounded-2xl px-2.5 sm:px-3 pt-2.5 pb-2 bg-slate-900/95 backdrop-blur border-2 transition-all shadow-xl ${
          isWinner
            ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-amber-500/20'
            : isCurrentTurn
            ? 'border-emerald-400 ring-2 ring-emerald-400/40'
            : isSelf
            ? 'border-sky-500/60'
            : 'border-slate-700/90'
        }`}
      >
        {/* Remove Bot Button (Host Only) */}
        {canRemoveBot && player.isBot && (
          <button
            type="button"
            onClick={() => onRemoveBot(player.id)}
            title={`Xóa ${player.name}`}
            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white border border-rose-300/60 flex items-center justify-center shadow-md z-20 transition active:scale-90"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Dealer / Blind Badges */}
        <div className="absolute -top-2.5 -left-1.5 flex items-center gap-1 z-30">
          {isDealer && (
            <span
              title="Dealer"
              className="w-5 h-5 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 font-black text-[10px] flex items-center justify-center shadow border border-amber-100"
            >
              D
            </span>
          )}
          {isSmallBlind && (
            <span className="px-1.5 py-0.5 rounded-full bg-sky-500 text-slate-950 font-bold text-[9px] leading-none shadow">
              SB
            </span>
          )}
          {isBigBlind && (
            <span className="px-1.5 py-0.5 rounded-full bg-orange-500 text-slate-950 font-bold text-[9px] leading-none shadow">
              BB
            </span>
          )}
        </div>

        {/* Name + Badges Row */}
        <div className="flex items-center justify-between gap-1 mt-0.5">
          <div className="flex items-center gap-1 min-w-0">
            {player.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" title="Chủ phòng" />}
            <span className="text-xs sm:text-sm font-bold text-white truncate">
              {player.name}
              {isSelf && <span className="text-sky-400 font-normal ml-1">(Bạn)</span>}
            </span>
          </div>

          {player.isBot && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold shrink-0">
              <Bot className="w-2.5 h-2.5" />
              AI
            </span>
          )}

          {!player.isBot && !player.connected && (
            <span
              title="Mất kết nối"
              className="inline-flex items-center text-rose-400 shrink-0"
            >
              <WifiOff className="w-3.5 h-3.5" />
            </span>
          )}
        </div>

        {/* Chips + Timer Seconds Row */}
        <div className="flex items-center justify-between mt-1">
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>{player.chips.toLocaleString('en-US')}</span>
          </div>

          {isCurrentTurn && turnDeadline && (
            <span className={`text-[11px] font-mono font-bold ${timerTextColor} ${timerUrgentClass}`}>
              {remainingSec}s
            </span>
          )}
          {isCurrentTurn && player.isBot && (
            <span className="text-[10px] text-cyan-300 animate-pulse">Đang suy nghĩ...</span>
          )}
        </div>

        {/* Last Action / Showdown Hand Rank */}
        {(player.handEvaluation || player.lastAction) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {player.handEvaluation ? (
              <span className="w-full text-center text-[10px] sm:text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/40 text-amber-200 truncate">
                {player.handEvaluation.descr}
              </span>
            ) : (
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${getActionBadgeStyle(
                  player.lastAction
                )}`}
              >
                {player.lastAction}
              </span>
            )}
          </div>
        )}

        {/* 30-second Turn Progress Bar */}
        {isCurrentTurn && turnDeadline && (
          <div className="mt-2 w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${timerBarColor} ${timerUrgentClass}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
