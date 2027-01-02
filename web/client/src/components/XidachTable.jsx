import { useEffect, useState } from 'react';
import { Coins, Hand, PlusCircle } from 'lucide-react';
import TopBar from './TopBar';
import PlayingCard from './PlayingCard';
import { GlassButton } from '@/components/liquid-glass';
import { useSettings } from '../context/SettingsContext';
import { formatNumber, translateServerError } from '../lib/format';

function useNextHandSeconds(gameState, serverOffsetMs) {
  const [seconds, setSeconds] = useState(null);
  useEffect(() => {
    if (!gameState.nextHandDeadline) {
      setSeconds(null);
      return undefined;
    }
    const tick = () => {
      const ms = Math.max(0, gameState.nextHandDeadline - (Date.now() + serverOffsetMs));
      setSeconds(Math.ceil(ms / 1000));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [gameState.nextHandDeadline, serverOffsetMs]);
  return seconds;
}

function CardsRow({ seat, size = 'sm' }) {
  const count = seat.holeCards?.length ?? seat.cardCount ?? 0;
  if (!count) return null;
  return (
    <div className="flex items-center justify-center gap-1">
      {Array.from({ length: count }).map((_, idx) => (
        <PlayingCard
          key={idx}
          card={seat.holeCards ? seat.holeCards[idx] : null}
          faceDown={!seat.holeCards}
          size={size}
          highlight={Boolean(seat.isWinner)}
        />
      ))}
    </div>
  );
}

function SeatCard({ seat, isSelf }) {
  const { t, language } = useSettings();
  const result = seat.result;
  return (
    <div
      className={`relative flex min-w-0 flex-col items-center gap-2 rounded-2xl border bg-[#071120]/90 p-3 shadow-[0_10px_30px_rgba(0,0,0,.35)] backdrop-blur transition ${
        seat.isWinner
          ? 'border-[#60a5fa]/70 ring-1 ring-[#60a5fa]/35'
          : seat.isDealer
            ? 'border-emerald-300/45'
            : 'border-white/10'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-semibold text-[#eef4fc]">{seat.name}</span>
        <span className="shrink-0 rounded-full border border-[#7fb3ff]/25 bg-[#0c1b33] px-2 py-0.5 font-mono text-[10px] text-[#9ecbff]">
          {formatNumber(seat.chips, language)}
        </span>
      </div>
      <div className="flex w-full items-center justify-between gap-2 text-[10px] text-[#8ea3bf]">
        <span>{seat.isDealer ? t('dealer') : t('player')}{isSelf ? ` · ${t('you')}` : ''}</span>
        <span>{seat.inHand ? seat.lastAction || '' : ''}</span>
      </div>
      <CardsRow seat={seat} size={seat.isDealer ? 'md' : 'sm'} />
      <div className="flex items-center gap-2 text-[11px]">
        {seat.currentBet > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#7fb3ff]/30 bg-black/35 px-2 py-0.5 font-medium text-[#cfe4ff]">
            <Coins className="size-3 text-[#9ecbff]" />
            {formatNumber(seat.currentBet, language)}
          </span>
        )}
        {seat.handLabel && (
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-semibold text-[#dbeafe]">
            {seat.handLabel}
          </span>
        )}
      </div>
      {result && (
        <span
          className={`text-[11px] font-semibold ${
            result.net > 0 ? 'text-emerald-300' : result.net < 0 ? 'text-rose-300' : 'text-[#94a8c4]'
          }`}
        >
          {result.net > 0 ? '+' : ''}
          {formatNumber(result.net, language)}
        </span>
      )}
    </div>
  );
}

export default function XidachTable({
  gameState,
  connected,
  reconnecting,
  serverOffsetMs,
  error,
  actionPending,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onRebuy,
  onAction,
  onLeaveRoom,
}) {
  const { t, language } = useSettings();
  const results = gameState.showdownResult?.results || [];
  const orderedSeats = [...gameState.seats.filter(Boolean)].sort((a, b) => {
    if (a.isDealer !== b.isDealer) return a.isDealer ? -1 : 1;
    return a.seatIndex - b.seatIndex;
  });
  const mySeat = gameState.seats.find((seat) => seat && seat.id === gameState.myPlayerId);
  const isHost = gameState.hostId === gameState.myPlayerId;
  const valid = gameState.validActions;
  const isMyTurn = Boolean(valid && gameState.currentTurnPlayerId === gameState.myPlayerId);
  const activeSeat = gameState.seats[gameState.currentTurnSeatIndex];
  const nextHandSec = useNextHandSeconds(gameState, serverOffsetMs);
  const canRebuy = mySeat && mySeat.chips <= 0 && (gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN');

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#060b16]">
      <TopBar
        gameState={gameState}
        connected={connected}
        reconnecting={reconnecting}
        isHost={isHost}
        onAddBot={onAddBot}
        onRemoveBot={onRemoveBot}
        onStartGame={onStartGame}
        onLeaveRoom={onLeaveRoom}
      />

      {error && (
        <div className="z-30 shrink-0 border-b border-rose-400/20 bg-rose-950/70 px-3 py-1.5 text-center text-xs font-medium text-rose-100">
          {translateServerError(error, t)}
        </div>
      )}

      <main className="relative flex flex-1 flex-col items-center gap-4 overflow-y-auto p-3 sm:p-5">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_50%_at_50%_40%,rgba(16,185,129,.16),transparent_70%)]" />

        <div className="flex w-full max-w-4xl flex-wrap items-center justify-center gap-2">
          <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#c6d6ea]">
            {t('gameXidach')}
          </span>
          {gameState.handNumber > 0 && (
            <span className="text-xs text-[#8ea3bf]">
              {t('hand')} #{gameState.handNumber}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7fb3ff]/30 bg-black/30 px-3 py-1 text-xs font-semibold text-[#cfe4ff]">
            <Coins className="size-3.5 text-[#9ecbff]" />
            {t('pot')} {formatNumber(gameState.pot || 0, language)}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-[#9fb0c8]">
            {t('xidachBet')}: {formatNumber(gameState.betAmount || 0, language)}
          </span>
        </div>

        {gameState.stage === 'SHOWDOWN' && results.length > 0 && (
          <div className="w-full max-w-4xl rounded-2xl border border-[#7fb3ff]/25 bg-black/40 p-3 text-xs">
            <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9ecbff]">
              {t('gameResults')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {results.map((item) => (
                <span
                  key={item.playerId}
                  className={`rounded-full border px-3 py-1 font-medium ${
                    item.net > 0
                      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                      : item.net < 0
                        ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                        : 'border-white/10 bg-white/[0.03] text-[#c8d7ea]'
                  }`}
                >
                  {item.name}
                  {item.isDealer ? ` · ${t('dealer')}` : ''}: {item.label}
                  {typeof item.net === 'number' && item.net !== 0
                    ? ` (${item.net > 0 ? '+' : ''}${formatNumber(item.net, language)})`
                    : ''}
                </span>
              ))}
            </div>
            {nextHandSec !== null && nextHandSec > 0 && (
              <p className="mt-2 text-center text-[11px] text-[#8ea3bf]">
                {t('nextHandIn', { seconds: nextHandSec })}
              </p>
            )}
          </div>
        )}

        <div className="grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {orderedSeats.map((seat) => (
            <SeatCard key={seat.id} seat={seat} isSelf={seat.id === gameState.myPlayerId} />
          ))}
        </div>

        {gameState.stage === 'WAITING' && (
          <p className="text-sm text-[#8ea3bf]">{t('waitingForStart')}</p>
        )}
      </main>

      <div className="w-full shrink-0 border-t border-white/[0.07] bg-[#060b16]/95 px-3 py-3 backdrop-blur-xl sm:px-5">
        {canRebuy ? (
          <div className="flex justify-center">
            <GlassButton
              size="lg"
              material="tinted"
              className="bg-[#2563eb] text-white"
              icon={<Coins className="size-4" />}
              iconPosition="start"
              onClick={onRebuy}
            >
              {t('rebuy', { amount: formatNumber(gameState.startingChips, language) })}
            </GlassButton>
          </div>
        ) : isMyTurn ? (
          <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
            <p className="text-sm font-semibold text-[#dbeafe]">
              {t('xidachYourTotal', { total: valid.total })}
              {valid.canStand ? '' : ` · ${t('xidachNeed16')}`}
            </p>
            <div className="grid w-full grid-cols-2 gap-2">
              <GlassButton
                size="lg"
                material="tinted"
                className="w-full bg-[#047857] text-white"
                icon={<PlusCircle className="size-4" />}
                iconPosition="start"
                disabled={actionPending || !valid.canHit}
                onClick={() => onAction('hit')}
              >
                {t('xidachHit')}
              </GlassButton>
              <GlassButton
                size="lg"
                material="tinted"
                className="w-full bg-[#1e40af] text-white"
                icon={<Hand className="size-4" />}
                iconPosition="start"
                disabled={actionPending || !valid.canStand}
                onClick={() => onAction('stand')}
              >
                {t('xidachStand')}
              </GlassButton>
            </div>
          </div>
        ) : (
          <p className="text-center text-xs text-[#8ea3bf] sm:text-sm">
            {gameState.stage === 'WAITING'
              ? t('waitingForStart')
              : gameState.stage === 'SHOWDOWN'
                ? t('handOver', { number: gameState.handNumber })
                : activeSeat
                  ? t('waitingForPlayer', { name: activeSeat.name })
                  : t('waitingForHost')}
          </p>
        )}
      </div>
    </div>
  );
}
