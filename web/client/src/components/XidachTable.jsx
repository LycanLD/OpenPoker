import { useEffect, useState } from 'react';
import { Coins, Eye, Hand, PlusCircle } from 'lucide-react';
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

function CardsRow({ seat, isSelf, animate = true }) {
  const count = seat.holeCards?.length ?? seat.cardCount ?? 0;
  if (!count) return null;
  const cardSize = seat.isDealer || isSelf ? 'sm' : 'xs';
  return (
    <div className="flex min-h-[44px] items-center justify-center gap-1">
      {Array.from({ length: count }).map((_, idx) => (
        <PlayingCard
          key={idx}
          card={seat.holeCards ? seat.holeCards[idx] : null}
          faceDown={!seat.holeCards}
          size={cardSize}
          highlight={Boolean(seat.isWinner)}
          animateDeal={animate}
          dealDelay={idx * 60}
        />
      ))}
    </div>
  );
}

function DeckBack({ className = '' }) {
  return (
    <div
      className={`card-back-pattern h-12 w-9 rounded-[5px] border border-white/75 shadow-[0_6px_14px_rgba(0,0,0,.45)] ${className}`}
    />
  );
}

function SeatCard({
  seat,
  isSelf,
  isActive,
  stage,
  viewerIsDealer,
  canReveal,
  canRevealSelf,
  onReveal,
}) {
  const { t, language } = useSettings();
  const result = seat.result;
  const inReveal = stage === 'REVEAL';

  let cardsArea = null;
  if (inReveal && !seat.revealed && !seat.isDealer && viewerIsDealer && canReveal) {
    cardsArea = (
      <button
        type="button"
        onClick={() => onReveal(`reveal:${seat.id}`)}
        className="group flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2 py-1.5 backdrop-blur-md transition hover:-translate-y-0.5 hover:border-sky-300/40 hover:bg-sky-400/10"
        aria-label={`${t('xidachReveal')} ${seat.name}`}
      >
        <div className="relative h-12 w-10 transition-transform duration-150 group-hover:-translate-y-0.5">
          <DeckBack className="absolute left-1 top-0 rotate-6 opacity-70" />
          <DeckBack className="absolute left-0 top-0 -rotate-3" />
        </div>
        <span className="inline-flex items-center gap-1 text-[9px] font-medium text-sky-200">
          <Eye className="size-3" />
          {t('xidachReveal')}
        </span>
      </button>
    );
  } else if (inReveal && seat.isDealer && !seat.revealed && viewerIsDealer && canRevealSelf) {
    cardsArea = (
      <div className="flex flex-col items-center gap-1">
        <CardsRow seat={seat} isSelf={isSelf} animate={false} />
        <button
          type="button"
          onClick={() => onReveal('reveal_self')}
          className="inline-flex items-center gap-1 rounded-full border border-sky-300/35 bg-sky-500/15 px-2 py-0.5 text-[9px] font-semibold text-sky-100 transition hover:bg-sky-500/25"
        >
          <Eye className="size-3" />
          {t('xidachRevealSelf')}
        </button>
      </div>
    );
  } else if (inReveal && !seat.revealed && !isSelf) {
    cardsArea = (
      <div className="flex min-h-[44px] flex-col items-center justify-center gap-0.5">
        <CardsRow seat={seat} isSelf={false} animate={false} />
        <span className="text-[9px] text-[#7c92af]">{t('xidachUnrevealed')}</span>
      </div>
    );
  } else {
    cardsArea = <CardsRow seat={seat} isSelf={isSelf} />;
  }

  return (
    <div
      className={`relative flex w-28 flex-col items-center gap-1.5 rounded-xl border bg-[#071120]/72 px-2 py-2 shadow-[0_10px_30px_rgba(0,0,0,.4)] backdrop-blur transition sm:w-36 ${
        seat.isWinner
          ? 'border-[#60a5fa]/75 ring-1 ring-[#60a5fa]/35'
          : isActive && stage === 'PLAYING'
            ? 'border-emerald-300/70 ring-1 ring-emerald-300/30'
            : seat.isDealer
              ? 'border-emerald-300/40'
              : 'border-white/10'
      } ${!seat.inHand ? 'opacity-60' : ''}`}
    >
      <div className="flex w-full items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
        <span className="truncate font-semibold text-[#eef4fc]">
          {seat.name}
          {seat.isDealer ? ' 👑' : ''}
        </span>
        <span className="shrink-0 rounded-full border border-[#7fb3ff]/25 bg-[#0c1b33] px-1.5 py-0.5 font-mono text-[9px] text-[#9ecbff] sm:text-[10px]">
          {formatNumber(seat.chips, language)}
        </span>
      </div>

      {cardsArea}

      <div className="flex w-full items-center justify-between gap-1 text-[9px] text-[#8ea3bf] sm:text-[10px]">
        <span className="truncate">
          {seat.isDealer ? t('dealer') : t('player')}
          {isSelf ? ` · ${t('you')}` : ''}
        </span>
        <span className="shrink-0">{seat.inHand ? seat.lastAction || '' : ''}</span>
      </div>

      <div className="flex min-h-[18px] flex-wrap items-center justify-center gap-1 text-[10px]">
        {seat.currentBet > 0 && (
          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#7fb3ff]/30 bg-black/35 px-1.5 py-0.5 font-medium text-[#cfe4ff]">
            <Coins className="size-2.5 text-[#9ecbff]" />
            {formatNumber(seat.currentBet, language)}
          </span>
        )}
        {seat.handLabel && (seat.revealed || stage === 'SHOWDOWN' || isSelf) && (
          <span
            className={`rounded-full border px-1.5 py-0.5 font-semibold ${
              seat.handKind === 'bust'
                ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                : 'border-white/10 bg-white/[0.04] text-[#dbeafe]'
            }`}
          >
            {seat.handLabel}
          </span>
        )}
      </div>

      {result && (
        <span
          className={`text-[10px] font-semibold ${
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
  const seats = gameState.seats.filter(Boolean);
  const mySeat = gameState.seats.find((seat) => seat && seat.id === gameState.myPlayerId);
  const isHost = gameState.hostId === gameState.myPlayerId;
  const valid = gameState.validActions;
  const viewerIsDealer = Boolean(mySeat && mySeat.isDealer);
  const isMyTurn = Boolean(valid && valid.type === 'xidach' && gameState.currentTurnPlayerId === gameState.myPlayerId);
  const isRevealTurn = Boolean(valid && valid.type === 'xidach-reveal');
  const activeSeat = gameState.seats[gameState.currentTurnSeatIndex];
  const activeTurnId = gameState.stage === 'PLAYING' ? gameState.currentTurnPlayerId || null : null;
  const dealerSeat = seats.find((seat) => seat.isDealer);
  const nextHandSec = useNextHandSeconds(gameState, serverOffsetMs);
  const canRebuy = mySeat && mySeat.chips <= 0 && (gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN');

  const revealTargets = isRevealTurn ? new Set(valid.targets.map((target) => target.id)) : new Set();

  const center = (
    <div className="relative flex flex-col items-center gap-2 px-3 text-center">
      <span className="rounded-full border border-emerald-300/25 bg-emerald-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100">
        {t('gameXidach')}
      </span>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7fb3ff]/30 bg-black/35 px-3 py-1 text-xs font-semibold text-[#cfe4ff]">
          <Coins className="size-3.5 text-[#9ecbff]" />
          {t('pot')}{' '}
          {formatNumber(
            gameState.showdownResult
              ? results.reduce((sum, item) => sum + Math.max(0, item.bet || 0), 0)
              : gameState.pot || 0,
            language
          )}
        </span>
        <span className="rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[10px] text-[#c6d6ea]">
          {t('xidachBet')}: {formatNumber(gameState.betAmount || 0, language)}
        </span>
      </div>
      <p className="max-w-[220px] text-[11px] text-[#8ea3bf]">
        {gameState.stage === 'WAITING'
          ? t('waitingForStart')
          : gameState.stage === 'SHOWDOWN'
            ? t('handOver', { number: gameState.handNumber })
            : gameState.stage === 'REVEAL'
              ? viewerIsDealer
                ? t('xidachRevealHint')
                : t('xidachWaitingReveal')
              : activeSeat
                ? activeSeat.id === gameState.myPlayerId
                  ? t('xidachYourTurn')
                  : t('waitingForPlayer', { name: activeSeat.name })
                : t('waitingForHost')}
      </p>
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
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_50%_at_50%_40%,rgba(16,185,129,.16),transparent_70%)]" />

        <GameTableSurface
          seats={seats}
          myPlayerId={gameState.myPlayerId}
          activeSeatId={activeTurnId}
          showDeck
          center={center}
          renderSeat={(seat, isSelf) => (
            <SeatCard
              seat={seat}
              isSelf={isSelf}
              isActive={activeTurnId === seat.id || (isRevealTurn && viewerIsDealer && seat.isDealer)}
              stage={gameState.stage}
              viewerIsDealer={viewerIsDealer}
              canReveal={revealTargets.has(seat.id)}
              canRevealSelf={Boolean(isRevealTurn && valid.canRevealSelf)}
              onReveal={(action) => onAction(action)}
            />
          )}
        />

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
        ) : isRevealTurn ? (
          <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
            <p className="text-center text-xs text-[#9fb0c8] sm:text-sm">{t('xidachRevealHint')}</p>
            {valid.canRevealSelf && (
              <GlassButton
                size="lg"
                surface="liquid"
                material="tinted"
                className="w-full max-w-sm rounded-2xl border border-sky-300/30 bg-sky-400/20 text-sky-50 shadow-[0_12px_34px_rgba(56,189,248,.22)] backdrop-blur-xl"
                icon={<Eye className="size-4" />}
                iconPosition="start"
                disabled={actionPending}
                onClick={() => onAction('reveal_self')}
              >
                {t('xidachRevealSelf')}
              </GlassButton>
            )}
          </div>
        ) : isMyTurn ? (
          <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
            <p className="text-sm font-semibold text-[#dbeafe]">
              {valid.isDealer ? `${t('dealer')} · ` : ''}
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
                : gameState.stage === 'REVEAL'
                  ? t('xidachWaitingReveal')
                  : activeSeat
                    ? t('waitingForPlayer', { name: activeSeat.name })
                    : t('waitingForHost')}
          </p>
        )}
      </div>
    </div>
  );
}
