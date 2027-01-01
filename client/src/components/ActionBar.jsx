import React, { useEffect, useState } from 'react';
import { Coins, Flame, Hand, ShieldAlert } from 'lucide-react';

export default function ActionBar({
  gameState,
  mySeat,
  serverOffsetMs,
  actionPending,
  onAction,
  onRebuy,
}) {
  const valid = gameState.validActions;
  const isMyTurn = Boolean(valid && gameState.currentTurnPlayerId === gameState.myPlayerId);

  const [raiseAmount, setRaiseAmount] = useState(0);
  const [remainingMs, setRemainingMs] = useState(30000);

  // Sync slider default to minRaiseTo whenever turn or validActions change
  useEffect(() => {
    if (valid && valid.canRaise) {
      setRaiseAmount(valid.minRaiseTo);
    }
  }, [valid?.minRaiseTo, valid?.maxRaiseTo, valid?.canRaise, gameState.currentTurnPlayerId, gameState.stage]);

  // Monitor server turnDeadline so action buttons lock immediately when countdown reaches 0
  useEffect(() => {
    if (!isMyTurn || !gameState.turnDeadline) {
      setRemainingMs(30000);
      return;
    }

    const tick = () => {
      const ms = Math.max(0, gameState.turnDeadline - (Date.now() + serverOffsetMs));
      setRemainingMs(ms);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [isMyTurn, gameState.turnDeadline, serverOffsetMs]);

  const isTimerExpired = isMyTurn && Boolean(gameState.turnDeadline) && remainingMs <= 0;
  const controlsDisabled = !isMyTurn || actionPending || isTimerExpired;

  // Between hands: offer Rebuy if player busted
  const canRebuy =
    mySeat &&
    mySeat.chips <= 0 &&
    (gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN');

  if (canRebuy) {
    return (
      <div className="w-full bg-slate-950/95 border-t border-slate-800 px-4 py-3 flex items-center justify-center z-30 shrink-0">
        <button
          type="button"
          onClick={onRebuy}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm px-5 py-2.5 shadow-lg transition active:scale-95"
        >
          <Coins className="w-4 h-4" />
          <span>Bạn đã hết chip — Nạp thêm +{gameState.startingChips.toLocaleString('en-US')} chip</span>
        </button>
      </div>
    );
  }

  if (!isMyTurn) {
    const activeTurnSeat =
      gameState.currentTurnSeatIndex !== null
        ? gameState.seats[gameState.currentTurnSeatIndex]
        : null;

    return (
      <div className="w-full bg-slate-950/95 border-t border-slate-800 px-4 py-3 flex items-center justify-center text-xs sm:text-sm text-slate-400 z-30 shrink-0">
        {gameState.stage === 'WAITING' ? (
          <span>Đang ở sảnh bàn chơi — chờ chủ phòng bấm Bắt đầu</span>
        ) : gameState.stage === 'SHOWDOWN' ? (
          <span>Kết thúc ván #{gameState.handNumber} — chuẩn bị ván tiếp theo...</span>
        ) : activeTurnSeat ? (
          <span>
            Đang chờ lượt của <strong className="text-emerald-300">{activeTurnSeat.name}</strong>...
          </span>
        ) : (
          <span>Đang chia bài chung...</span>
        )}
      </div>
    );
  }

  const pot = gameState.pot || 0;
  const toCall = valid.toCall || 0;
  const clampRaise = (val) =>
    Math.max(valid.minRaiseTo, Math.min(valid.maxRaiseTo, Math.floor(val)));

  // Standard poker pot-sized bet calculation: currentHighestBet + fraction * (pot + toCall)
  const halfPotTarget = clampRaise(valid.currentHighestBet + Math.floor((pot + toCall) * 0.5));
  const fullPotTarget = clampRaise(valid.currentHighestBet + Math.floor(pot + toCall));

  const isBettingFirst = valid.currentHighestBet === 0;
  const raiseIsAllIn = valid.canRaise && raiseAmount >= valid.maxRaiseTo;

  return (
    <div className="w-full bg-slate-950/95 backdrop-blur border-t border-emerald-500/30 px-3 sm:px-5 py-2.5 sm:py-3 z-30 shrink-0 shadow-[0_-8px_30px_rgba(0,0,0,0.6)]">
      <div className="max-w-3xl mx-auto flex flex-col gap-2">
        {/* Raise Slider + Quick Bet Buttons */}
        {valid.canRaise && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => setRaiseAmount(valid.minRaiseTo)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-semibold text-slate-200 border border-slate-700 transition"
              >
                Min
              </button>
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => setRaiseAmount(halfPotTarget)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-semibold text-amber-200 border border-amber-500/30 transition"
              >
                1/2 Pot
              </button>
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => setRaiseAmount(fullPotTarget)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-semibold text-amber-300 border border-amber-400/40 transition"
              >
                Full Pot
              </button>
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => setRaiseAmount(valid.maxRaiseTo)}
                className="px-2 py-1 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 disabled:opacity-40 text-[11px] font-bold text-fuchsia-200 border border-fuchsia-400/40 transition"
              >
                All-In
              </button>
            </div>

            <div className="flex items-center gap-2.5 flex-1 min-w-[160px]">
              <input
                type="range"
                className="raise-slider flex-1"
                disabled={controlsDisabled}
                min={valid.minRaiseTo}
                max={valid.maxRaiseTo}
                step={Math.min(5, Math.max(1, valid.maxRaiseTo - valid.minRaiseTo))}
                value={raiseAmount}
                onChange={(e) => setRaiseAmount(Number(e.target.value))}
              />
              <span className="font-mono font-bold text-amber-300 text-sm min-w-[60px] text-right">
                {raiseAmount.toLocaleString('en-US')}
              </span>
            </div>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {/* Fold */}
          <button
            type="button"
            disabled={controlsDisabled}
            onClick={() => onAction('fold')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
          >
            <ShieldAlert className="w-4 h-4 hidden sm:inline" />
            <span>Fold</span>
          </button>

          {/* Check or Call */}
          {valid.canCheck ? (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => onAction('check')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
            >
              <Hand className="w-4 h-4 hidden sm:inline" />
              <span>Check</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={controlsDisabled || !valid.canCall}
              onClick={() => onAction('call')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
            >
              <span>
                Call{' '}
                {valid.callAmount > 0 ? valid.callAmount.toLocaleString('en-US') : ''}
              </span>
            </button>
          )}

          {/* Raise / Bet */}
          {valid.canRaise ? (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() =>
                raiseIsAllIn ? onAction('allin') : onAction('raise', raiseAmount)
              }
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
            >
              <span>
                {raiseIsAllIn
                  ? `All-In ${raiseAmount.toLocaleString('en-US')}`
                  : `${isBettingFirst ? 'Bet' : 'Raise'} ${raiseAmount.toLocaleString('en-US')}`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={controlsDisabled || !valid.canAllIn}
              onClick={() => onAction('allin')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
            >
              <Flame className="w-4 h-4 hidden sm:inline" />
              <span>All-In</span>
            </button>
          )}

          {/* Dedicated All-In shortcut on Desktop */}
          {valid.canRaise && (
            <button
              type="button"
              disabled={controlsDisabled || !valid.canAllIn}
              onClick={() => onAction('allin')}
              className="hidden sm:flex items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-sm py-3 px-3 shadow transition active:scale-[0.98]"
            >
              <Flame className="w-4 h-4" />
              <span>All-In ({valid.playerChips.toLocaleString('en-US')})</span>
            </button>
          )}
        </div>

        {isTimerExpired && (
          <p className="text-center text-[11px] text-rose-400 font-semibold">
            Đã hết 30 giây — máy chủ đang xử lý tự động...
          </p>
        )}
      </div>
    </div>
  );
}
