import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { usePokerSocket } from '../hooks/usePokerSocket';
import AppShell from './AppShell';
import FriendsPage from './FriendsPage';
import Lobby from './Lobby';
import PokerTable from './PokerTable';
import SettingsPage from './SettingsPage';
import { runSweep } from '../lib/sweepNavigation';

export default function AuthenticatedApp() {
  const { refreshStats, updateGuestStats, prepareLogout, completeLogout, user } = useAuth();
  const { t, reduceMotion } = useSettings();
  const [view, setView] = useState('lobby');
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
    activateRoomState,
  } = usePokerSocket(user.id, Boolean(user.isGuest), user.displayName, true);
  const lastGuestHandRef = useRef(null);

  useEffect(() => {
    if (!gameState && view === 'lobby') {
      void refreshStats();
    }
  }, [gameState, view, refreshStats]);

  useEffect(() => {
    if (!user.isGuest || !gameState || gameState.stage !== 'SHOWDOWN') return;
    const key = `${gameState.roomCode}:${gameState.handNumber}`;
    if (lastGuestHandRef.current === key) return;
    lastGuestHandRef.current = key;
    const me = gameState.seats.find((seat) => seat && seat.id === gameState.myPlayerId);
    if (!me) return;
    const payout = Number(gameState.showdownResult?.payouts?.[me.id] || 0);
    const net = payout - Number(me.totalContribution || 0);
    updateGuestStats({
      net,
      won: payout > 0,
      roomCode: gameState.roomCode,
      handNumber: gameState.handNumber,
    });
  }, [gameState, user.isGuest, updateGuestStats]);

  const changeView = (nextView, control) => {
    if (nextView === view) return;
    const change = () => setView(nextView);
    if (!runSweep(control, Promise.resolve(), change)) change();
  };

  const handleLeaveRoom = (control) => {
    const work = Promise.resolve();
    const change = () => {
      leaveRoom();
      void refreshStats();
    };
    if (!runSweep(control, work, change)) change();
  };

  const handleLogout = (control) => {
    const work = prepareLogout();
    const change = () => {
      if (gameState) leaveRoom();
      completeLogout();
    };
    if (!runSweep(control, work, change)) void work.then(change);
  };

  if (gameState) {
    return (
      <PokerTable
        gameState={gameState}
        connected={connected}
        reconnecting={reconnecting}
        serverOffsetMs={serverOffsetMs}
        error={error}
        actionPending={actionPending}
        onAddBot={addBot}
        onRemoveBot={removeBot}
        onStartGame={startGame}
        onRebuy={rebuy}
        onAction={sendAction}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  return (
    <AppShell view={view} onViewChange={changeView} onLogout={handleLogout} showFriends={!user.isGuest}>
      <div key={view} className="animate-page-enter flex flex-1 flex-col">
        {view === 'lobby' && (
          <Lobby
            connected={connected}
            reconnecting={reconnecting}
            error={error}
            onCreateRoom={(name, control) => {
              const work = createRoom(name);
              void work.then((result) => {
                if (result.ok && !runSweep(control, work, activateRoomState)) activateRoomState();
              });
              return work;
            }}
            onJoinRoom={(code, name, control) => {
              const work = joinRoom(code, name);
              void work.then((result) => {
                if (result.ok && !runSweep(control, work, activateRoomState)) activateRoomState();
              });
              return work;
            }}
          />
        )}
        {view === 'friends' && !user.isGuest && <FriendsPage />}
        {view === 'settings' && (
          <SettingsPage
            onBack={(control) => changeView('lobby', control)}
            onLogout={handleLogout}
          />
        )}
        {!['lobby', 'friends', 'settings'].includes(view) && (
          <div className="text-sm text-[#94a8c4]">{t('loading')}</div>
        )}
      </div>
    </AppShell>
  );
}
