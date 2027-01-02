import { useRef, useState } from 'react';
import { Bot, Check, Copy, LogOut, Play, Wifi, WifiOff } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  GlassDialogTrigger,
} from '@/components/liquid-glass/glass-dialog';
import { useSettings } from '../context/SettingsContext';
import { copyText } from '../lib/format';

export default function TopBar({
  gameState,
  connected,
  reconnecting,
  isHost,
  onAddBot,
  onStartGame,
  onLeaveRoom,
}) {
  const { t } = useSettings();
  const leaveTriggerRef = useRef(null);
  const leaveConfirmRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const gameType = gameState.gameType || 'holdem';
  const isHoldem = gameType === 'holdem';
  const gameTitleKey = { holdem: 'gameHoldem', xidach: 'gameXidach', bacao: 'gameBacao', tienlen: 'gameTienLen' }[gameType] || 'gameHoldem';
  const seatedCount = gameState.seats.filter(Boolean).length;
  const canAddBot = isHost && seatedCount < (gameState.maxSeats || 6);
  const isWaitingOrShowdown = gameState.stage === 'WAITING' || gameState.stage === 'SHOWDOWN';
  const showStartBtn = isHost && isWaitingOrShowdown && gameState.canStartGame;

  const handleCopyCode = async () => {
    if (await copyText(gameState.roomCode)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <header className="flex w-full shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#060b16]/85 px-2.5 py-2.5 backdrop-blur-xl sm:gap-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <GlassButton
          size="md"
          surface="liquid"
          onClick={handleCopyCode}
          title={t('copyCode')}
          className="h-10! shrink-0 gap-1.5! rounded-xl px-2.5! text-xs! sm:gap-2! sm:px-3!"
          icon={
            copied ? (
              <Check className="size-3.5 text-[#7dd3fc]" />
            ) : (
              <Copy className="size-3.5 text-[#8ea3bf]" />
            )
          }
          iconPosition="end"
        >
          <span className="hidden text-[11px] font-normal text-[#8ea3bf] sm:inline">{t('room')}</span>
          <span className="font-mono text-xs font-semibold tracking-[0.12em] text-[#9ecbff] sm:text-sm sm:tracking-[0.18em]">
            {gameState.roomCode}
          </span>
        </GlassButton>

        <div className="hidden items-center gap-2 text-xs text-[#8ea3bf] md:flex">
          {isHoldem ? (
            <span>
              {t('blinds')}{' '}
              <strong className="font-medium text-[#dbe7f5]">
                {gameState.smallBlind}/{gameState.bigBlind}
              </strong>
            </span>
          ) : (
            <span className="font-medium text-[#dbe7f5]">{t(gameTitleKey)}</span>
          )}
          {gameState.handNumber > 0 && (
            <>
              <span className="text-white/20">/</span>
              <span>
                {t('hand')} #{gameState.handNumber}
              </span>
            </>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs ${
            connected ? 'text-[#7dd3fc]' : 'text-[#fbbf24]'
          }`}
          title={
            connected
              ? t('statusConnected')
              : reconnecting
                ? t('statusReconnecting')
                : t('statusDisconnected')
          }
        >
          {connected ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5 animate-soft-pulse" />}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {canAddBot && (
          <GlassButton
            size="md"
            icon={<Bot className="size-4" />}
            iconPosition="start"
            onClick={onAddBot}
          >
            <span className="hidden sm:inline">{t('addBot')}</span>
            <span className="sm:hidden">Bot</span>
          </GlassButton>
        )}

        {showStartBtn && (
          <GlassButton
            size="md"
            material="tinted"
            className="bg-[#2563eb] text-white"
            icon={<Play className="size-3.5" />}
            iconPosition="start"
            onClick={onStartGame}
          >
            {t('startGame')}
          </GlassButton>
        )}

        <GlassDialog>
          <GlassDialogTrigger asChild>
            <GlassButton size="md" icon={<LogOut className="size-4" />} iconPosition="start" onClick={(event) => { leaveTriggerRef.current = event.currentTarget; }}>
              {t('leaveRoom')}
            </GlassButton>
          </GlassDialogTrigger>
          <GlassDialogContent>
            <GlassDialogTitle>{t('leaveRoom')}?</GlassDialogTitle>
            <GlassDialogDescription>
              {t('handOver', { number: gameState.handNumber || 0 })}
            </GlassDialogDescription>
            <GlassDialogFooter>
              <GlassDialogClose>{t('cancel')}</GlassDialogClose>
              <GlassDialogClose
                variant="solid"
                onClick={(event) => {
                  leaveConfirmRef.current = event.currentTarget;
                }}
                action={() => {
                  onLeaveRoom?.(leaveConfirmRef.current || leaveTriggerRef.current || document.activeElement);
                }}
              >
                {t('leaveRoom')}
              </GlassDialogClose>
            </GlassDialogFooter>
          </GlassDialogContent>
        </GlassDialog>
      </div>
    </header>
  );
}
