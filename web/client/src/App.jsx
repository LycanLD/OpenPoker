import React from 'react';
import { usePokerSocket } from './hooks/usePokerSocket';
import Lobby from './components/Lobby';
import PokerTable from './components/PokerTable';

export default function App() {
  const {
    connected,
    reconnecting,
    gameState,
    serverOffsetMs,
    error,
    actionPending,
    createRoom,
    joinRoom,
    addBot,
    removeBot,
    startGame,
    rebuy,
    sendAction,
    leaveRoom,
  } = usePokerSocket();

  if (!gameState) {
    return (
      <Lobby
        connected={connected}
        reconnecting={reconnecting}
        error={error}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
      />
    );
  }

  return (
    <PokerTable
      gameState={gameState}
      connected={connected}
      serverOffsetMs={serverOffsetMs}
      error={error}
      actionPending={actionPending}
      onAddBot={addBot}
      onRemoveBot={removeBot}
      onStartGame={startGame}
      onRebuy={rebuy}
      onAction={sendAction}
      onLeaveRoom={leaveRoom}
    />
  );
}
