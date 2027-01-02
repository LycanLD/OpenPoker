import { useState } from 'react';
import { Coins, Copy, Play, Plus, Users, Wifi, WifiOff } from 'lucide-react';
import { GlassButton, GlassCard } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { GUEST_STARTING_CHIPS, useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { copyText, formatNumber, translateServerError } from '../lib/format';
import GameModeSelector, { GAME_MODES } from './GameModeSelector';

function StatCard({ label, value, tone = 'neutral' }) {
  const toneClass =
    tone === 'positive'
      ? 'text-[#93c5fd]'
      : tone === 'negative'
        ? 'text-[#f3a6a6]'
        : 'text-[#edf3fb]';
  return (
    <GlassCard surface="frosted" material="tinted" className="min-w-0 rounded-2xl border border-white/10 bg-[#0b162a]/70 p-4 backdrop-blur-xl">
      <p className="truncate text-[11px] font-medium uppercase tracking-[0.12em] text-[#8ea3bf]">{label}</p>
      <p className={`mt-2 text-xl font-semibold tracking-[-0.03em] tabular-nums ${toneClass}`}>{value}</p>
    </GlassCard>
  );
}

export default function Lobby({ connected, reconnecting, error, onCreateRoom, onJoinRoom }) {
  const { user, stats, wallet } = useAuth();
  const { t, language } = useSettings();
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [gameMode, setGameMode] = useState(() => {
    try {
      const saved = localStorage.getItem('openpoker_game_mode');
      return GAME_MODES.some((mode) => mode.id === saved) ? saved : 'holdem';
    } catch {
      return 'holdem';
    }
  });
  const selectedMode = GAME_MODES.find((mode) => mode.id === gameMode) || GAME_MODES[0];

  const chooseMode = (mode) => {
    setGameMode(mode);
    try {
      localStorage.setItem('openpoker_game_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  const handleCreate = async (event) => {
    if (busy || !user) return;
    setBusy(true);
    await onCreateRoom(user.displayName, event.currentTarget, gameMode);
    setBusy(false);
  };

  const handleJoin = async (event) => {
    event.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (busy || code.length < 4) return;
    setBusy(true);
    await onJoinRoom(code, user.displayName, event.nativeEvent.submitter || event.currentTarget);
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[#f0f5fc]">{t('lobby')}</h1>
          <p className="mt-1 text-sm text-[#94a8c4]">
            {user.isGuest
              ? `${t('guestMode')} · ${formatNumber(GUEST_STARTING_CHIPS, language)} ${t('chips')}`
              : `${t('playingAs', { name: user.displayName })} · ${formatNumber(wallet?.balance ?? 0, language)} ${t('chips')}`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#94a8c4]">
          {connected ? (
            <Wifi className="size-3.5 text-[#7dd3fc]" />
          ) : (
            <WifiOff className="size-3.5 text-[#f0b36b]" />
          )}
          <span>
            {reconnecting
              ? t('statusReconnecting')
              : connected
                ? t('statusConnected')
                : t('statusConnecting')}
          </span>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {translateServerError(error, t)}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t('handsPlayed')} value={formatNumber(stats?.handsPlayed ?? 0, language)} />
        <StatCard label={t('handsWon')} value={formatNumber(stats?.handsWon ?? 0, language)} />
        <StatCard
          label={t('netChips')}
          value={formatNumber(stats?.chipsNet ?? 0, language)}
          tone={(stats?.chipsNet ?? 0) > 0 ? 'positive' : (stats?.chipsNet ?? 0) < 0 ? 'negative' : 'neutral'}
        />
        <StatCard label={t('bestHand')} value={formatNumber(stats?.bestHandNet ?? 0, language)} />
      </section>

      <GameModeSelector value={gameMode} onChange={chooseMode} />

      <section className="grid gap-4 lg:grid-cols-2">
        <GlassCard surface="frosted" material="tinted" className="flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl sm:p-6">
          <div>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl border border-[#7fb3ff]/25 bg-[#0c1b33] text-[#9ecbff]">
                <Plus className="size-5" />
              </div>
              <span
                className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold"
                style={{ color: selectedMode.accent }}
              >
                {t(selectedMode.nameKey)}
              </span>
            </div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#f0f5fc]">{t('createRoomTitle')}</h2>
            <p className="mt-1 max-w-sm text-sm leading-relaxed text-[#8ea3bf]">{t('createRoomSubtitle')}</p>
          </div>
          <GlassButton
            size="lg"
            material="tinted"
            className="w-full bg-[#2563eb] text-white sm:w-auto"
            icon={<Play className="size-4" />}
            iconPosition="start"
            onClick={handleCreate}
            disabled={!connected || busy}
          >
            {busy ? t('loading') : t('createRoom')}
          </GlassButton>
        </GlassCard>

        <form className="contents" onSubmit={handleJoin}>
          <GlassCard surface="frosted" material="tinted" className="flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl sm:p-6">
          <div>
            <div className="mb-4 flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#c9d8ee]">
              <Users className="size-5" />
            </div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#f0f5fc]">{t('joinRoomTitle')}</h2>
            <p className="mt-1 max-w-sm text-sm leading-relaxed text-[#8ea3bf]">{t('joinRoomSubtitle')}</p>
          </div>

          <div className="flex flex-col gap-2 @container sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <GlassInput
                aria-label={t('roomCode')}
                size="lg"
                value={roomCode}
                onValueChange={(value) =>
                  setRoomCode(String(value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                placeholder={t('roomCodePlaceholder')}
                className="w-full"
                inputClassName="font-mono uppercase tracking-[0.22em]"
                maxLength={6}
                clearable={false}
              />
            </div>
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="bg-[#1e3a6b] text-[#e8f1fc]"
              disabled={!connected || busy || roomCode.trim().length < 4}
            >
              {t('joinRoom')}
            </GlassButton>
          </div>
          </GlassCard>
        </form>
      </section>

      {user.isGuest ? (
        <GlassCard surface="frosted" material="tinted" className="rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#eef4fc]">{t('guestHistory')}</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-[#8ea3bf]">
                {t('guestNoFriends')}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#7fb3ff]/25 bg-[#0a1628] px-3 py-1 text-xs font-medium text-[#a8c9ff]">
              <Coins className="size-3.5" />
              {formatNumber(GUEST_STARTING_CHIPS, language)} {t('chips')}
            </span>
          </div>

          {stats?.recent?.length ? (
            <ul className="mt-4 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02]">
              {stats.recent.map((item, index) => (
                <li
                  key={`${item.roomCode}-${item.handNumber}-${item.at}-${index}`}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#eef4fc]">
                      {t('room')} {item.roomCode} · {t('hand')} #{item.handNumber}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#8ea3bf]">
                      {new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      }).format(item.at)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-semibold tabular-nums ${
                      item.net > 0
                        ? 'text-[#93c5fd]'
                        : item.net < 0
                          ? 'text-[#f3a6a6]'
                          : 'text-[#e8eef8]'
                    }`}
                  >
                    {item.net > 0 ? '+' : ''}
                    {formatNumber(item.net, language)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-sm text-[#8ea3bf]">
              {t('guestHistoryEmpty')}
            </p>
          )}
        </GlassCard>
      ) : (
        <GlassCard surface="frosted" material="tinted" className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-sm font-semibold text-[#eef4fc]">{t('friends')}</h2>
            <p className="mt-1 text-sm text-[#8ea3bf]">{t('noFriendsHint')}</p>
          </div>
          <div className="flex items-center gap-2">
            <GlassButton
              size="md"
              icon={<Copy className="size-4" />}
              iconPosition="start"
              onClick={async () => {
                if (await copyText(user.username)) {
                  // copied state is intentionally quiet; the action is non-destructive
                }
              }}
            >
              @{user.username}
            </GlassButton>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
