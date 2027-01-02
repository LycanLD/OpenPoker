import { useEffect, useState } from 'react';
import { Coins } from 'lucide-react';
import TopBar from './TopBar';
import PlayingCard from './PlayingCard';
import GameTableSurface from './GameTableSurface';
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

function SeatCard({ seat, isSelf }) {
  const { language } = useSettings();
  const count = seat.holeCards?.length ?? 0;
  const result = seat.result;
  return (
    <div
      className={`relative flex w-32 flex-col items-center gap-1.5 rounded-xl border bg-[#071120]/72 px-2 py-2 shadow-[0_10px_30px_rgba(0,0,0,.4)] backdrop-blur sm:w-40 ${
        seat.isWinner ? 'border-amber-300/75 ring-1 ring-amber-300/35' : 'border-white/10'
      } ${!seat.inHand ? 'opacity-60' : ''}`}
    >
      <div className="flex w-full items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
        <span className="truncate font-semibold text-[#eef4fc]">{seat.name}</span>
        <span className="shrink-0 rounded-full border border-[#7fb3ff]/25 bg-[#0c1b33] px-1.5 py-0.5 font-mono text-[9px] text-[#9ecbff] sm:text-[10px]">
          {formatNumber(seat.chips, language)}
        </span>
      </div>

      <div className="flex min-h-[56px] items-center justify-center gap-1">
        {count > 0 ? (
          (seat.holeCards || Array.from({ length: 3 })).map((card, idx) => (
            <PlayingCard
              key={idx}
              card={card || null}
              faceDown={!seat.holeCards}
              size="sm"
              highlight={Boolean(seat.isWinner)}
              animateDeal
              dealDelay={idx * 70}
            />
          ))
        ) : (
          <span className="text-[11px] text-[#6f819a]">—</span>
        )}
      </div>

      <div className="flex min-h-[18px] flex-wrap items-center justify-center gap-1 text-[10px]">
        {seat.handLabel && (
          <span className="rounded-full border border-amber-300/25 bg-amber-500/10 px-1.5 py-0.5 font-semibold text-amber-100">
            {seat.handLabel}
          </span>
        )}
        {isSelf && !seat.handLabel && <span className="text-[#7c92af]">{seat.name}</span>}
        {result && (
          <span
            className={`font-semibold ${
              result.net > 0 ? 'text-emerald-300' : result.net < 0 ? 'text-rose-300' : 'text-[#94a8c4]'
            }`}
          >
            {result.net > 0 ? '+' : ''}
            {formatNumber(result.net, language)}
          </span>
        )}
      </div>
    </div>
  );
}

export default function BacaoTable({
  gameState,
  connected,
  reconnecting,
  serverOffsetMs,
  error,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onRebuy,
  onLeaveRoom,
}) {
  const { t, language } = useSettings();
  const seats = gameState.seats.filter(Boolean);
  const mySeat = gameState.seats.find((seat) => seat && seat.id === gameState.myPlayerId);
  const isHost = gameState.hostId === gameState.myPlayerId;
  const results = gameState.showdownResult?.results || [];
  const winners = seats.filter((seat) => gameState.showdownResult?.winners?.includes(seat.id));
  const nextHandSec = useNextHandSeconds(gameState, serverOffsetMs);
  const canRebuy = mySeat && mySeat.chips <= 0 && gameState.stage === 'SHOWDOWN';

  const center = (
    <div className="relative flex flex-col items-center gap-2 px-3 text-center">
      <span className="rounded-full border border-amber-300/25 bg-amber-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-100">
        {t('gameBacao')}
      </span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7fb3ff]/30 bg-black/35 px-3 py-1 text-xs font-semibold text-[#cfe4ff]">
        <Coins className="size-3.5 text-[#9ecbff]" />
        {t('bacaoAnte')}: {formatNumber(gameState.anteAmount || 0, language)}
      </span>
      {gameState.stage === 'SHOWDOWN' && winners.length > 0 ? (
        <p className="max-w-[230px] text-xs font-semibold text-amber-100">
          {t('bacaoWinners', { names: winners.map((seat) => seat.name).join(', ') })}
        </p>
      ) : (
        <p className="max-w-[220px] text-[11px] text-[#8ea3bf]">
          {gameState.stage === 'WAITING' ? t('waitingForStart') : t('bacaoRulesHint')}
        </p>
      )}
      {gameState.stage === 'SHOWDOWN' && nextHandSec !== null && nextHandSec > 0 && (
        <p className="text-[10px] text-[#8ea3bf]">{t('nextHandIn', { seconds: nextHandSec })}</p>
      )}
    </div>
  );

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

      <main className="relative flex flex-1 flex-col items-center gap-3 overflow-y-auto p-2 sm:p-4">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_50%_at_50%_40%,rgba(251,191,36,.14),transparent_70%)]" />

        {gameState.stage === 'WAITING' ? (
          <div className="mt-8 rounded-2xl border border-white/10 bg-black/20 px-5 py-6 text-center">
            <p className="text-sm text-[#c8d7ea]">{t('waitingForStart')}</p>
            <p className="mt-1 text-xs text-[#8ea3bf]">{t('bacaoRulesHint')}</p>
          </div>
        ) : (
          <GameTableSurface
            seats={seats}
            myPlayerId={gameState.myPlayerId}
            showDeck
            center={center}
            renderSeat={(seat, isSelf) => <SeatCard seat={seat} isSelf={isSelf} />}
          />
        )}

        {gameState.stage === 'SHOWDOWN' && results.length > 0 && (
          <div className="w-full max-w-4xl rounded-2xl border border-amber-300/20 bg-black/35 p-3 text-xs">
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
                  {item.name}: {item.label}
                  {item.net !== 0
                    ? ` (${item.net > 0 ? '+' : ''}${formatNumber(item.net, language)})`
                    : ''}
                </span>
              ))}
            </div>
          </div>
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
        ) : (
          <p className="text-center text-xs text-[#8ea3bf] sm:text-sm">
            {gameState.stage === 'WAITING'
              ? t('waitingForStart')
              : gameState.stage === 'SHOWDOWN'
                ? t('handOver', { number: gameState.handNumber })
                : t('waitingForHost')}
          </p>
        )}
      </div>
    </div>
  );
}
