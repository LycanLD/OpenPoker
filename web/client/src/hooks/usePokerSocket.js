import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'texas_holdem_session_v2';
const NAME_STORAGE_KEY = 'texas_holdem_player_name_v1';
const REQUEST_TIMEOUT_MS = 10000;

function storageKey(userId) {
  return `${STORAGE_KEY}:${userId || 'guest'}`;
}

function loadSession(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId));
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

function saveSession(userId, session) {
  try {
    if (!session) {
      localStorage.removeItem(storageKey(userId));
    } else {
      localStorage.setItem(storageKey(userId), JSON.stringify(session));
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

export function usePokerSocket(userId, isGuest = false, guestName = '', deferRoomState = false) {
  const wsRef = useRef(null);
  const sessionRef = useRef(loadSession(userId));
  const pendingRef = useRef(new Map());
  const requestCounterRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const pendingRoomStateRef = useRef(null);
  const stateGatedRef = useRef(false);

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

  const activateRoomState = useCallback(() => {
    const state = pendingRoomStateRef.current;
    pendingRoomStateRef.current = null;
    stateGatedRef.current = false;
    if (state) syncState(state);
  }, [syncState]);

  const rejectPending = useCallback((message) => {
    for (const [requestId, pending] of pendingRef.current.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: message });
      pendingRef.current.delete(requestId);
    }
  }, []);

  const request = useCallback((event, data) => {
    return new Promise((resolve) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        resolve({ ok: false, error: 'Chưa kết nối tới máy chủ.' });
        return;
      }
      requestCounterRef.current += 1;
      const requestId = `${Date.now()}_${requestCounterRef.current}`;
      const timer = setTimeout(() => {
        pendingRef.current.delete(requestId);
        resolve({ ok: false, error: 'Máy chủ không phản hồi.' });
      }, REQUEST_TIMEOUT_MS);
      pendingRef.current.set(requestId, { resolve, timer });
      ws.send(JSON.stringify({ event, data, requestId }));
    });
  }, []);

  const attemptReconnect = useCallback(async () => {
    const saved = sessionRef.current || loadSession(userId);
    if (!saved || !saved.roomCode || !saved.playerId) {
      setReconnecting(false);
      return;
    }

    setReconnecting(true);
    const res = await request('reconnect_room', {
      roomCode: saved.roomCode,
      playerId: saved.playerId,
      playerName: saved.playerName,
    });
    setReconnecting(false);
    if (res && res.ok && res.state) {
      syncState(res.state);
    } else {
      sessionRef.current = null;
      saveSession(userId, null);
      setGameState(null);
      if (res?.error) setError(res.error);
    }
  }, [request, syncState, userId]);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer = null;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = new URL(`${protocol}://${window.location.host}/api/web-game/ws`);
      if (isGuest) {
        url.searchParams.set('guestId', userId || '');
        url.searchParams.set('guestName', guestName || '');
      }
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnected(true);
        setError('');
        if (sessionRef.current) {
          attemptReconnect();
        } else {
          setReconnecting(false);
        }
      };

      ws.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }

        if (message.event === 'game_state') {
          if (stateGatedRef.current) {
            pendingRoomStateRef.current = message.data;
            return;
          }
          syncState(message.data);
          return;
        }

        if (message.event === 'response' && message.requestId) {
          const pending = pendingRef.current.get(message.requestId);
          if (!pending) return;
          clearTimeout(pending.timer);
          pendingRef.current.delete(message.requestId);
          pending.resolve(message.data || { ok: false, error: 'Phản hồi máy chủ không hợp lệ.' });
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        setConnected(false);
        rejectPending('Mất kết nối máy chủ.');
        if (disposed) return;
        const hasSession = Boolean(sessionRef.current);
        setReconnecting(hasSession);
        const attempt = reconnectAttemptRef.current;
        const delay = Math.min(4000, 800 * 2 ** Math.min(attempt, 3));
        reconnectAttemptRef.current = attempt + 1;
        reconnectTimer = setTimeout(connect, delay);
        reconnectTimerRef.current = reconnectTimer;
      };

      ws.onerror = () => {
        // onclose handles reconnection.
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        connect();
      } else if (ws.readyState === WebSocket.OPEN && sessionRef.current) {
        attemptReconnect();
      }
    };

    connect();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      rejectPending('Đã ngắt kết nối.');
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) ws.close();
    };
  }, [attemptReconnect, rejectPending, syncState, userId, isGuest, guestName]);

  const createRoom = useCallback(
    async (playerName, gameType = 'holdem') => {
      setError('');
      if (deferRoomState) stateGatedRef.current = true;
      const res = await request('create_room', { playerName, gameType });
      if (res && res.ok) {
        const session = {
          roomCode: res.roomCode,
          playerId: res.playerId,
          playerName: playerName.trim(),
        };
        sessionRef.current = session;
        saveSession(userId, session);
        if (deferRoomState) pendingRoomStateRef.current = res.state;
        else syncState(res.state);
      } else {
        if (deferRoomState) stateGatedRef.current = false;
        setError(res?.error || 'Không thể tạo phòng.');
      }
      return res || { ok: false };
    },
    [deferRoomState, request, syncState, userId]
  );

  const joinRoom = useCallback(
    async (roomCode, playerName) => {
      setError('');
      if (deferRoomState) stateGatedRef.current = true;
      const existing = sessionRef.current;
      const normalizedCode = roomCode.trim().toUpperCase();
      const reuseId = existing && existing.roomCode === normalizedCode ? existing.playerId : undefined;
      const res = await request('join_room', {
        roomCode: normalizedCode,
        playerName,
        playerId: reuseId,
      });
      if (res && res.ok) {
        const session = {
          roomCode: res.roomCode,
          playerId: res.playerId,
          playerName: playerName.trim(),
        };
        sessionRef.current = session;
        saveSession(userId, session);
        if (deferRoomState) pendingRoomStateRef.current = res.state;
        else syncState(res.state);
      } else {
        if (deferRoomState) stateGatedRef.current = false;
        setError(res?.error || 'Không thể tham gia phòng.');
      }
      return res || { ok: false };
    },
    [deferRoomState, request, syncState, userId]
  );

  const addBot = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError('');
    const res = await request('add_bot', {
      roomCode: session.roomCode,
      playerId: session.playerId,
    });
    if (res && !res.ok && res.error) setError(res.error);
  }, [request]);

  const removeBot = useCallback(
    async (botId) => {
      const session = sessionRef.current;
      if (!session) return;
      setError('');
      const res = await request('remove_bot', {
        roomCode: session.roomCode,
        playerId: session.playerId,
        botId,
      });
      if (res && !res.ok && res.error) setError(res.error);
    },
    [request]
  );

  const startGame = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError('');
    const res = await request('start_game', {
      roomCode: session.roomCode,
      playerId: session.playerId,
    });
    if (res && !res.ok && res.error) setError(res.error);
  }, [request]);

  const rebuy = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError('');
    const res = await request('rebuy', {
      roomCode: session.roomCode,
      playerId: session.playerId,
    });
    if (res && !res.ok && res.error) setError(res.error);
  }, [request]);

  const sendAction = useCallback(
    async (action, amount = 0, cards = []) => {
      const session = sessionRef.current;
      if (!session) return;
      setError('');
      setActionPending(true);
      const res = await request('player_action', {
        roomCode: session.roomCode,
        playerId: session.playerId,
        action,
        amount,
        cards,
      });
      setActionPending(false);
      if (res && !res.ok && res.error) setError(res.error);
    },
    [request]
  );

  const leaveRoom = useCallback(() => {
    const session = sessionRef.current;
    if (session) {
      void request('leave_room', {
        roomCode: session.roomCode,
        playerId: session.playerId,
      });
    }
    sessionRef.current = null;
    saveSession(userId, null);
    pendingRoomStateRef.current = null;
    stateGatedRef.current = false;
    setGameState(null);
    setError('');
  }, [request, userId]);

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
    activateRoomState,
  };
}
