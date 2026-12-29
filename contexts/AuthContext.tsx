'use client';

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import type { User } from '@/lib/types';
import { isOwnerLikeRole } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import { ROUTES } from '@/lib/routes';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isOwner: boolean;
  isStaff: boolean;
  /** True when someone has a real Supabase session but no `profiles` row yet —
   *  happens the first time a person signs in with Google, since OAuth gives
   *  us no chance to ask for a shop name before the account is created. */
  needsOnboarding: boolean;
  googleUserInfo: { name: string; email: string; isGoogleAccount: boolean } | null;
  /** True from the moment logout is triggered until the redirect to /login
   *  completes — lets the UI show a full-screen overlay instead of a frame
   *  of empty/placeholder data as `user` and shop data clear out. */
  isLoggingOut: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Returns whether Supabase actually requires clicking an email link before
   *  login works — this depends on the project's "Confirm email" setting,
   *  so the signup page can adapt without any code changes later. */
  signup: (
    name: string,
    email: string,
    password: string,
    marketingOptIn?: boolean
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleIdToken: (
    idToken: string,
    nonce?: string,
    marketingOptIn?: boolean
  ) => Promise<{ hasProfile: boolean }>;
  logout: () => void;
  resetPassword: (email: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateAvatar: (avatarUrl: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const CACHED_USER_KEY = 'msb_cached_user_v1';

function readCachedUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (parsed && typeof parsed.uid === 'string' && typeof parsed.shopId === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: User | null) {
  if (typeof window === 'undefined') return;
  try {
    if (u) {
      window.localStorage.setItem(CACHED_USER_KEY, JSON.stringify(u));
    } else {
      window.localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/** Wipes every user/shop-scoped browser cache so logging out or signing into a
 *  different account on a shared workshop phone can never leak prior shop data. */
export function clearUserLocalCaches() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CACHED_USER_KEY);
    window.localStorage.removeItem('mtb-swr-cache');
    window.localStorage.removeItem('mtb_new_order_draft');
    window.localStorage.removeItem('mtb-offline-outbox');
  } catch {
    // Ignore storage access errors
  }
  try {
    // Clear session-scoped past-due modal dismissals so signing back in
    // always shows the billing warning modal immediately.
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith('mtb_past_due_modal_session_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore sessionStorage access errors
  }
  try {
    if ('caches' in window && typeof window.caches?.delete === 'function') {
      void window.caches.delete('app-rsc-payloads-v1').catch(() => false);
    }
  } catch {
    // Ignore CacheStorage errors
  }
}

type ProfileLoadResult =
  | { status: 'found'; user: User }
  | { status: 'missing' }
  | { status: 'error' };

/** Fetches the `profiles` row for a logged-in auth user and shapes it into our `User` type.
 *  Distinguishes genuinely missing profiles (`PGRST116` — 0 rows) from transient network/auth
 *  errors so a brief hiccup during background token refresh never wipes an already-loaded user
 *  and flashes a skeleton or onboarding redirect. */
async function loadUserProfile(
  supabase: ReturnType<typeof createClient>,
  authUserId: string,
  email: string
): Promise<ProfileLoadResult> {
  try {
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('id, shop_id, org_id, name, role, active, avatar_url, created_at')
      .eq('id', authUserId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return { status: 'missing' };
      }
      return { status: 'error' };
    }
    if (!profile) return { status: 'missing' };

    return {
      status: 'found',
      user: {
        uid: profile.id,
        name: profile.name,
        email,
        role: profile.role,
        shopId: profile.shop_id,
        orgId: profile.org_id,
        active: profile.active,
        avatarUrl: profile.avatar_url || undefined,
        createdAt: profile.created_at,
      },
    };
  } catch {
    return { status: 'error' };
  }
}

function isSameUser(a: User | null, b: User): boolean {
  if (!a) return false;
  return (
    a.uid === b.uid &&
    a.name === b.name &&
    a.email === b.email &&
    a.role === b.role &&
    a.shopId === b.shopId &&
    a.orgId === b.orgId &&
    a.active === b.active &&
    a.avatarUrl === b.avatarUrl &&
    Boolean(a.marketingOptIn) === Boolean(b.marketingOptIn) &&
    a.createdAt === b.createdAt
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [googleUserInfo, setGoogleUserInfo] = useState<{ name: string; email: string; isGoogleAccount: boolean } | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const syncFromSession = useCallback(
    async (
      session: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session'],
      event?: string
    ) => {
      if (!session?.user) {
        // Only wipe cached user if we're genuinely signed out (not merely offline on boot)
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (event === 'SIGNED_OUT' || !isOffline) {
          userRef.current = null;
          setUser(null);
          clearUserLocalCaches();
        }
        setNeedsOnboarding(false);
        setGoogleUserInfo(null);
        return;
      }

      // If a different account signs in on the same device (without an explicit logout),
      // immediately flush the previous account's drafts, outbox, SWR cache, and RSC cache.
      const prevCachedUid = userRef.current?.uid || readCachedUser()?.uid;
      if (prevCachedUid && prevCachedUid !== session.user.id) {
        clearUserLocalCaches();
        userRef.current = null;
        setUser(null);
      }

      // A routine JWT refresh (`TOKEN_REFRESHED`) for the already-loaded user
      // never changes their profile row — skip re-querying `profiles` so background
      // token rotation cannot cause transient loading flickers or unnecessary renders.
      if (event === 'TOKEN_REFRESHED' && userRef.current?.uid === session.user.id) {
        return;
      }

      const result = await loadUserProfile(supabase, session.user.id, session.user.email!);
      if (result.status === 'found') {
        const enrichedUser: User = {
          ...result.user,
          marketingOptIn: Boolean(session.user.user_metadata?.marketing_opt_in),
          marketingOptInAt:
            typeof session.user.user_metadata?.marketing_opt_in_at === 'string'
              ? session.user.user_metadata.marketing_opt_in_at
              : undefined,
        };
        userRef.current = enrichedUser;
        setUser((prev) => (isSameUser(prev, enrichedUser) ? prev : enrichedUser));
        writeCachedUser(enrichedUser);
        setNeedsOnboarding(false);
        setGoogleUserInfo(null);
        // A real session with a profile means we're logged in, not logging
        // out — clears the overlay for the next time this user lands in (app).
        setIsLoggingOut(false);
      } else if (result.status === 'missing') {
        // Authenticated with Supabase, but no shop/profile exists yet.
        userRef.current = null;
        setUser(null);
        writeCachedUser(null);
        setNeedsOnboarding(true);
        setGoogleUserInfo({
          name: session.user.user_metadata?.full_name || session.user.user_metadata?.name || '',
          email: session.user.email!,
          isGoogleAccount: session.user.app_metadata?.provider === 'google',
        });
      }
      // If `result.status === 'error'`, keep the existing `user` in memory so
      // a transient network hiccup never unmounts the dashboard into a skeleton.
    },
    [supabase]
  );

  // On mount, immediately hydrate from local cached profile (WhatsApp-style instant offline boot)
  // so DataContext renders the cached Dashboard/Orders/Customers in <50ms even with zero internet,
  // while Supabase auth + profile sync silently in the background.
  useEffect(() => {
    const cached = readCachedUser();
    if (cached) {
      userRef.current = cached;
      setUser(cached);
      setLoading(false);
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) =>
        syncFromSession(session, 'INITIAL_SESSION').finally(() => setLoading(false))
      )
      .catch(() => setLoading(false));

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      syncFromSession(session, event);
    });

    return () => listener.subscription.unsubscribe();
  }, [supabase, syncFromSession]);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
      // Thrown as-is (not wrapped in a plain Error) so callers can use
      // isAuthRetryableFetchError() to tell a network/timeout failure
      // apart from genuinely wrong credentials, instead of always
      // assuming the latter.
      throw error;
    }
    // onAuthStateChange above picks up the new session and sets `user`.
    setLoading(false);
  }, [supabase]);

  const signup = useCallback(
    async (name: string, email: string, password: string, marketingOptIn: boolean = false) => {
      setLoading(true);
      try {
        // Shop creation now happens entirely in onboarding (see
        // app/onboarding/page.tsx + completeOnboarding) — signup only
        // creates the bare auth account, carrying `name` and optional
        // marketing consent through in user metadata.
        const optedIn = Boolean(marketingOptIn);
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${ROUTES.authConfirm(ROUTES.onboarding)}`,
            data: {
              name,
              marketing_opt_in: optedIn,
              marketing_opt_in_at: optedIn ? new Date().toISOString() : null,
            },
          },
        });
        if (error) throw new Error(formatUserFriendlyError(error, 'Could not create your account. Please try again.'));
        // When email confirmation is enabled, Supabase returns a synthetic user
        // with an empty `identities` array (and sends no email) if the address is
        // already registered. Surface a clear message instead of stranding the user
        // on the "Check your email" screen forever.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          throw new Error('An account with this email already exists. Try signing in or resetting your password.');
        }
        // If "Confirm email" is off in the Supabase project, signUp() already
        // returns a live session — no email step needed, log them straight in.
        // onAuthStateChange picks up that session automatically.
        return { needsEmailConfirmation: !data.session };
      } finally {
        setLoading(false);
      }
    },
    [supabase]
  );

  const signInWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Land on /onboarding directly — first-time users need to complete
      // shop setup before /dashboard is meaningful, and returning users
      // are bounced to /dashboard by the onboarding page guard below.
      options: { redirectTo: `${window.location.origin}${ROUTES.authConfirm(ROUTES.onboarding)}` },
    });
    if (error) throw new Error(formatUserFriendlyError(error, 'Could not sign in with Google. Please try again.'));
    // Browser navigates away to Google here — nothing else to do client-side.
  }, [supabase]);

  const signInWithGoogleIdToken = useCallback(
    async (idToken: string, nonce?: string, marketingOptIn?: boolean): Promise<{ hasProfile: boolean }> => {
      if (!idToken || typeof idToken !== 'string') {
        throw new Error('Missing Google sign-in token. Please try again.');
      }
      setLoading(true);
      try {
        const { data, error } = await supabase.auth.signInWithIdToken({
          provider: 'google',
          token: idToken,
          ...(nonce ? { nonce } : {}),
        });
        if (error) {
          throw new Error(formatUserFriendlyError(error, 'Could not sign in with Google. Please try again.'));
        }

        if (marketingOptIn && data.user) {
          await supabase.auth
            .updateUser({
              data: {
                marketing_opt_in: true,
                marketing_opt_in_at: new Date().toISOString(),
              },
            })
            .catch(() => undefined);
        }

        let hasProfile = false;
        if (data.user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id')
            .eq('id', data.user.id)
            .maybeSingle();
          hasProfile = Boolean(profile);
        }

        await syncFromSession(data.session, 'SIGNED_IN');
        return { hasProfile };
      } finally {
        setLoading(false);
      }
    },
    [supabase, syncFromSession]
  );

  const logout = useCallback(async () => {
    // Flip this first — the layout swaps to a full-screen overlay the
    // instant this is set, so the frame where `user`/shop data clears to
    // empty is never actually painted.
    setIsLoggingOut(true);
    try {
      // Race signOut against a 1.5s timeout so a slow Supabase network call
      // or offline condition never blocks the user on a spinner.
      await Promise.race([
        supabase.auth.signOut(),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch (err) {
      console.warn('Sign out warning:', err);
    } finally {
      setUser(null);
      userRef.current = null;
      clearUserLocalCaches();
      setNeedsOnboarding(false);
      setGoogleUserInfo(null);
      // Intentionally DO NOT clear `mtb_staff_device`, `mtb_shop_devices`, or `mtb_tailor_uid` cookies on logout
      // so this physical device stays permanently marked as a tailor/staff device and never triggers a false
      // "Client Opened Live Tracker" notification even if the tailor/staff views a tracking link while logged out.
      // Direct hard redirect to /login ensures all memory/state/service-worker
      // caches are cleanly flushed and lands on the login page immediately.
      window.location.href = ROUTES.login;
    }
  }, [supabase]);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${ROUTES.authConfirm(ROUTES.resetPassword)}`,
    });
    if (error) throw new Error(formatUserFriendlyError(error, 'Could not send reset link. Please try again.'));
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    await syncFromSession(session);
  }, [supabase, syncFromSession]);

  const updateAvatar = useCallback(async (avatarUrl: string) => {
    if (!user) return;
    const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl || null }).eq('id', user.uid);
    if (error) throw new Error(formatUserFriendlyError(error, 'Could not update your profile photo. Please try again.'));
    await refreshProfile();
  }, [supabase, user, refreshProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isOwner: isOwnerLikeRole(user?.role),
      isStaff: user?.role === 'Staff',
      needsOnboarding,
      googleUserInfo,
      isLoggingOut,
      login,
      signup,
      signInWithGoogle,
      signInWithGoogleIdToken,
      logout,
      resetPassword,
      refreshProfile,
      updateAvatar,
    }),
    [user, loading, needsOnboarding, googleUserInfo, isLoggingOut, login, signup, signInWithGoogle, signInWithGoogleIdToken, logout, resetPassword, refreshProfile, updateAvatar]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
