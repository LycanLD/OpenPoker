import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const STORAGE_KEY = 'texas_holdem_session_v1';
const NAME_STORAGE_KEY = 'texas_holdem_player_name_v1';

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.roomCode && parsed.playerId) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      if (session.playerName) {
        localStorage.setItem(NAME_STORAGE_KEY, session.playerName);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function loadSavedName() {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function usePokerSocket() {
  const socketRef = useRef(null);
  const sessionRef = useRef(loadSession());

  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(Boolean(sessionRef.current));
  const [gameState, setGameState] = useState(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [error, setError] = useState('');
  const [actionPending, setActionPending] = useState(false);

  const syncState = useCallback((nextState) => {
    if (!nextState) return;
    if (typeof nextState.serverTime === 'number') {
      setServerOffsetMs(nextState.serverTime - Date.now());
    }
    setGameState(nextState);
    setActionPending(false);
  }, []);

  const attemptReconnect = useCallback(
    (socket) => {
      const saved = sessionRef.current || loadSession();
      if (!saved || !saved.roomCode || !saved.playerId) {
        setReconnecting(false);
        return;
      }

      setReconnecting(true);
      socket.emit(
        'reconnect_room',
        {
          roomCode: saved.roomCode,
          playerId: saved.playerId,
          playerName: saved.playerName,
        },
        (res) => {
          setReconnecting(false);
          if (res && res.ok && res.state) {
            syncState(res.state);
          } else {
            // Room expired or no longer valid -> clear stale session
            sessionRef.current = null;
            saveSession(null);
            setGameState(null);
          }
        }
      );
    },
    [syncState]
  );

  useEffect(() => {
    const socket = io(undefined, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      if (sessionRef.current) {
        attemptReconnect(socket);
      } else {
        setReconnecting(false);
      }
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleGameState = (state) => {
      syncState(state);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('game_state', handleGameState);

    // Handle mobile tab resume / wake from sleep
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        } else if (sessionRef.current) {
          attemptReconnect(socket);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('game_state', handleGameState);
      socket.disconnect();
    };
  }, [attemptReconnect, syncState]);

  const createRoom = useCallback(
    (playerName) =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: 'Chưa kết nối tới máy chủ.' });
        setError('');
        socket.emit('create_room', { playerName }, (res) => {
          if (res && res.ok) {
            const session = {
              roomCode: res.roomCode,
              playerId: res.playerId,
              playerName: playerName.trim(),
            };
            sessionRef.current = session;
            saveSession(session);
            syncState(res.state);
          } else {
            setError(res?.error || 'Không thể tạo phòng.');
          }
          resolve(res || { ok: false });
        });
      }),
    [syncState]
  );

  const joinRoom = useCallback(
    (roomCode, playerName) =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: 'Chưa kết nối tới máy chủ.' });
        setError('');
        const existing = sessionRef.current;
        const normalizedCode = roomCode.trim().toUpperCase();
        const reuseId = existing && existing.roomCode === normalizedCode ? existing.playerId : undefined;

        socket.emit(
          'join_room',
          { roomCode: normalizedCode, playerName, playerId: reuseId },
          (res) => {
            if (res && res.ok) {
              const session = {
                roomCode: res.roomCode,
                playerId: res.playerId,
                playerName: playerName.trim(),
              };
              sessionRef.current = session;
              saveSession(session);
              syncState(res.state);
            } else {
              setError(res?.error || 'Không thể tham gia phòng.');
            }
            resolve(res || { ok: false });
          }
        );
      }),
    [syncState]
  );

  const addBot = useCallback(() => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (!socket || !session) return;
    setError('');
    socket.emit('add_bot', { roomCode: session.roomCode, playerId: session.playerId }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  }, []);

  const removeBot = useCallback((botId) => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (!socket || !session) return;
    setError('');
    socket.emit(
      'remove_bot',
      { roomCode: session.roomCode, playerId: session.playerId, botId },
      (res) => {
        if (res && !res.ok && res.error) setError(res.error);
      }
    );
  }, []);

  const startGame = useCallback(() => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (!socket || !session) return;
    setError('');
    socket.emit('start_game', { roomCode: session.roomCode, playerId: session.playerId }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  }, []);

  const rebuy = useCallback(() => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (!socket || !session) return;
    setError('');
    socket.emit('rebuy', { roomCode: session.roomCode, playerId: session.playerId }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  }, []);

  const sendAction = useCallback((action, amount = 0) => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (!socket || !session) return;
    setError('');
    setActionPending(true);
    socket.emit(
      'player_action',
      { roomCode: session.roomCode, playerId: session.playerId, action, amount },
      (res) => {
        setActionPending(false);
        if (res && !res.ok && res.error) setError(res.error);
      }
    );
  }, []);

  const leaveRoom = useCallback(() => {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (socket && session) {
      socket.emit('leave_room', { roomCode: session.roomCode, playerId: session.playerId });
    }
    sessionRef.current = null;
    saveSession(null);
    setGameState(null);
    setError('');
  }, []);

  return {
    connected,
    reconnecting,
    gameState,
    serverOffsetMs,
    error,
    clearError: () => setError(''),
    actionPending,
    createRoom,
    joinRoom,
    addBot,
    removeBot,
    startGame,
    rebuy,
    sendAction,
    leaveRoom,
  };
}
