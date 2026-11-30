import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import {
  isSupabaseConfigured,
  MEMBER_SHARED_USERNAME,
  supabase,
  usernameToInternalEmail,
} from '@/lib/supabase';
import type { AppRole, Profile } from '@/types/database';

const STAFF_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 menit auto-logout khusus Pengurus

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  role: AppRole | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isTreasurer: boolean;
  isStaff: boolean;
  isMember: boolean;
  signInAsMember: (familyCode: string) => Promise<void>;
  signInAsStaff: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error || !data) {
      setProfile(null);
      return;
    }

    const loaded = data as Profile;
    if (!loaded.is_active) {
      await supabase.auth.signOut();
      setProfile(null);
      setSession(null);
      return;
    }

    setProfile(loaded);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      if (initialSession?.user) {
        await loadProfile(initialSession.user.id);
      }
      if (mounted) setIsLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signInAsMember = useCallback(
    async (familyCode: string) => {
      if (!isSupabaseConfigured) {
        throw new Error('Konfigurasi Supabase (.env) belum diisi.');
      }
      const trimmedCode = familyCode.trim();
      if (!trimmedCode) {
        throw new Error('Kode Keluarga wajib diisi.');
      }
      const email = usernameToInternalEmail(MEMBER_SHARED_USERNAME);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: trimmedCode,
      });
      if (error || !data.user) {
        if (error?.message.toLowerCase().includes('not confirmed')) {
          throw new Error('Akun anggota belum dikonfirmasi di Supabase (email_confirmed_at NULL).');
        }
        if (error?.message.toLowerCase().includes('disabled')) {
          throw new Error('Provider Email di Supabase Authentication masih DISABLED.');
        }
        throw new Error('Kode Keluarga salah. Silakan cek kembali di grup WA JTW 16 Family.');
      }
      await loadProfile(data.user.id);
    },
    [loadProfile],
  );

  const signInAsStaff = useCallback(
    async (username: string, password: string) => {
      if (!isSupabaseConfigured) {
        throw new Error('Konfigurasi Supabase (.env) belum diisi.');
      }
      const email = usernameToInternalEmail(username);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) {
        if (error?.message.toLowerCase().includes('not confirmed')) {
          throw new Error('Akun pengurus belum dikonfirmasi di Supabase (email_confirmed_at NULL).');
        }
        if (error?.message.toLowerCase().includes('disabled')) {
          throw new Error('Provider Email di Supabase Authentication masih DISABLED.');
        }
        throw new Error('Username atau password pengurus salah.');
      }
      await loadProfile(data.user.id);
    },
    [loadProfile],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    setSession(null);
    setProfile(null);
  }, [queryClient]);

  // Auto-logout setelah 30 menit idle khusus Pengurus (ADMIN / BENDAHARA)
  useEffect(() => {
    const isStaffActive = profile?.role === 'ADMIN' || profile?.role === 'BENDAHARA';
    if (!session || !isStaffActive) return;

    let timerId = window.setTimeout(() => {
      void signOut();
    }, STAFF_IDLE_TIMEOUT_MS);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void signOut();
      }, STAFF_IDLE_TIMEOUT_MS);
    };

    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [profile?.role, session, signOut]);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [loadProfile, session]);

  const value = useMemo<AuthContextValue>(() => {
    const role = profile?.role ?? null;
    return {
      session,
      profile,
      role,
      isLoading,
      isAuthenticated: Boolean(session && profile),
      isAdmin: role === 'ADMIN',
      isTreasurer: role === 'BENDAHARA',
      isStaff: role === 'ADMIN' || role === 'BENDAHARA',
      isMember: role === 'MEMBER',
      signInAsMember,
      signInAsStaff,
      signOut,
      updatePassword,
      refreshProfile,
    };
  }, [isLoading, profile, refreshProfile, session, signInAsMember, signInAsStaff, signOut, updatePassword]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
