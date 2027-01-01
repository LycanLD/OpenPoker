import React, { useState } from 'react';
import { Bot, Check, Copy, LogOut, Play, Wifi, WifiOff } from 'lucide-react';

export default function TopBar({
  gameState,
  connected,
  isHost,
  onAddBot,
  onStartGame,
  onLeaveRoom,
}) {
  const [copied, setCopied] = useState(false);

  const seatedCount = gameState.seats.filter(Boolean).length;
  const canAddBot = isHost && seatedCount < 6;
  const isWaitingOrShowdown = gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN';
  const showStartBtn = isHost && isWaitingOrShowdown && gameState.canStartGame;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(gameState.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <header className="w-full bg-slate-950/90 backdrop-blur border-b border-slate-800/90 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 z-30 shrink-0">
      {/* Left: Room Code + Blinds */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={handleCopyCode}
          title="Nhấn để sao chép mã phòng"
          className="group inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 px-2.5 sm:px-3 py-1.5 transition"
        >
          <span className="text-[11px] text-slate-400 hidden sm:inline">Phòng</span>
          <span className="font-mono font-bold tracking-widest text-amber-300 text-sm">
            {gameState.roomCode}
          </span>
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-white" />
          )}
        </button>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
          <span>
            Blinds{' '}
            <strong className="text-slate-200">
              {gameState.smallBlind}/{gameState.bigBlind}
            </strong>
          </span>
          {gameState.handNumber > 0 && (
            <>
              <span className="text-slate-700">·</span>
              <span>Ván #{gameState.handNumber}</span>
            </>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 text-xs ${
            connected ? 'text-emerald-400' : 'text-rose-400'
          }`}
          title={connected ? 'Đã kết nối' : 'Mất kết nối — đang kết nối lại'}
        >
          {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5 animate-pulse" />}
        </span>
      </div>

      {/* Right: Host actions + Leave */}
      <div className="flex items-center gap-2">
        {canAddBot && (
          <button
            type="button"
            onClick={onAddBot}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-semibold text-xs sm:text-sm px-2.5 sm:px-3 py-1.5 transition active:scale-95"
          >
            <Bot className="w-4 h-4" />
            <span>+ Thêm Bot</span>
          </button>
        )}

        {showStartBtn && (
          <button
            type="button"
            onClick={onStartGame}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm px-3 sm:px-3.5 py-1.5 shadow shadow-emerald-950/50 transition active:scale-95"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{gameState.stage === 'WAITING' ? 'Bắt đầu' : 'Ván mới'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLeaveRoom}
          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 text-xs sm:text-sm px-2.5 py-1.5 transition"
          title="Rời phòng"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">Rời bàn</span>
        </button>
      </div>
    </header>
  );
}
