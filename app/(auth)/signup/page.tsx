'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import AuthInput from '@/components/ui/AuthInput/AuthInput';
import { signupSchema, type SignupInput } from '@/lib/validations';
import { ROUTES } from '@/lib/routes';
import { isCapacitorNative } from '@/lib/nativeShell';
import styles from './page.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import BrandWordmark from '@/components/ui/BrandWordmark/BrandWordmark';

export default function SignupPage() {
  const router = useRouter();
  const { signup, signInWithGoogle } = useAuth();
  const [apiError, setApiError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState('');
  const [resendError, setResendError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const termsRowRef = useRef<HTMLLabelElement | null>(null);

  useEffect(() => {
    setIsNativeApp(isCapacitorNative());
  }, []);

  const highlightTermsCheckbox = () => {
    const row = termsRowRef.current;
    if (!row) return;
    row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const input = row.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    input?.focus();
  };

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      acceptTerms: false,
      marketingOptIn: false,
    },
  });

  const emailWatcher = watch('email');
  const acceptTermsWatcher = watch('acceptTerms');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('password') || url.searchParams.has('email') || url.searchParams.has('name')) {
        url.searchParams.delete('password');
        url.searchParams.delete('email');
        url.searchParams.delete('name');
        window.history.replaceState({}, '', url.pathname + (url.search || ''));
      }
      const ref = url.searchParams.get('ref');
      if (ref) {
        document.cookie = `mtb_ref_code=${encodeURIComponent(ref.trim().toUpperCase())}; path=/; max-age=${30 * 24 * 3600}; SameSite=Lax`;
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

  const handleGoogle = async () => {
    if (!acceptTermsWatcher) {
      setError('acceptTerms', {
        type: 'manual',
        message: 'Tick this box first to confirm you are 18+ and agree to our Terms and Privacy Policy',
      });
      highlightTermsCheckbox();
      return;
    }
    try {
      sessionStorage.setItem('mtb_terms_accepted', '1');
    } catch {
      // ignore storage restrictions
    }
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setGoogleLoading(false);
      setApiError(err instanceof Error ? err.message : 'Failed to sign up with Google');
    }
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const onSubmit = async (data: SignupInput) => {
    setApiError('');
    setSubmitting(true);
    try {
      const normalizedEmail = data.email.trim();
      const { needsEmailConfirmation } = await signup(
        data.name,
        normalizedEmail,
        data.password,
        Boolean(data.marketingOptIn)
      );
      if (needsEmailConfirmation) {
        setSubmittedEmail(normalizedEmail);
        setResendNotice('');
        setResendError('');
        setResendCooldown(0);
        setSubmitted(true);
      } else {
        router.push(ROUTES.onboarding);
      }
    } catch (err) {
      setApiError(formatUserFriendlyError(err, 'Could not create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = (submittedEmail || emailWatcher || '').trim();
    if (!targetEmail || resendingEmail || resendCooldown > 0) return;
    setResendingEmail(true);
    setResendNotice('');
    setResendError('');
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
        options: {
          emailRedirectTo: `${window.location.origin}${ROUTES.authConfirm(ROUTES.onboarding)}`,
        },
      });
      if (error) {
        setResendError(formatUserFriendlyError(error, 'Could not resend confirmation email right now.'));
      } else {
        setResendNotice(`Confirmation link resent to ${targetEmail}. Check your inbox or spam folder.`);
        setResendCooldown(60);
      }
    } catch (err) {
      setResendError(formatUserFriendlyError(err, 'Could not resend confirmation email. Please check your connection.'));
    } finally {
      setResendingEmail(false);
    }
  };

  if (submitted) {
    const displayEmail = (submittedEmail || emailWatcher || '').trim();
    return (
      <div className={styles.container}>
        <div className={styles.logoWrapper}>
          <BrandIcon alt="MyStitchBook" className={styles.sewingMachineSvg} />
        </div>
        <div className={styles.brandTitle}>
          <BrandWordmark height={30} />
        </div>
        <div className={styles.successWrapper}>
          <div className={styles.successIconWrapper}>
            <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
          <h2 className={styles.successHeading}>Check your email</h2>
          <p className={styles.successText}>
            We&apos;ve sent a confirmation link to <br /><strong>{displayEmail}</strong><br />
            Click it to finish setting up your workspace.
          </p>
          {resendNotice && (
            <p
              role="status"
              style={{
                marginTop: '14px',
                fontSize: '0.875rem',
                color: 'var(--sf-brand-indigo, #4338CA)',
                fontWeight: 500,
              }}
            >
              {resendNotice}
            </p>
          )}
          {resendError && (
            <p
              role="alert"
              style={{
                marginTop: '14px',
                fontSize: '0.875rem',
                color: 'var(--sf-error, #DC2626)',
                fontWeight: 500,
              }}
            >
              {resendError}
            </p>
          )}
          <button
            type="button"
            onClick={handleResendConfirmation}
            disabled={resendingEmail || resendCooldown > 0 || !displayEmail}
            style={{
              marginTop: '18px',
              background: 'transparent',
              border: '1px solid var(--sf-border-light, rgba(67, 56, 202, 0.22))',
              borderRadius: '10px',
              padding: '10px 18px',
              fontSize: '0.9rem',
              fontWeight: 600,
              color: resendingEmail || resendCooldown > 0 ? 'var(--sf-text-secondary)' : 'var(--sf-brand-indigo, #4338CA)',
              cursor: resendingEmail || resendCooldown > 0 ? 'default' : 'pointer',
              opacity: resendingEmail || resendCooldown > 0 ? 0.65 : 1,
            }}
          >
            {resendingEmail
              ? 'Sending confirmation link...'
              : resendCooldown > 0
                ? `Resend available in ${resendCooldown}s`
                : 'Resend confirmation email'}
          </button>
          <Link href={ROUTES.login} className={styles.registerButton} style={{ marginTop: '16px' }}>
            Back to Login
          </Link>
        </div>
      </div>
    );
  }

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
          handleSubmit(onSubmit, (formErrors) => {
            if (formErrors.acceptTerms) {
              highlightTermsCheckbox();
            }
          })(e);
        }}
      >
        {apiError && <div className={styles.errorBanner}>{apiError}</div>}

        {/* Full Name Field */}
        <div>
          <AuthInput
            id="name"
            type="text"
            label="Full Name"
            {...register('name')}
          />
          {errors.name && <div className={styles.errorText}>{errors.name.message}</div>}
        </div>

        {/* Email Field */}
        <div style={{ marginTop: '0.75rem' }}>
          <AuthInput
            id="email"
            type="email"
            label="Email"
            {...register('email')}
          />
          {errors.email && <div className={styles.errorText}>{errors.email.message}</div>}
        </div>

        {/* Password Field */}
        <div style={{ marginTop: '0.75rem' }}>
          <AuthInput
            id="password"
            type="password"
            label="Password"
            hasEyeIcon
            {...register('password')}
          />
          {errors.password && <div className={styles.errorText}>{errors.password.message}</div>}
        </div>

        {/* Confirm Password Field */}
        <div style={{ marginTop: '0.75rem' }}>
          <AuthInput
            id="confirmPw"
            type="password"
            label="Confirm Password"
            hasEyeIcon
            {...register('confirmPw')}
          />
          {errors.confirmPw && <div className={styles.errorText}>{errors.confirmPw.message}</div>}
        </div>

        {/* Unified Consent Checkboxes (Required 18+/Terms + Optional Marketing) */}
        <div className={styles.consentGroup}>
          <label
            ref={termsRowRef}
            className={`${styles.consentRow} ${errors.acceptTerms ? styles.consentRowError : ''}`}
            htmlFor="acceptTerms"
          >
            <input
              id="acceptTerms"
              type="checkbox"
              className={styles.consentCheckbox}
              aria-invalid={Boolean(errors.acceptTerms)}
              {...register('acceptTerms')}
            />
            <span className={styles.consentText}>
              I confirm I am at least 18 years old and agree to the{' '}
              <Link href={ROUTES.terms} target="_blank" rel="noopener noreferrer" className={styles.consentLink}>
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link href={ROUTES.privacy} target="_blank" rel="noopener noreferrer" className={styles.consentLink}>
                Privacy Policy
              </Link>
              <span className={styles.requiredMark} aria-hidden="true"> *</span>
            </span>
          </label>
          {errors.acceptTerms && <div className={styles.errorText} role="alert">{errors.acceptTerms.message}</div>}

          <label className={styles.consentRow} htmlFor="marketingOptIn">
            <input
              id="marketingOptIn"
              type="checkbox"
              className={styles.consentCheckbox}
              {...register('marketingOptIn')}
            />
            <span className={styles.consentTextMuted}>
              Send me product updates and tailoring tips (optional)
            </span>
          </label>
        </div>

        {/* Primary Submit Button */}
        <button
          type="submit"
          className={styles.loginButton}
          disabled={submitting}
          style={{ marginTop: '12px' }}
        >
          {submitting && <Symbol name="progress_activity" className="global-spinner" />}
          {submitting ? 'Creating Account...' : 'Create Account'}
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
            <button
              type="button"
              className={styles.googleButton}
              onClick={handleGoogle}
              disabled={submitting || googleLoading}
            >
              {googleLoading && <Symbol name="progress_activity" className="global-spinner" />}
              <svg className={styles.googleIcon} viewBox="0 0 24 24" width="20" height="20">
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
              Sign up with Google
            </button>
          </>
        )}

        {/* Footer label */}
        <div className={styles.footerLabel}>Already have an account?</div>

        {/* Secondary Link to Login */}
        <Link href={ROUTES.login} className={styles.registerButton}>
          Log in
        </Link>
      </form>
    </div>
  );
}
