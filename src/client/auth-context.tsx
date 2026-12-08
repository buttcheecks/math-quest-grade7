import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MeResponse, PlayerSettings, PublicUser } from '../shared/types';
import { api, ApiError } from './api';
import { navigate } from './router';
import { useToast } from './toast';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: Status;
  me: MeResponse | null;
  user: PublicUser | null;
  settings: PlayerSettings | null;
  language: 'ar' | 'en';
  refresh: () => Promise<void>;
  applyMe: (me: MeResponse) => void;
  updateUser: (user: PublicUser) => void;
  updateSettings: (settings: PlayerSettings) => void;
  setRecoveryRemaining: (count: number) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [language, setLanguage] = useState<'ar' | 'en'>(() => {
    try {
      return localStorage.getItem('mq-language') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  const { push } = useToast();

  const refresh = useCallback(async () => {
    try {
      const data = await api<MeResponse>('/api/me');
      setMe(data);
      setLanguage(data.settings.language);
      try { localStorage.setItem('mq-language', data.settings.language); } catch { /* optional preference cache */ }
      setStatus('authenticated');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setMe(null);
        setStatus('anonymous');
        return;
      }
      setMe(null);
      setStatus('anonymous');
      push(error instanceof ApiError ? error.message : 'تعذّر الوصول إلى الخادم.', 'error');
    }
  }, [push]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyMe = useCallback((next: MeResponse) => {
    setMe(next);
    setLanguage(next.settings.language);
    try { localStorage.setItem('mq-language', next.settings.language); } catch { /* optional preference cache */ }
    setStatus('authenticated');
  }, []);

  const updateUser = useCallback((user: PublicUser) => {
    setMe((current) => (current ? { ...current, user } : current));
  }, []);

  const updateSettings = useCallback((settings: PlayerSettings) => {
    setMe((current) => (current ? { ...current, settings } : current));
    setLanguage(settings.language);
    try { localStorage.setItem('mq-language', settings.language); } catch { /* optional preference cache */ }
  }, []);

  const setRecoveryRemaining = useCallback((count: number) => {
    setMe((current) => (current ? { ...current, recoveryCodesRemaining: count } : current));
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // The local session is cleared regardless; the cookie will expire server-side.
    }
    setMe(null);
    setStatus('anonymous');
    navigate('/login', true);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      me,
      user: me?.user ?? null,
      settings: me?.settings ?? null,
      language,
      refresh,
      applyMe,
      updateUser,
      updateSettings,
      setRecoveryRemaining,
      logout,
    }),
    [status, me, language, refresh, applyMe, updateUser, updateSettings, setRecoveryRemaining, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
