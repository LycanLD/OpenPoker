import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiLogin, apiLogout, apiMe, apiRegister, apiUpdateProfile, apiWebGameStats } from '../lib/api';

export const GUEST_STARTING_CHIPS = 500;
const GUEST_KEY = 'openpoker_guest_v1';
const GUEST_STATS_KEY = 'openpoker_guest_stats_v1';

const EMPTY_GUEST_STATS = {
  handsPlayed: 0,
  handsWon: 0,
  chipsNet: 0,
  bestHandNet: 0,
  recent: [],
};

function loadGuest() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null');
    if (raw && typeof raw.id === 'string' && raw.id.startsWith('guest_') && raw.displayName) {
      return {
        ...raw,
        username: null,
        startingChips: GUEST_STARTING_CHIPS,
        isGuest: true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveGuest(guest) {
  try {
    if (!guest) localStorage.removeItem(GUEST_KEY);
    else localStorage.setItem(GUEST_KEY, JSON.stringify(guest));
  } catch {
    // ignore storage errors
  }
}

function createGuest() {
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return {
    id: `guest_${crypto.randomUUID()}`,
    username: null,
    displayName: `Guest ${suffix}`,
    startingChips: GUEST_STARTING_CHIPS,
    createdAt: Date.now(),
    isGuest: true,
  };
}

function loadGuestStats() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_STATS_KEY) || 'null');
    if (raw && typeof raw.handsPlayed === 'number') {
      return {
        ...EMPTY_GUEST_STATS,
        ...raw,
        recent: Array.isArray(raw.recent) ? raw.recent.slice(0, 6) : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...EMPTY_GUEST_STATS, recent: [] };
}

function saveGuestStats(stats) {
  try {
    localStorage.setItem(GUEST_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchServerStats = useCallback(async () => {
    try {
      const data = await apiWebGameStats();
      setStats(data.stats);
      return data.stats;
    } catch {
      return null;
    }
  }, []);

  const refreshStats = useCallback(async () => {
    if (user?.isGuest) {
      const local = loadGuestStats();
      setStats(local);
      return local;
    }
    return fetchServerStats();
  }, [fetchServerStats, user]);

  const refresh = useCallback(async () => {
    try {
      const data = await apiMe();
      if (data.user) {
        saveGuest(null);
        setUser(data.user);
        setWallet(data.wallet);
        setStats(null);
        await fetchServerStats();
        return data.user;
      }
      const guest = loadGuest();
      if (guest) {
        setUser(guest);
        setWallet(null);
        setStats(loadGuestStats());
        return guest;
      }
      setUser(null);
      setWallet(null);
      setStats(null);
      return null;
    } catch {
      const guest = loadGuest();
      if (guest) {
        setUser(guest);
        setWallet(null);
        setStats(loadGuestStats());
        return guest;
      }
      setUser(null);
      setWallet(null);
      setStats(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [fetchServerStats]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback((username, password) => apiLogin(username, password), []);

  const register = useCallback((payload) => apiRegister(payload), []);

  const completeAuthentication = useCallback((data) => {
    saveGuest(null);
    setUser(data.user);
    setWallet(data.wallet);
    void fetchServerStats();
    return data.user;
  }, [fetchServerStats]);

  const prepareGuest = useCallback(() => createGuest(), []);

  const completeGuestLogin = useCallback((guest) => {
    saveGuest(guest);
    setUser(guest);
    setWallet(null);
    setStats(loadGuestStats());
    return guest;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const data = await apiUpdateProfile(payload);
    setUser(data.user);
    setWallet(data.wallet);
    return data.user;
  }, []);

  const updateGuestStats = useCallback(
    ({ net, won, roomCode, handNumber }) => {
      if (!user?.isGuest) return;
      setStats((current) => {
        const base = current || loadGuestStats();
        const next = {
          handsPlayed: base.handsPlayed + 1,
          handsWon: base.handsWon + (won ? 1 : 0),
          chipsNet: base.chipsNet + net,
          bestHandNet: Math.max(base.bestHandNet, net),
          recent: [
            {
              roomCode,
              handNumber,
              net,
              won: Boolean(won),
              at: Date.now(),
            },
            ...(base.recent || []),
          ].slice(0, 6),
        };
        saveGuestStats(next);
        return next;
      });
    },
    [user]
  );

  const prepareLogout = useCallback(() => user?.isGuest ? Promise.resolve() : apiLogout().catch(() => {}), [user]);

  const completeLogout = useCallback(() => {
    saveGuest(null);
    setUser(null);
    setWallet(null);
    setStats(null);
  }, []);

  const logout = useCallback(async () => {
    await prepareLogout();
    completeLogout();
  }, [prepareLogout, completeLogout]);

  const value = useMemo(
    () => ({
      user,
      wallet,
      stats,
      loading,
      login,
      register,
      completeAuthentication,
      prepareGuest,
      completeGuestLogin,
      updateGuestStats,
      updateProfile,
      prepareLogout,
      completeLogout,
      logout,
      refresh,
      refreshStats,
    }),
    [
      user,
      wallet,
      stats,
      loading,
      login,
      register,
      completeAuthentication,
      prepareGuest,
      completeGuestLogin,
      updateGuestStats,
      updateProfile,
      prepareLogout,
      completeLogout,
      logout,
      refresh,
      refreshStats,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
