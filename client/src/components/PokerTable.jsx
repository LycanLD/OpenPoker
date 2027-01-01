import React from 'react';
import TopBar from './TopBar';
import PlayerSeat from './PlayerSeat';
import CommunityBoard from './CommunityBoard';
import ActionBar from './ActionBar';

/**
 * Desktop 6-seat positioning around the green felt table.
 * Relative index 0 is ALWAYS the current player (bottom center).
 * Clockwise order around the table:
 * 0: Bottom-Center (Self)
 * 1: Bottom-Left
 * 2: Top-Left
 * 3: Top-Center
 * 4: Top-Right
 * 5: Bottom-Right
 */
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
  const mySeat = gameState.seats.find((s) => s && s.id === gameState.myPlayerId) || null;
  const mySeatIndex = mySeat ? mySeat.seatIndex : 0;
  const isHost = gameState.hostId === gameState.myPlayerId;

  const winnerIds = new Set();
  if (gameState.stage === 'SHOWDOWN' && gameState.showdownResult?.payouts) {
    for (const [pid, amt] of Object.entries(gameState.showdownResult.payouts)) {
      if (amt > 0) winnerIds.add(pid);
    }
  }

  // Rotate seats so current player is always at relative index 0
  const rotatedSeats = Array.from({ length: 6 }, (_, relIdx) => {
    const absIdx = (mySeatIndex + relIdx) % 6;
    return {
      absIdx,
      relIdx,
      player: gameState.seats[absIdx],
    };
  });

  const renderSeat = (seatObj, compact = false) => {
    const { absIdx, player } = seatObj;
    const isSelf = Boolean(player && player.id === gameState.myPlayerId);
    const isCurrentTurn =
      gameState.currentTurnSeatIndex !== null && gameState.currentTurnSeatIndex === absIdx;

    return (
      <PlayerSeat
        key={`seat-${absIdx}`}
        player={player}
        isSelf={isSelf}
        isCurrentTurn={isCurrentTurn}
        isDealer={gameState.dealerSeatIndex === absIdx}
        isSmallBlind={gameState.smallBlindSeatIndex === absIdx && gameState.stage !== 'WAITING'}
        isBigBlind={gameState.bigBlindSeatIndex === absIdx && gameState.stage !== 'WAITING'}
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

  // Opponents for mobile layout (exclude self at relIdx 0)
  const topMobileSeats = [rotatedSeats[2], rotatedSeats[3], rotatedSeats[4]];
  const sideMobileSeats = [rotatedSeats[1], rotatedSeats[5]];

  return (
    <div className="h-screen w-full bg-slate-950 flex flex-col overflow-hidden">
      <TopBar
        gameState={gameState}
        connected={connected}
        isHost={isHost}
        onAddBot={onAddBot}
        onStartGame={onStartGame}
        onLeaveRoom={onLeaveRoom}
      />

      {error && (
        <div className="bg-rose-600/90 text-white text-xs sm:text-sm text-center py-1.5 px-3 font-medium z-30 shrink-0">
          {error}
        </div>
      )}

      {/* Main Arena */}
      <main className="flex-1 relative overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center p-2 sm:p-4 lg:p-6">
        {/* DESKTOP / TABLET OVAL POKER TABLE (md+) */}
        <div className="hidden md:flex relative w-full max-w-5xl h-[540px] lg:h-[600px] items-center justify-center">
          {/* Outer Wood Rail & Inner Green Felt */}
          <div className="poker-rail w-[82%] h-[74%] rounded-[180px] p-3.5 lg:p-4 flex items-center justify-center">
            <div className="poker-felt w-full h-full rounded-[164px] flex items-center justify-center relative">
              {/* Decorative subtle inner table line */}
              <div className="pointer-events-none absolute inset-4 rounded-[148px] border border-emerald-200/15" />
              <CommunityBoard gameState={gameState} serverOffsetMs={serverOffsetMs} />
            </div>
          </div>

          {/* 6 Seats positioned around the oval */}
          {rotatedSeats.map((seatObj) => (
            <div
              key={`desk-${seatObj.absIdx}`}
              className={`absolute z-20 ${DESKTOP_SEAT_POSITIONS[seatObj.relIdx]}`}
            >
              {renderSeat(seatObj, false)}
            </div>
          ))}
        </div>

        {/* MOBILE RESPONSIVE VERTICAL POKER TABLE (< md) */}
        <div className="flex md:hidden flex-col items-center justify-between w-full h-full gap-2 py-1">
          {/* Top 3 opponent seats */}
          <div className="w-full flex items-start justify-around gap-1 px-1">
            {topMobileSeats.map((s) => renderSeat(s, true))}
          </div>

          {/* Green Felt Center with Community Board */}
          <div className="poker-rail w-full max-w-md rounded-[44px] p-2">
            <div className="poker-felt w-full rounded-[36px] py-4 px-2 flex flex-col items-center justify-center relative">
              <CommunityBoard gameState={gameState} serverOffsetMs={serverOffsetMs} />
            </div>
          </div>

          {/* Side 2 opponent seats */}
          <div className="w-full flex items-center justify-between px-2 gap-2">
            {sideMobileSeats.map((s) => renderSeat(s, true))}
          </div>

          {/* Self Seat at Bottom */}
          <div className="w-full flex items-center justify-center pt-1">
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
