import TopBar from './TopBar';
import PlayerSeat from './PlayerSeat';
import CommunityBoard from './CommunityBoard';
import ActionBar from './ActionBar';
import { useSettings } from '../context/SettingsContext';
import { translateServerError } from '../lib/format';

const DESKTOP_SEAT_POSITIONS = [
  'bottom-2 left-1/2 -translate-x-1/2',
  'bottom-[22%] left-2 lg:left-5',
  'top-[12%] left-2 lg:left-8',
  'top-1 left-1/2 -translate-x-1/2',
  'top-[12%] right-2 lg:right-8',
  'bottom-[22%] right-2 lg:right-5',
];

export default function PokerTable({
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
  const { t, reduceMotion } = useSettings();
  const mySeat = gameState.seats.find((seat) => seat && seat.id === gameState.myPlayerId) || null;
  const mySeatIndex = mySeat ? mySeat.seatIndex : 0;
  const isHost = gameState.hostId === gameState.myPlayerId;

  const winnerIds = new Set();
  if (gameState.stage === 'SHOWDOWN' && gameState.showdownResult?.payouts) {
    for (const [playerId, amount] of Object.entries(gameState.showdownResult.payouts)) {
      if (amount > 0) winnerIds.add(playerId);
    }
  }

  const rotatedSeats = Array.from({ length: 6 }, (_, relativeIndex) => {
    const absoluteIndex = (mySeatIndex + relativeIndex) % 6;
    return { absoluteIndex, relativeIndex, player: gameState.seats[absoluteIndex] };
  });

  const renderSeat = (seat, compact = false) => {
    const { absoluteIndex, player } = seat;
    const isSelf = Boolean(player && player.id === gameState.myPlayerId);
    const isCurrentTurn =
      gameState.currentTurnSeatIndex !== null && gameState.currentTurnSeatIndex === absoluteIndex;
    return (
      <PlayerSeat
        key={`seat-${absoluteIndex}`}
        player={player}
        isSelf={isSelf}
        isCurrentTurn={isCurrentTurn}
        isDealer={gameState.dealerSeatIndex === absoluteIndex}
        isSmallBlind={gameState.smallBlindSeatIndex === absoluteIndex && gameState.stage !== 'WAITING'}
        isBigBlind={gameState.bigBlindSeatIndex === absoluteIndex && gameState.stage !== 'WAITING'}
        isWinner={Boolean(player && winnerIds.has(player.id))}
        canRemoveBot={isHost}
        onRemoveBot={onRemoveBot}
        turnDeadline={isCurrentTurn ? gameState.turnDeadline : null}
        turnDurationMs={gameState.turnDurationMs}
        serverOffsetMs={serverOffsetMs}
        compact={compact}
      />
    );
  };

  const topMobileSeats = [rotatedSeats[2], rotatedSeats[3], rotatedSeats[4]];
  const sideMobileSeats = [rotatedSeats[1], rotatedSeats[5]];

  return (
    <div
      className={`flex h-dvh w-full flex-col overflow-hidden bg-[#060b16] ${
        reduceMotion ? 'reduce-motion' : ''
      }`}
    >
      <TopBar
        gameState={gameState}
        connected={connected}
        reconnecting={reconnecting}
        isHost={isHost}
        onAddBot={onAddBot}
        onStartGame={onStartGame}
        onLeaveRoom={onLeaveRoom}
      />

      {error && (
        <div className="z-30 shrink-0 border-b border-rose-400/20 bg-rose-950/70 px-3 py-1.5 text-center text-xs font-medium text-rose-100">
          {translateServerError(error, t)}
        </div>
      )}

      <main className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto overflow-x-hidden p-2 sm:p-4 lg:p-6">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_50%_at_50%_45%,rgba(59,130,246,.2),transparent_70%)]" />

        <div className="relative hidden h-[540px] w-full max-w-5xl items-center justify-center md:flex lg:h-[600px]">
          <div className="poker-rail flex h-[74%] w-[82%] items-center justify-center rounded-[48px] p-3.5 lg:p-4">
            <div className="poker-felt relative flex h-full w-full items-center justify-center rounded-[40px]">
              <div className="pointer-events-none absolute inset-4 rounded-[32px] border border-white/[0.06]" />
              <div
                data-deck-origin
                aria-hidden
                className="absolute left-1/2 top-5 flex -translate-x-1/2 flex-col items-center"
              >
                <div className="card-back-pattern h-11 w-8 rounded-[5px] border border-white/70 shadow-[0_8px_18px_rgba(0,0,0,.45)]" />
                <div className="card-back-pattern -mt-10 h-11 w-8 translate-x-1 rounded-[5px] border border-white/50 opacity-70" />
              </div>
              <CommunityBoard gameState={gameState} serverOffsetMs={serverOffsetMs} />
            </div>
          </div>

          {rotatedSeats.map((seat) => (
            <div
              key={`desk-${seat.absoluteIndex}`}
              className={`absolute z-20 ${DESKTOP_SEAT_POSITIONS[seat.relativeIndex]}`}
            >
              {renderSeat(seat, false)}
            </div>
          ))}
        </div>

        <div className="flex h-full w-full flex-col items-center justify-between gap-2 py-1 md:hidden">
          <div className="flex w-full items-start justify-around gap-1 px-1">
            {topMobileSeats.map((seat) => renderSeat(seat, true))}
          </div>

          <div className="poker-rail w-full max-w-md rounded-[22px] p-2">
            <div className="poker-felt relative flex w-full flex-col items-center justify-center rounded-[16px] px-2 py-5">
              <div
                data-deck-origin
                aria-hidden
                className="absolute right-4 top-3 h-9 w-6 rounded-[5px] border border-white/60 card-back-pattern"
              />
              <CommunityBoard gameState={gameState} serverOffsetMs={serverOffsetMs} />
            </div>
          </div>

          <div className="flex w-full items-center justify-between gap-2 px-2">
            {sideMobileSeats.map((seat) => renderSeat(seat, true))}
          </div>

          <div className="flex w-full items-center justify-center pt-1">
            {renderSeat(rotatedSeats[0], false)}
          </div>
        </div>
      </main>

      <ActionBar
        gameState={gameState}
        mySeat={mySeat}
        serverOffsetMs={serverOffsetMs}
        actionPending={actionPending}
        onAction={onAction}
        onRebuy={onRebuy}
      />
    </div>
  );
}
