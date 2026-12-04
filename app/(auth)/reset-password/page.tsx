'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createClient } from '@/lib/supabase/client';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import AuthInput from '@/components/ui/AuthInput/AuthInput';
import { updatePasswordSchema, type UpdatePasswordInput } from '@/lib/validations';
import { ROUTES } from '@/lib/routes';
import styles from './page.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import BrandWordmark from '@/components/ui/BrandWordmark/BrandWordmark';

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [done, setDone] = useState(false);
  const [isWelcomeInvite, setIsWelcomeInvite] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.get('welcome') === '1') {
        setIsWelcomeInvite(true);
      }
      if (url.searchParams.has('password') || url.searchParams.has('confirmPw') || url.searchParams.has('email')) {
        url.searchParams.delete('password');
        url.searchParams.delete('confirmPw');
        url.searchParams.delete('email');
        window.history.replaceState({}, '', url.pathname + (url.search || ''));
      }
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema),
  });

  const onSubmit = async (data: UpdatePasswordInput) => {
    setApiError('');
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: data.password });
      if (updateError) {
        if (updateError.message.toLowerCase().includes('session')) {
          throw new Error('This link has expired or is invalid. Please request a new password reset.');
        }
        throw new Error(formatUserFriendlyError(updateError, 'Could not update your password. Please try again.'));
      }
      setDone(true);
      setTimeout(() => router.push(ROUTES.dashboard), 1500);
    } catch (err) {
      setApiError(formatUserFriendlyError(err, 'Could not reset password. The link may have expired — request a new one.'));
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className={styles.container}>
        <div className={styles.logoWrapper}>
          <BrandIcon alt="MyStitchBook" className={styles.sewingMachineSvg} />
        </div>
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
          <h2 className={styles.successHeading}>
            {isWelcomeInvite ? 'You are all set' : 'Password updated'}
          </h2>
          <p className={styles.successText}>Taking you to your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.logoWrapper}>
        <BrandIcon alt="MyStitchBook" className={styles.sewingMachineSvg} />
      </div>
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
          {isWelcomeInvite
            ? 'Welcome to MyStitchBook. Create your password to finish joining your workshop.'
            : 'Choose a new password for your account.'}
        </p>

        <div>
          <AuthInput
            id="password"
            type="password"
            label="New Password"
            hasEyeIcon
            {...register('password')}
          />
          {errors.password && <div className={styles.errorText}>{errors.password.message}</div>}
        </div>

        <div style={{ marginTop: '1rem' }}>
          <AuthInput
            id="confirmPw"
            type="password"
            label="Confirm Password"
            hasEyeIcon
            {...register('confirmPw')}
          />
          {errors.confirmPw && <div className={styles.errorText}>{errors.confirmPw.message}</div>}
        </div>

        <button type="submit" className={styles.loginButton} disabled={loading} style={{ marginTop: '24px' }}>
          {loading && <Symbol name="progress_activity" className="global-spinner" />}
          {loading
            ? (isWelcomeInvite ? 'Saving...' : 'Updating...')
            : (isWelcomeInvite ? 'Create Password' : 'Update password')}
        </button>
      </form>
    </div>
  );
}
