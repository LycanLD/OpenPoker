import { useEffect, useState } from 'react';
import { Bot, Coins, Crown, WifiOff, X } from 'lucide-react';
import PlayingCard from './PlayingCard';
import { useSettings } from '../context/SettingsContext';
import {
  formatNumber,
  translateAction,
  translateHandEvaluation,
} from '../lib/format';

function actionTone(actionText) {
  const lower = String(actionText || '').toLowerCase();
  if (lower.includes('fold') || lower.includes('bỏ')) return 'border-rose-400/25 bg-rose-500/10 text-rose-200';
  if (lower.includes('all-in')) return 'border-[#7fb3ff]/30 bg-[#7fb3ff]/10 text-[#cfe4ff]';
  if (lower.includes('raise') || lower.includes('bet')) {
    return 'border-amber-400/25 bg-amber-500/10 text-amber-100';
  }
  if (lower.includes('check') || lower.includes('call')) {
    return 'border-sky-400/25 bg-sky-500/10 text-sky-100';
  }
  return 'border-white/10 bg-white/[0.04] text-[#c3d3e8]';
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
  const { t, language } = useSettings();
  const [remainingMs, setRemainingMs] = useState(0);

  useEffect(() => {
    if (!isCurrentTurn || !turnDeadline) {
      setRemainingMs(0);
      return undefined;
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
          compact ? 'w-24 px-2 py-2' : 'w-32 px-3 py-3 sm:w-36'
        } rounded-xl border border-dashed border-white/10 bg-black/15 text-center text-[11px] text-[#7c92af]`}
      >
        {t('seatEmpty')}
      </div>
    );
  }

  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct =
    isCurrentTurn && turnDeadline && turnDurationMs > 0
      ? Math.max(0, Math.min(100, (remainingMs / turnDurationMs) * 100))
      : 0;

  const urgent = remainingMs <= 5000;
  const warning = remainingMs <= 10000;
  const timerTone = urgent ? 'bg-rose-400' : warning ? 'bg-amber-300' : 'bg-sky-400';
  const timerText = urgent ? 'text-rose-300' : warning ? 'text-amber-200' : 'text-sky-200';

  const hasVisibleCards = player.holeCards && player.holeCards.length === 2;
  const showHoleCards = player.hasCards || hasVisibleCards;
  const cardSize = isSelf ? 'md' : compact ? 'xs' : 'sm';
  const reveal = Boolean(player.handEvaluation) && hasVisibleCards;

  return (
    <div className={`relative flex select-none flex-col items-center ${player.folded ? 'opacity-55' : ''}`}>
      {player.currentBet > 0 && (
        <div className="mb-1 inline-flex items-center gap-1 rounded-full border border-[#7fb3ff]/30 bg-black/35 px-2 py-0.5 text-[11px] font-semibold text-[#cfe4ff]">
          <Coins className="size-3 text-[#9ecbff]" />
          <span>{formatNumber(player.currentBet, language)}</span>
        </div>
      )}

      {showHoleCards && (
        <div
          className={`z-10 flex items-center justify-center ${
            isSelf ? '-mb-2.5 gap-1.5' : '-mb-2 gap-1'
          }`}
        >
          {[0, 1].map((slot) => (
            <PlayingCard
              key={slot}
              card={hasVisibleCards ? player.holeCards[slot] : null}
              faceDown={!hasVisibleCards}
              size={cardSize}
              highlight={isWinner}
              animateDeal
              dealDelay={(isSelf ? 40 : 100) + slot * 70}
              reveal={reveal}
            />
          ))}
        </div>
      )}

      <div
        className={`relative z-20 ${
          isSelf ? 'w-44 sm:w-52' : compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'
        } rounded-xl border bg-[#071120]/90 px-2.5 pb-2 pt-2.5 shadow-[0_10px_30px_rgba(0,0,0,.35)] backdrop-blur transition ${
          isWinner
            ? 'border-[#60a5fa]/70 ring-1 ring-[#60a5fa]/35'
            : isCurrentTurn
              ? 'border-[#60a5fa]/65 ring-1 ring-[#60a5fa]/25'
              : isSelf
                ? 'border-[#7fb5d8]/35'
                : 'border-white/10'
        }`}
      >
        {canRemoveBot && player.isBot && (
          <button
            type="button"
            onClick={() => onRemoveBot(player.id)}
            title={`${t('removeBot')}: ${player.name}`}
            aria-label={`${t('removeBot')}: ${player.name}`}
            className="absolute -right-2 -top-2 z-20 flex size-6 items-center justify-center rounded-full border border-rose-300/35 bg-rose-700 text-white transition hover:bg-rose-600 active:scale-95"
          >
            <X className="size-3" />
          </button>
        )}

        <div className="absolute -left-1.5 -top-2.5 z-30 flex items-center gap-1">
          {isDealer && (
            <span
              title={t('dealer')}
              className="flex size-5 items-center justify-center rounded-full border border-[#dbeafe]/50 bg-[#60a5fa] text-[10px] font-bold text-[#0b1b33]"
            >
              D
            </span>
          )}
          {isSmallBlind && (
            <span className="rounded-full border border-white/10 bg-[#233b52] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[#cfe4f5]">
              {t('smallBlind')}
            </span>
          )}
          {isBigBlind && (
            <span className="rounded-full border border-white/10 bg-[#1e3a66] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[#dbeafe]">
              {t('bigBlind')}
            </span>
          )}
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {player.isHost && <Crown className="size-3.5 shrink-0 text-[#9ecbff]" />}
            <span className="truncate text-xs font-semibold text-[#f1f5fc] sm:text-sm">
              {player.name}
              {isSelf && <span className="ml-1 font-normal text-[#8fc4e6]">({t('you')})</span>}
            </span>
          </div>

          {player.isBot && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-[#b6c8df]">
              <Bot className="size-2.5" />
              {t('bot')}
            </span>
          )}

          {!player.isBot && !player.connected && (
            <span title={t('offline')} className="inline-flex shrink-0 text-rose-300">
              <WifiOff className="size-3.5" />
            </span>
          )}
        </div>

        <div className="mt-1 flex items-center justify-between">
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#cfe4ff]">
            <Coins className="size-3.5 text-[#9ecbff]" />
            <span>{formatNumber(player.chips, language)}</span>
          </div>
          {isCurrentTurn && turnDeadline && (
            <span className={`font-mono text-[11px] font-bold ${timerText}`}>{remainingSec}s</span>
          )}
          {isCurrentTurn && player.isBot && (
            <span className="animate-soft-pulse text-[10px] text-[#b6c8df]">{t('thinking')}</span>
          )}
        </div>

        {(player.handEvaluation || player.lastAction) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {player.handEvaluation ? (
              <span className="w-full truncate rounded border border-[#7fb3ff]/30 bg-[#7fb3ff]/10 px-1.5 py-0.5 text-center text-[10px] font-medium text-[#cfe4ff] sm:text-[11px]">
                {translateHandEvaluation(player.handEvaluation, t)}
              </span>
            ) : (
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${actionTone(player.lastAction)}`}
              >
                {translateAction(player.lastAction, t, language)}
              </span>
            )}
          </div>
        )}

        {isCurrentTurn && turnDeadline && (
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${timerTone}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
