'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { notifyIfOffline } from '@/lib/offline/requireOnline';
import { createClient } from '@/lib/supabase/client';
import { mapLoginError } from '@/lib/authErrors';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import AuthInput from '@/components/ui/AuthInput/AuthInput';
import { loginSchema, type LoginInput } from '@/lib/validations';
import { ROUTES } from '@/lib/routes';
import { isCapacitorNative } from '@/lib/nativeShell';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton/GoogleSignInButton';
import styles from './page.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import BrandWordmark from '@/components/ui/BrandWordmark/BrandWordmark';

export default function LoginPage() {
  const router = useRouter();
  const { login, signInWithGoogle, signInWithGoogleIdToken } = useAuth();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState('');
  const [isNativeApp, setIsNativeApp] = useState(false);

  useEffect(() => {
    setIsNativeApp(isCapacitorNative());
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const urlError = url.searchParams.get('error');
      let shouldCleanUrl = false;
      if (urlError === 'confirmation_failed') {
        setApiError(
          'That email link has expired or was already used. Sign in below, or request a new link.'
        );
        url.searchParams.delete('error');
        shouldCleanUrl = true;
      }
      if (url.searchParams.has('password') || url.searchParams.has('email')) {
        url.searchParams.delete('password');
        url.searchParams.delete('email');
        shouldCleanUrl = true;
      }
      if (shouldCleanUrl) {
        window.history.replaceState({}, '', url.pathname + (url.search || ''));
      }
    }

    const handleFocus = () => {
      setGoogleLoading(false);
    };
    window.addEventListener('pageshow', handleFocus);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('pageshow', handleFocus);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const onSubmit = async (data: LoginInput) => {
    if (notifyIfOffline(showToast, 'Signing in')) {
      setApiError('You are offline. Please connect to the internet to sign in.');
      return;
    }
    setApiError('');
    setResendNotice('');
    setUnconfirmedEmail(null);
    setSubmitting(true);
    try {
      await login(data.email.trim(), data.password);
      router.push(ROUTES.dashboard);
    } catch (err) {
      const mapped = mapLoginError(err);
      setApiError(mapped.message);
      if (mapped.needsEmailConfirmation) {
        setUnconfirmedEmail(data.email.trim());
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!unconfirmedEmail || resendingEmail || resendCooldown > 0) return;
    setResendingEmail(true);
    setResendNotice('');
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: unconfirmedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}${ROUTES.authConfirm(ROUTES.onboarding)}`,
        },
      });
      if (error) {
        setResendNotice(formatUserFriendlyError(error, 'Could not resend confirmation email right now.'));
      } else {
        setResendNotice(`Confirmation email resent to ${unconfirmedEmail}. Check your inbox.`);
        setResendCooldown(60);
      }
    } catch (err) {
      setResendNotice(formatUserFriendlyError(err, 'Could not resend confirmation email — please check your connection.'));
    } finally {
      setResendingEmail(false);
    }
  };

  const handleGoogle = async () => {
    if (notifyIfOffline(showToast, 'Signing in with Google')) {
      setApiError('You are offline. Please connect to the internet to sign in.');
      return;
    }
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setGoogleLoading(false);
      setApiError(err instanceof Error ? err.message : 'Failed to sign in with Google');
    }
  };

  const handleGoogleIdToken = async (idToken: string, nonce?: string) => {
    setApiError('');
    setGoogleLoading(true);
    try {
      const { hasProfile } = await signInWithGoogleIdToken(idToken, nonce);
      router.push(hasProfile ? ROUTES.dashboard : ROUTES.onboarding);
    } catch (err) {
      setGoogleLoading(false);
      setApiError(err instanceof Error ? err.message : 'Failed to sign in with Google');
    }
  };

  return (
    <div className={styles.container}>
      {/* Sewing Machine Logo */}
      <div className={styles.logoWrapper}>
        <BrandIcon alt="MyStitchBook" className={styles.sewingMachineSvg} />
      </div>

      {/* Brand Title */}
      <div className={styles.brandTitle}>
        <BrandWordmark height={30} />
      </div>

      <form
        method="post"
        action="#"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(onSubmit)(e);
        }}
      >
        {apiError && (
          <div className={styles.errorBanner} role="alert">
            <div>{apiError}</div>
            {unconfirmedEmail && (
              <div style={{ marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={handleResendConfirmation}
                  disabled={resendingEmail || resendCooldown > 0}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: 'inherit',
                    textDecoration: 'underline',
                    fontWeight: 600,
                    fontSize: '13px',
                    cursor: resendingEmail || resendCooldown > 0 ? 'default' : 'pointer',
                    opacity: resendingEmail || resendCooldown > 0 ? 0.7 : 1,
                  }}
                >
                  {resendingEmail
                    ? 'Sending confirmation link...'
                    : resendCooldown > 0
                      ? `Resend available in ${resendCooldown}s`
                      : 'Resend confirmation email'}
                </button>
                {resendNotice && (
                  <div style={{ marginTop: '4px', fontSize: '12px', opacity: 0.9 }}>
                    {resendNotice}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Email Field */}
        <div>
          <AuthInput
            id="email"
            type="email"
            label="Email"
            {...register('email')}
          />
          {errors.email && <div className={styles.errorText}>{errors.email.message}</div>}
        </div>

        {/* Password Field */}
        <div style={{ marginTop: '1rem' }}>
          <AuthInput
            id="password"
            type="password"
            label="Password"
            hasEyeIcon
            {...register('password')}
          />
          {errors.password && <div className={styles.errorText}>{errors.password.message}</div>}
        </div>

        {/* Forgot Password */}
        <div className={styles.forgotPasswordWrapper}>
          <Link href={ROUTES.forgotPassword} className={styles.forgotPasswordLink}>
            Forgot password?
          </Link>
        </div>

        {/* Log in Button */}
        <button type="submit" className={styles.loginButton} disabled={submitting}>
          {submitting && <Symbol name="progress_activity" className="global-spinner" />}
          {submitting ? 'Logging in...' : 'Log in'}
        </button>

        {!isNativeApp && (
          <>
            {/* Divider */}
            <div className={styles.divider}>
              <span className={styles.dividerLine} />
              <span className={styles.dividerText}>or</span>
              <span className={styles.dividerLine} />
            </div>

            {/* Google CTA (hidden inside embedded native WebView where Google blocks OAuth with 403 disallowed_useragent) */}
            <GoogleSignInButton
              mode="signin"
              disabled={submitting}
              loading={googleLoading}
              onBeforeAuth={() => {
                if (notifyIfOffline(showToast, 'Signing in with Google')) {
                  setApiError('You are offline. Please connect to the internet to sign in.');
                  return false;
                }
                return true;
              }}
              onCredential={handleGoogleIdToken}
              onFallbackOAuth={handleGoogle}
              onError={(msg) => {
                setGoogleLoading(false);
                setApiError(msg);
              }}
            />
          </>
        )}

        {/* Footer separator text */}
        <div className={styles.footerLabel}>Don’t have an account?</div>

        {/* Register Link */}
        <Link href={ROUTES.signup} className={styles.registerButton}>
          Register
        </Link>
      </form>
    </div>
  );
}
