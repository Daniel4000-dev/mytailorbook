import { isAuthApiError } from '@supabase/supabase-js';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';

export interface MappedLoginError {
  message: string;
  needsEmailConfirmation?: boolean;
}

/**
 * Maps any Supabase auth error thrown during login into a clear, actionable
 * message for the user instead of a vague "Something went wrong".
 */
export function mapLoginError(err: unknown): MappedLoginError {
  const code =
    isAuthApiError(err) && typeof err.code === 'string'
      ? err.code
      : typeof (err as { code?: unknown })?.code === 'string'
        ? (err as { code: string }).code
        : '';

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown })?.message === 'string'
        ? (err as { message: string }).message
        : '';

  const needsEmailConfirmation =
    code === 'email_not_confirmed' || /email not confirmed/i.test(rawMessage);

  return {
    message: formatUserFriendlyError(
      err,
      'Could not sign you in right now — please check your connection and try again.'
    ),
    ...(needsEmailConfirmation ? { needsEmailConfirmation: true } : {}),
  };
}
