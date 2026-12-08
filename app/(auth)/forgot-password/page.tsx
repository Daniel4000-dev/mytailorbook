'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/contexts/AuthContext';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import AuthInput from '@/components/ui/AuthInput/AuthInput';
import { resetPasswordSchema, type ResetPasswordInput } from '@/lib/validations';
import { ROUTES } from '@/lib/routes';
import styles from './page.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import BrandWordmark from '@/components/ui/BrandWordmark/BrandWordmark';

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('email')) {
        url.searchParams.delete('email');
        window.history.replaceState({}, '', url.pathname + (url.search || ''));
      }
    }
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
  });

  const emailWatcher = watch('email');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const onSubmit = async (data: ResetPasswordInput) => {
    setApiError('');
    setSubmitting(true);
    try {
      const normalized = data.email.trim();
      await resetPassword(normalized);
      setSentEmail(normalized);
      setResendNotice('');
      setResendError('');
      setResendCooldown(60);
      setSent(true);
    } catch (err) {
      setApiError(formatUserFriendlyError(err, 'Could not send reset link. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    const target = (sentEmail || emailWatcher || '').trim();
    if (!target || resending || resendCooldown > 0) return;
    setResending(true);
    setResendNotice('');
    setResendError('');
    try {
      await resetPassword(target);
      setResendNotice(`Reset link resent to ${target}. Check your inbox or spam folder.`);
      setResendCooldown(60);
    } catch (err) {
      setResendError(formatUserFriendlyError(err, 'Could not resend reset link right now.'));
    } finally {
      setResending(false);
    }
  };

  if (sent) {
    return (
      <div className={styles.container}>
        {/* Sewing Machine Logo */}
        <div className={styles.logoWrapper}>
          <BrandIcon alt="MyStitchBook" className={styles.sewingMachineSvg} />
        </div>

        {/* Brand Title */}
        <div className={styles.brandTitle}>
          <BrandWordmark height={32} />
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
            We&apos;ve sent a password reset link to <br/>
            <strong>{sentEmail || emailWatcher}</strong>
          </p>
          {resendNotice && (
            <p role="status" style={{ marginTop: '14px', fontSize: '0.875rem', color: 'var(--sf-brand-indigo, #4338CA)', fontWeight: 500 }}>
              {resendNotice}
            </p>
          )}
          {resendError && (
            <p role="alert" style={{ marginTop: '14px', fontSize: '0.875rem', color: 'var(--sf-error, #DC2626)', fontWeight: 500 }}>
              {resendError}
            </p>
          )}
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || resendCooldown > 0 || !(sentEmail || emailWatcher)}
            style={{
              marginTop: '18px',
              background: 'transparent',
              border: '1px solid var(--sf-border-light, rgba(67, 56, 202, 0.22))',
              borderRadius: '10px',
              padding: '10px 18px',
              fontSize: '0.9rem',
              fontWeight: 600,
              color: resending || resendCooldown > 0 ? 'var(--sf-text-secondary)' : 'var(--sf-brand-indigo, #4338CA)',
              cursor: resending || resendCooldown > 0 ? 'default' : 'pointer',
              opacity: resending || resendCooldown > 0 ? 0.65 : 1,
            }}
          >
            {resending
              ? 'Sending reset link...'
              : resendCooldown > 0
                ? `Resend available in ${resendCooldown}s`
                : 'Resend reset link'}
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
        <BrandWordmark height={32} />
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
        {apiError && <div className={styles.errorBanner}>{apiError}</div>}

        <p className={styles.subheading}>
          Enter your email and we&apos;ll send you a password reset link.
        </p>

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

        {/* Primary Submit Button */}
        <button type="submit" className={styles.loginButton} disabled={submitting} style={{ marginTop: '24px' }}>
          {submitting && <Symbol name="progress_activity" className="global-spinner" />}
          {submitting ? 'Sending link...' : 'Send reset link'}
        </button>

        {/* Footer separator */}
        <div className={styles.footerLabel}>Remember your password?</div>

        {/* Secondary Back to Login Link */}
        <Link href={ROUTES.login} className={styles.registerButton}>
          Back to Login
        </Link>
      </form>
    </div>
  );
}
