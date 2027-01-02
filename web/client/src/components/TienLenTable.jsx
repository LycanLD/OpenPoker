import { useEffect, useMemo, useState } from 'react';
import { Coins, Hand, Play, SkipForward } from 'lucide-react';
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

function TienLenSeat({ seat, isSelf, isTurn, passed, passedSeatIndices }) {
  const { t, language } = useSettings();
  const count = seat.cardCount ?? 0;
  return (
    <div
      className={`relative flex w-24 flex-col items-center gap-1 rounded-xl border bg-[#071120]/72 px-2 py-1.5 shadow-[0_10px_30px_rgba(0,0,0,.4)] backdrop-blur sm:w-32 ${
        isTurn
          ? 'border-sky-400/70 ring-1 ring-sky-400/30'
          : seat.isWinner
            ? 'border-amber-300/70 ring-1 ring-amber-300/30'
            : 'border-white/10'
      } ${passed ? 'opacity-60' : ''}`}
    >
      <div className="flex w-full items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
        <span className="truncate font-semibold text-[#eef4fc]">{seat.name}</span>
        {seat.finishRank && (
          <span className="shrink-0 rounded-full border border-amber-300/30 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-100">
            #{seat.finishRank}
          </span>
        )}
      </div>
      <div className="flex w-full items-center justify-between gap-1 text-[9px] text-[#8ea3bf] sm:text-[10px]">
        <span className="font-mono text-[#9ecbff]">{formatNumber(seat.chips, language)}</span>
        <span>{t('tienLenCardsLeft', { count })}</span>
      </div>
      {!isSelf && count > 0 && (
        <div className="flex -space-x-2">
          {Array.from({ length: Math.min(count, 5) }).map((_, idx) => (
            <span
              key={idx}
              className="card-back-pattern h-7 w-4 rounded-[3px] border border-white/60 shadow-[0_3px_8px_rgba(0,0,0,.35)]"
            />
          ))}
        </div>
      )}
      {isSelf && <span className="text-[9px] font-medium text-sky-200">{t('you')}</span>}
      {seat.lastAction && (
        <span className="max-w-full truncate text-[9px] text-[#7c92af]">{seat.lastAction}</span>
      )}
      {passedSeatIndices?.includes(seat.seatIndex) && (
        <span className="text-[9px] font-medium text-[#94a8c4]">{t('tienLenPass')}</span>
      )}
    </div>
  );
}

export default function TienLenTable({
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
  const seats = gameState.seats.filter(Boolean);
  const mySeat = seats.find((seat) => seat.id === gameState.myPlayerId) || null;
  const isHost = gameState.hostId === gameState.myPlayerId;
  const valid = gameState.validActions;
  const isMyTurn = Boolean(valid && gameState.currentTurnPlayerId === gameState.myPlayerId);
  const activeSeat = gameState.seats[gameState.currentTurnSeatIndex];
  const nextHandSec = useNextHandSeconds(gameState, serverOffsetMs);
  const [selected, setSelected] = useState([]);
  const handKey = mySeat?.holeCards?.join(',') || '';

  useEffect(() => {
    setSelected([]);
  }, [gameState.handNumber, handKey, gameState.currentTurnPlayerId, gameState.stage]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const toggleCard = (card) => {
    setSelected((current) => (current.includes(card) ? current.filter((item) => item !== card) : [...current, card]));
  };
  const tableSeat = gameState.tablePlay
    ? seats.find((seat) => seat.id === gameState.tablePlay.playerId)
    : null;
  const results = gameState.showdownResult?.results || [];
  const canRebuy = mySeat && mySeat.chips <= 0 && (gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN');

  const center = gameState.tablePlay ? (
    <div className="flex flex-col items-center gap-1.5 px-2 text-center">
      <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#8ea3bf]">
        {t('tienLenLastPlay')} · {tableSeat?.name || ''} · {gameState.tablePlay.label}
      </p>
      <div className="flex max-w-[220px] flex-wrap items-center justify-center gap-1 sm:max-w-[300px]">
        {gameState.tablePlay.cards.map((card, idx) => (
          <PlayingCard key={`${card}-${idx}`} card={card} size="sm" highlight />
        ))}
      </div>
    </div>
  ) : (
    <div className="px-3 text-center">
      <p className="text-sm font-medium text-[#c8d7ea]">
        {gameState.stage === 'PLAYING'
          ? t('tienLenLead')
          : gameState.stage === 'SHOWDOWN'
            ? t('handOver', { number: gameState.handNumber })
            : t('waitingForStart')}
      </p>
      {gameState.stage === 'PLAYING' && (
        <p className="mt-1 text-xs text-[#7c92af]">{t('tienLenLeadHint')}</p>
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

      <main className="relative flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto p-2 sm:p-3">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_50%_at_50%_45%,rgba(244,63,94,.15),transparent_70%)]" />

        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="rounded-full border border-rose-300/25 bg-rose-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-100">
            {t('gameTienLen')}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#7fb3ff]/30 bg-black/30 px-2.5 py-0.5 font-semibold text-[#cfe4ff]">
            <Coins className="size-3 text-[#9ecbff]" />
            {t('pot')}{' '}
            {formatNumber(
              gameState.showdownResult
                ? results.reduce((sum, item) => sum + Math.max(0, item.payout || 0), 0)
                : gameState.pot || 0,
              language
            )}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-[10px] text-[#9fb0c8]">
            {t('tienLenAnte')}: {formatNumber(gameState.anteAmount || 0, language)}
          </span>
        </div>

        {gameState.stage !== 'WAITING' && (
          <GameTableSurface
            seats={seats}
            myPlayerId={gameState.myPlayerId}
            activeSeatId={gameState.currentTurnPlayerId || null}
            center={center}
            heightClass="h-[330px] md:h-[400px]"
            renderSeat={(seat, isSelf) => (
              <TienLenSeat
                seat={seat}
                isSelf={isSelf}
                isTurn={gameState.currentTurnPlayerId === seat.id}
                passed={gameState.passedSeatIndices?.includes(seat.seatIndex)}
                passedSeatIndices={gameState.passedSeatIndices}
              />
            )}
          />
        )}

        {gameState.stage === 'WAITING' && (
          <div className="mt-8 rounded-2xl border border-white/10 bg-black/20 px-5 py-6 text-center">
            <p className="text-sm text-[#c8d7ea]">{t('waitingForStart')}</p>
          </div>
        )}

        {gameState.stage === 'SHOWDOWN' && results.length > 0 && (
          <div className="flex w-full max-w-3xl flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-300/20 bg-black/35 p-2 text-[11px]">
            {results.map((item) => (
              <span
                key={item.playerId}
                className={`rounded-full border px-2.5 py-1 ${
                  item.rank === 1
                    ? 'border-amber-300/40 bg-amber-500/15 text-amber-100'
                    : item.net > 0
                      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-white/10 bg-white/[0.03] text-[#c8d7ea]'
                }`}
              >
                #{item.rank} {item.name}
                {item.net !== 0
                  ? ` (${item.net > 0 ? '+' : ''}${formatNumber(item.net, language)})`
                  : ''}
              </span>
            ))}
            {nextHandSec !== null && nextHandSec > 0 && (
              <span className="w-full text-center text-[10px] text-[#8ea3bf]">
                {t('nextHandIn', { seconds: nextHandSec })}
              </span>
            )}
          </div>
        )}

        {mySeat && gameState.stage === 'PLAYING' && (
          <div className="flex w-full max-w-5xl shrink-0 flex-col items-center gap-1.5 rounded-2xl border border-white/[0.06] bg-[#050c18]/90 px-2 py-2">
            <div className="flex w-full items-center justify-between gap-2 text-[10px] text-[#8ea3bf]">
              <span>
                {mySeat.name} · {t('tienLenCardsLeft', { count: mySeat.cardCount ?? 0 })}
                {gameState.mustPlay3S && mySeat.holeCards?.includes('3s')
                  ? ` · ${t('tienLenMust3S')}`
                  : ''}
              </span>
              <span className="font-mono text-[#9ecbff]">
                {formatNumber(mySeat.chips, language)} {t('chips')}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1">
              {(mySeat.holeCards || []).map((card) => {
                const isSelected = selectedSet.has(card);
                return (
                  <button
                    key={card}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleCard(card)}
                    className={`rounded-[6px] transition-transform duration-150 ${
                      isSelected ? '-translate-y-2' : 'hover:-translate-y-1'
                    }`}
                  >
                    <PlayingCard card={card} size="sm" highlight={isSelected} />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>

      <div className="w-full shrink-0 border-t border-white/[0.07] bg-[#060b16]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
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
          <div className="mx-auto flex max-w-2xl flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <GlassButton
                size="lg"
                material="tinted"
                className="w-full bg-[#e11d48] text-white"
                icon={<Play className="size-4" />}
                iconPosition="start"
                disabled={actionPending || selected.length === 0}
                onClick={() => onAction('play', 0, selected)}
              >
                {t('tienLenPlay')} {selected.length > 0 ? `(${selected.length})` : ''}
              </GlassButton>
              <GlassButton
                size="lg"
                material="tinted"
                className="w-full bg-[#334155] text-white"
                icon={<SkipForward className="size-4" />}
                iconPosition="start"
                disabled={actionPending || !valid.canPass}
                onClick={() => onAction('pass')}
              >
                {t('tienLenPass')}
              </GlassButton>
            </div>
            {valid.mustPlay3S && (
              <p className="text-center text-[11px] text-amber-200">{t('tienLenMust3S')}</p>
            )}
          </div>
        ) : (
          <p className="flex items-center justify-center gap-2 text-center text-xs text-[#8ea3bf] sm:text-sm">
            <Hand className="size-4" />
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
