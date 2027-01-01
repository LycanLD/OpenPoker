import React, { useState } from 'react';
import { Bot, Clock, PlusCircle, LogIn, ShieldCheck, Spade, Users } from 'lucide-react';
import { loadSavedName } from '../hooks/usePokerSocket';

export default function Lobby({ connected, reconnecting, error, onCreateRoom, onJoinRoom }) {
  const [playerName, setPlayerName] = useState(() => loadSavedName());
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!playerName.trim() || busy) return;
    setBusy(true);
    await onCreateRoom(playerName.trim());
    setBusy(false);
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!playerName.trim() || !roomCode.trim() || busy) return;
    setBusy(true);
    await onJoinRoom(roomCode.trim().toUpperCase(), playerName.trim());
    setBusy(false);
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative emerald glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-emerald-600/20 blur-3xl" />

      <div className="w-full max-w-md relative z-10">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-800 shadow-lg shadow-emerald-950/60 border border-emerald-400/30 mb-3">
            <Spade className="w-7 h-7 text-white fill-white/90" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Texas Hold&apos;em <span className="text-emerald-400">Poker</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Chơi cùng bạn bè &amp; Bot AI — không cần đăng nhập
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-slate-900/90 backdrop-blur border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
          {/* Connection status */}
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Trạng thái máy chủ</span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                connected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {reconnecting ? 'Đang khôi phục phiên chơi...' : connected ? 'Đã kết nối' : 'Đang kết nối...'}
            </span>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm px-3.5 py-2.5">
              {error}
            </div>
          )}

          {/* Display Name */}
          <div>
            <label htmlFor="playerName" className="block text-sm font-medium text-slate-300 mb-1.5">
              Tên hiển thị của bạn
            </label>
            <input
              id="playerName"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="VD: Minh, Hoàng, ProPoker..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
            />
          </div>

          {/* Create Room */}
          <button
            type="button"
            disabled={!connected || !playerName.trim() || busy}
            onClick={handleCreate}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-bold py-3.5 px-4 shadow-lg shadow-emerald-950/50 transition active:scale-[0.99]"
          >
            <PlusCircle className="w-5 h-5" />
            Tạo phòng mới
          </button>

          {/* Divider */}
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-800" />
            <span className="flex-shrink mx-3 text-xs uppercase tracking-wider text-slate-500">
              hoặc vào bằng mã phòng
            </span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          {/* Join Room */}
          <form onSubmit={handleJoin} className="flex gap-2">
            <input
              type="text"
              maxLength={6}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="Mã 6 ký tự"
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-center font-mono text-base font-bold tracking-[0.25em] text-amber-300 placeholder-slate-600 uppercase focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 transition"
            />
            <button
              type="submit"
              disabled={!connected || !playerName.trim() || roomCode.trim().length < 4 || busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 text-white font-semibold px-5 py-3 transition active:scale-[0.99]"
            >
              <LogIn className="w-4 h-4" />
              Vào bàn
            </button>
          </form>
        </div>

        {/* Highlights */}
        <div className="grid grid-cols-2 gap-2.5 mt-4 text-xs text-slate-400">
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2">
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Bàn 2 – 6 người chơi</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2">
            <Bot className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Bot AI thông minh</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Đếm ngược 30s / lượt</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0" />
            <span>Tự động Reconnect</span>
          </div>
        </div>
      </div>
    </div>
  );
}
