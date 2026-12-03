import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

export interface MappedLoginError {
  message: string;
  needsEmailConfirmation?: boolean;
}

/**
 * Maps any Supabase auth error thrown during login into a clear, actionable
 * message for the user instead of a vague "Something went wrong".
 */
export function mapLoginError(err: unknown): MappedLoginError {
  if (isAuthRetryableFetchError(err)) {
    return {
      message: 'Could not reach the server — check your internet connection and try again.',
    };
  }

  const code =
    isAuthApiError(err) && typeof err.code === 'string'
      ? err.code
      : typeof (err as { code?: unknown })?.code === 'string'
        ? ((err as { code: string }).code)
        : '';

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown })?.message === 'string'
        ? (err as { message: string }).message
        : '';

  if (code === 'email_not_confirmed' || /email not confirmed/i.test(rawMessage)) {
    return {
      message: 'Please verify your email address first — check your inbox (and spam folder) for your confirmation link.',
      needsEmailConfirmation: true,
    };
  }

  if (
    code === 'invalid_credentials' ||
    /invalid login credentials/i.test(rawMessage)
  ) {
    return {
      message: 'Incorrect email or password. Please check your details and try again.',
    };
  }

  if (
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    /rate limit|too many requests/i.test(rawMessage)
  ) {
    return {
      message: 'Too many login attempts — please wait a minute and try again.',
    };
  }

  if (code === 'captcha_failed' || /captcha/i.test(rawMessage)) {
    return {
      message: 'Security verification failed. Please refresh the page and try again.',
    };
  }

  if (code === 'user_banned' || /banned|disabled/i.test(rawMessage)) {
    return {
      message: 'This account has been disabled. Please contact support for help.',
    };
  }

  if (rawMessage && rawMessage.length <= 160 && !/unexpected|internal/i.test(rawMessage)) {
    return { message: rawMessage };
  }

  return {
    message: 'Could not sign you in right now — please check your connection and try again.',
  };
}
