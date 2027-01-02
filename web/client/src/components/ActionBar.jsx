import { useEffect, useState } from 'react';
import { Coins, Flame, Hand, ShieldAlert } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { useSettings } from '../context/SettingsContext';
import { formatNumber } from '../lib/format';
import { playSound } from '../lib/sound';

export default function ActionBar({ gameState, mySeat, serverOffsetMs, actionPending, onAction, onRebuy }) {
  const { t, language, sound } = useSettings();
  const valid = gameState.validActions;
  const isMyTurn = Boolean(valid && gameState.currentTurnPlayerId === gameState.myPlayerId);
  const [raiseAmount, setRaiseAmount] = useState(0);
  const [remainingMs, setRemainingMs] = useState(30000);

  useEffect(() => {
    if (valid && valid.canRaise) setRaiseAmount(valid.minRaiseTo);
  }, [valid?.minRaiseTo, valid?.maxRaiseTo, valid?.canRaise, gameState.currentTurnPlayerId, gameState.stage]);

  useEffect(() => {
    if (!isMyTurn || !gameState.turnDeadline) {
      setRemainingMs(30000);
      return undefined;
    }
    const tick = () => {
      setRemainingMs(Math.max(0, gameState.turnDeadline - (Date.now() + serverOffsetMs)));
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [isMyTurn, gameState.turnDeadline, serverOffsetMs]);

  useEffect(() => {
    if (isMyTurn) playSound('turn', sound);
  }, [isMyTurn, gameState.stage, gameState.handNumber, sound]);

  const isTimerExpired = isMyTurn && Boolean(gameState.turnDeadline) && remainingMs <= 0;
  const act = (action, amount) => {
    playSound('chip', sound);
    onAction(action, amount);
  };
  const controlsDisabled = !isMyTurn || actionPending || isTimerExpired;

  const canRebuy =
    mySeat &&
    mySeat.chips <= 0 &&
    (gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN');

  if (canRebuy) {
    return (
      <div className="flex w-full shrink-0 items-center justify-center border-t border-white/[0.07] bg-[#060b16]/90 px-4 py-3">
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
    );
  }

  if (!isMyTurn) {
    const activeTurnSeat =
      gameState.currentTurnSeatIndex !== null ? gameState.seats[gameState.currentTurnSeatIndex] : null;
    let message = t('waitingForStart');
    if (gameState.stage === 'SHOWDOWN') {
      message = t('handOver', { number: gameState.handNumber });
    } else if (gameState.stage === 'WAITING') {
      message = t('waitingForStart');
    } else if (activeTurnSeat) {
      message = t('waitingForPlayer', { name: activeTurnSeat.name });
    } else {
      message = t('waitingForHost');
    }
    return (
      <div className="flex w-full shrink-0 items-center justify-center border-t border-white/[0.07] bg-[#060b16]/90 px-4 py-4 text-xs text-[#8ea3bf] sm:text-sm">
        {message}
      </div>
    );
  }

  const pot = gameState.pot || 0;
  const toCall = valid.toCall || 0;
  const clampRaise = (value) =>
    Math.max(valid.minRaiseTo, Math.min(valid.maxRaiseTo, Math.floor(value)));
  const halfPotTarget = clampRaise(valid.currentHighestBet + Math.floor((pot + toCall) * 0.5));
  const fullPotTarget = clampRaise(valid.currentHighestBet + Math.floor(pot + toCall));
  const isBettingFirst = valid.currentHighestBet === 0;
  const raiseIsAllIn = valid.canRaise && raiseAmount >= valid.maxRaiseTo;

  return (
    <div className="w-full shrink-0 border-t border-white/[0.07] bg-[#060b16]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5 sm:py-3">
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {valid.canRaise && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                [t('min'), valid.minRaiseTo],
                [t('halfPot'), halfPotTarget],
                [t('fullPot'), fullPotTarget],
                [t('allIn'), valid.maxRaiseTo],
              ].map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() => setRaiseAmount(value)}
                  className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#c9d8ee] backdrop-blur-md transition hover:border-white/20 hover:bg-white/[0.09] disabled:opacity-40"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
              <div className={`min-w-0 flex-1 ${controlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
                <RangeSlider
                  value={raiseAmount}
                  onChange={(next) => setRaiseAmount(Number(next))}
                  min={valid.minRaiseTo}
                  max={valid.maxRaiseTo}
                  step={Math.min(5, Math.max(1, valid.maxRaiseTo - valid.minRaiseTo))}
                  label=""
                  showValue={false}
                  size="sm"
                  color="#60a5fa"
                />
              </div>
              <span className="min-w-[64px] text-right font-mono text-sm font-semibold text-[#cfe4ff]">
                {formatNumber(raiseAmount, language)}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <GlassButton
            size="lg"
            material="tinted"
            className="w-full bg-[#5a2429] text-rose-50"
            icon={<ShieldAlert className="size-4" />}
            iconPosition="start"
            disabled={controlsDisabled}
            onClick={() => act('fold')}
          >
            {t('fold')}
          </GlassButton>

          {valid.canCheck ? (
            <GlassButton
              size="lg"
              material="tinted"
              className="w-full bg-[#2563eb] text-white"
              icon={<Hand className="size-4" />}
              iconPosition="start"
              disabled={controlsDisabled}
              onClick={() => act('check')}
            >
              {t('check')}
            </GlassButton>
          ) : (
            <GlassButton
              size="lg"
              material="tinted"
              className="w-full bg-[#0369a1] text-white"
              disabled={controlsDisabled || !valid.canCall}
              onClick={() => act('call')}
            >
              {t('call')} {valid.callAmount > 0 ? formatNumber(valid.callAmount, language) : ''}
            </GlassButton>
          )}

          {valid.canRaise ? (
            <GlassButton
              size="lg"
              material="tinted"
              className="w-full bg-[#0284c7] text-white"
              disabled={controlsDisabled}
              onClick={() => (raiseIsAllIn ? act('allin') : act('raise', raiseAmount))}
            >
              {raiseIsAllIn
                ? `${t('allIn')} ${formatNumber(raiseAmount, language)}`
                : `${isBettingFirst ? t('bet') : t('raise')} ${formatNumber(raiseAmount, language)}`}
            </GlassButton>
          ) : (
            <GlassButton
              size="lg"
              material="tinted"
              className="w-full bg-[#6d28d9] text-white"
              icon={<Flame className="size-4" />}
              iconPosition="start"
              disabled={controlsDisabled || !valid.canAllIn}
              onClick={() => act('allin')}
            >
              {t('allIn')}
            </GlassButton>
          )}

          {valid.canRaise && (
            <GlassButton
              size="lg"
              material="tinted"
              className="hidden w-full bg-[#6d28d9] text-white sm:inline-flex"
              icon={<Flame className="size-4" />}
              iconPosition="start"
              disabled={controlsDisabled || !valid.canAllIn}
              onClick={() => act('allin')}
            >
              {t('allIn')} ({formatNumber(valid.playerChips, language)})
            </GlassButton>
          )}
        </div>

        {isTimerExpired && (
          <p className="text-center text-[11px] text-rose-300">{t('timerExpired')}</p>
        )}
      </div>
    </div>
  );
}
