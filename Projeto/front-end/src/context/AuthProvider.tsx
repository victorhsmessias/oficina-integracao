import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiClient, type ApiClient, type AuthSession } from '../services/api';
import { createLocalSessionStore, type SessionStore } from '../services/sessionStorage';
import { AuthContext, type AuthContextValue } from './AuthContext';

interface AuthProviderProps {
  children: ReactNode;
  api?: ApiClient;
  sessionStore?: SessionStore;
  refreshIntervalMs?: number;
}

export const SESSION_REFRESH_INTERVAL_MS = 30 * 60 * 1000;

const defaultSessionStore = createLocalSessionStore();

export function AuthProvider({
  children,
  api = apiClient,
  sessionStore = defaultSessionStore,
  refreshIntervalMs = SESSION_REFRESH_INTERVAL_MS,
}: AuthProviderProps) {
  const [storedSession] = useState(() => sessionStore.load());
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(storedSession !== null);

  useEffect(() => {
    if (!storedSession) return;
    let active = true;

    api
      .refreshSession(storedSession.token)
      .then((renewed) => {
        if (!active) return;
        sessionStore.save(renewed);
        setSession(renewed);
      })
      .catch(() => {
        if (active) sessionStore.clear();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [api, sessionStore, storedSession]);

  const token = session?.token;

  useEffect(() => {
    if (!token) return;
    let active = true;
    let lastRefreshAt = Date.now();

    const refresh = () => {
      lastRefreshAt = Date.now();
      api
        .refreshSession(token)
        .then((renewed) => {
          if (!active) return;
          sessionStore.save(renewed);
          setSession(renewed);
        })
        .catch((error: unknown) => {
          if (!active || !(error instanceof ApiError) || error.status !== 401) return;
          sessionStore.clear();
          setSession(null);
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefreshAt >= refreshIntervalMs) refresh();
    };

    const timer = setInterval(refresh, refreshIntervalMs);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [api, sessionStore, token, refreshIntervalMs]);

  const login = useCallback(
    async (idToken: string) => {
      const newSession = await api.loginWithGoogle(idToken);
      sessionStore.save(newSession);
      setSession(newSession);
    },
    [api, sessionStore],
  );

  const logout = useCallback(async () => {
    const token = session?.token;
    sessionStore.clear();
    setSession(null);
    if (!token) return;
    try {
      await api.logout(token);
    } catch {}
  }, [api, session, sessionStore]);

  const value = useMemo<AuthContextValue>(
    () => ({ user: session?.user ?? null, token: session?.token ?? null, loading, login, logout }),
    [session, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
