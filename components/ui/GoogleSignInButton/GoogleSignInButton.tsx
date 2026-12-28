'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './GoogleSignInButton.module.css';

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce?: string;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

function generateRawNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function hashNonceSha256(rawNonce: string): Promise<string | undefined> {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') {
    return undefined;
  }
  const encoded = new TextEncoder().encode(rawNonce);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    });
    script.addEventListener('error', () => {
      reject(new Error('Failed to load Google Sign-In'));
    });
    document.head.appendChild(script);
  });
}

export interface GoogleSignInButtonProps {
  mode: 'signin' | 'signup';
  disabled?: boolean;
  loading?: boolean;
  requireTerms?: boolean;
  termsAccepted?: boolean;
  onTermsRequired?: () => void;
  onBeforeAuth?: () => boolean | void;
  onCredential: (idToken: string, nonce?: string) => Promise<void>;
  onFallbackOAuth: () => Promise<void>;
  onError: (message: string) => void;
  /** Optional override for tests; defaults to NEXT_PUBLIC_GOOGLE_CLIENT_ID. */
  clientIdOverride?: string;
}

export default function GoogleSignInButton({
  mode,
  disabled = false,
  loading = false,
  requireTerms = false,
  termsAccepted = true,
  onTermsRequired,
  onBeforeAuth,
  onCredential,
  onFallbackOAuth,
  onError,
  clientIdOverride,
}: GoogleSignInButtonProps) {
  const clientId = (clientIdOverride ?? process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const gisContainerRef = useRef<HTMLDivElement | null>(null);
  const rawNonceRef = useRef<string | undefined>(undefined);
  const onCredentialRef = useRef(onCredential);
  const onBeforeAuthRef = useRef(onBeforeAuth);
  const onErrorRef = useRef(onError);

  const [gisReady, setGisReady] = useState(false);
  const [gisFailed, setGisFailed] = useState(false);
  const [nonceVersion, setNonceVersion] = useState(0);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onBeforeAuthRef.current = onBeforeAuth;
    onErrorRef.current = onError;
  }, [onCredential, onBeforeAuth, onError]);

  const blockedByTerms = requireTerms && !termsAccepted;
  const shouldUseGis = Boolean(clientId) && !gisFailed;

  const initGisButton = useCallback(async () => {
    if (!shouldUseGis || blockedByTerms) return;
    const container = gisContainerRef.current;
    if (!container) return;

    try {
      await loadGisScript();
      const gsiId = window.google?.accounts?.id;
      if (!gsiId) {
        setGisFailed(true);
        return;
      }

      const rawNonce = generateRawNonce();
      const hashedNonce = await hashNonceSha256(rawNonce);
      // Only send rawNonce to Supabase if we were able to hash it for Google.
      rawNonceRef.current = hashedNonce ? rawNonce : undefined;

      gsiId.initialize({
        client_id: clientId,
        nonce: hashedNonce,
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: 'popup',
        callback: async (response: GoogleCredentialResponse) => {
          const token = response?.credential;
          if (!token) {
            onErrorRef.current('Google did not return a sign-in token. Please try again.');
            setNonceVersion((v) => v + 1);
            return;
          }
          if (onBeforeAuthRef.current?.() === false) {
            return;
          }
          try {
            await onCredentialRef.current(token, rawNonceRef.current);
          } catch (err) {
            onErrorRef.current(
              err instanceof Error ? err.message : 'Failed to sign in with Google. Please try again.'
            );
            setNonceVersion((v) => v + 1);
          }
        },
      });

      const measuredWidth = wrapperRef.current?.getBoundingClientRect().width || 360;
      const buttonWidth = Math.max(240, Math.min(400, Math.round(measuredWidth)));
      container.innerHTML = '';
      gsiId.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: mode === 'signup' ? 'signup_with' : 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'center',
        width: buttonWidth,
      });
      setGisReady(true);
    } catch {
      setGisFailed(true);
    }
  }, [shouldUseGis, blockedByTerms, clientId, mode]);

  useEffect(() => {
    if (!shouldUseGis || blockedByTerms) {
      setGisReady(false);
      return;
    }
    void initGisButton();
  }, [shouldUseGis, blockedByTerms, nonceVersion, initGisButton]);

  const handleFallbackClick = async () => {
    if (blockedByTerms) {
      onTermsRequired?.();
      return;
    }
    if (onBeforeAuth?.() === false) {
      return;
    }
    await onFallbackOAuth();
  };

  const buttonLabel = mode === 'signup' ? 'Sign up with Google' : 'Sign in with Google';
  const showFallbackButton = !shouldUseGis || blockedByTerms || !gisReady;

  return (
    <div ref={wrapperRef} className={styles.wrapper} data-testid="google-signin-wrapper">
      {shouldUseGis && !blockedByTerms && (
        <div
          ref={gisContainerRef}
          className={gisReady ? styles.gisContainer : styles.gisContainerHidden}
          data-testid="google-gis-container"
        />
      )}

      {showFallbackButton && (
        <button
          type="button"
          className={styles.googleButton}
          onClick={handleFallbackClick}
          disabled={disabled || loading}
        >
          {loading && <Symbol name="progress_activity" className="global-spinner" />}
          <svg className={styles.googleIcon} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              fill="#EA4335"
            />
          </svg>
          {buttonLabel}
        </button>
      )}

      {loading && gisReady && !showFallbackButton && (
        <div className={styles.loadingOverlay} role="status" aria-live="polite">
          <Symbol name="progress_activity" className="global-spinner" />
          Signing in with Google...
        </div>
      )}
    </div>
  );
}

