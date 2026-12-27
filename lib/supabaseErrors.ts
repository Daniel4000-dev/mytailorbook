import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

export interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

const DEFAULT_FALLBACK = 'Something went wrong while saving your changes. Please try again.';

/**
 * Translates raw Supabase Auth, Postgres/PostgREST, Storage, and Network errors
 * into clear, plain-English messages that tell the user what happened and what
 * to do next.
 *
 * Safe by design: if `err` is already a clean, human-written application error
 * message, it is returned untouched so existing validation and domain messages
 * are never altered.
 */
export function formatUserFriendlyError(
  err: unknown,
  fallback: string = DEFAULT_FALLBACK
): string {
  if (!err) return fallback;

  if (isAuthRetryableFetchError(err)) {
    const status = typeof (err as SupabaseLikeError)?.status === 'number' ? (err as SupabaseLikeError).status : 0;
    if (status && status >= 500) {
      return 'The authentication or email service is temporarily unavailable. Please wait a moment and try again.';
    }
    return 'Could not reach the server — check your internet connection and try again.';
  }

  const rawCode =
    isAuthApiError(err) && typeof err.code === 'string'
      ? err.code
      : typeof (err as SupabaseLikeError)?.code === 'string'
        ? (err as SupabaseLikeError).code || ''
        : '';

  const rawMessage =
    typeof err === 'string'
      ? err.trim()
      : err instanceof Error
        ? err.message.trim()
        : typeof (err as SupabaseLikeError)?.message === 'string'
          ? ((err as SupabaseLikeError).message || '').trim()
          : '';

  const code = rawCode.trim();
  const lower = rawMessage.toLowerCase();

  // ── 1. Network / Offline / Timeout ─────────────────────────────────────────
  if (
    /failed to fetch|fetch failed|networkerror|load failed|err_internet_disconnected|network request failed|econnrefused|enotfound/i.test(
      rawMessage
    )
  ) {
    return 'Could not reach the server — check your internet connection and try again.';
  }
  if (code === '57014' || /statement timeout|canceling statement due to|aborterror|timed out/i.test(rawMessage)) {
    return 'That took longer than expected. Please check your connection and try again.';
  }

  // ── 2. Supabase Auth Errors ────────────────────────────────────────────────
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(rawMessage)) {
    return 'Please verify your email address first — check your inbox (and spam folder) for your confirmation link.';
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(rawMessage)) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    /user already registered|already been registered/i.test(rawMessage)
  ) {
    return 'An account with this email already exists. Try logging in instead.';
  }
  if (
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    /for security purposes, you can only request this after|rate limit|too many requests|email rate limit exceeded/i.test(
      rawMessage
    )
  ) {
    return 'Too many attempts — please wait a minute before trying again.';
  }
  if (code === 'same_password' || /new password should be different from the old password/i.test(rawMessage)) {
    return 'Please choose a new password that is different from your current password.';
  }
  if (code === 'weak_password' || /password should be at least/i.test(rawMessage)) {
    return 'Your password is too weak. Use at least 6 characters with a mix of letters and numbers.';
  }
  if (
    code === 'otp_expired' ||
    code === 'flow_state_expired' ||
    code === 'session_not_found' ||
    /auth session missing|jwt expired|invalid refresh token|token has expired|email link is invalid or has expired/i.test(
      rawMessage
    )
  ) {
    return 'Your session or link has expired. Please sign in again or request a fresh link.';
  }
  if (code === 'captcha_failed' || /captcha/i.test(rawMessage)) {
    return 'Security verification failed. Please refresh the page and try again.';
  }
  if (code === 'user_banned' || /user is banned/i.test(rawMessage)) {
    return 'This account has been disabled. Please contact support for help.';
  }

  // ── 3. Postgres / PostgREST Database Errors ────────────────────────────────
  if (code === '23505' || /duplicate key value violates unique constraint/i.test(rawMessage)) {
    if (/slug/i.test(rawMessage)) {
      return 'That public web link is already taken. Please choose a slightly different name.';
    }
    if (/email/i.test(rawMessage)) {
      return 'This email address is already in use. Please use a different email.';
    }
    if (/phone|whatsapp/i.test(rawMessage)) {
      return 'A record with this phone number already exists.';
    }
    return 'This record already exists. Please check for duplicates and try again.';
  }
  if (code === '23503' || /violates foreign key constraint/i.test(rawMessage)) {
    return 'This item is linked to existing workshop records and cannot be modified that way.';
  }
  if (code === '23502' || /null value in column/i.test(rawMessage)) {
    return 'Some required details are missing. Please fill in all required fields and try again.';
  }
  if (code === '22P02' || /invalid input syntax for type/i.test(rawMessage)) {
    return 'One of the values entered is in an invalid format. Please review your entries and try again.';
  }
  if (
    code === '42501' ||
    /violates row-level security policy|permission denied for (table|relation|schema)/i.test(rawMessage)
  ) {
    return 'You do not have permission to perform this action. Please sign in again or contact your shop owner.';
  }
  if (code === 'PGRST116' || /json object requested, multiple \(or no\) rows returned/i.test(rawMessage)) {
    return 'We could not find that record — it may have already been removed.';
  }
  if (code === 'PGRST301' || code === 'PGRST302') {
    return 'Your session has expired. Please sign in again.';
  }
  if (/relation ".*" does not exist|column ".*" does not exist|function .* does not exist/i.test(rawMessage)) {
    return 'A system update is in progress. Please refresh the page and try again.';
  }

  // ── 4. Supabase Storage Errors ─────────────────────────────────────────────
  if (/payload too large|maximum allowed size|exceeded the maximum allowed size|413/i.test(rawMessage)) {
    return 'This file is too large to upload. Please choose a smaller image and try again.';
  }
  if (/mime type .* is not supported|invalid mime type/i.test(rawMessage)) {
    return 'This file format is not supported. Please upload a JPG, PNG, or WebP image.';
  }
  if (/bucket not found|object not found/i.test(rawMessage)) {
    return 'The requested file could not be found. Please re-upload and try again.';
  }
  if (/the resource already exists/i.test(rawMessage)) {
    return 'This file already exists. Please try again.';
  }

  // ── 5. Catch generic/technical leaks that should never be shown verbatim ───
  if (
    !rawMessage ||
    lower === 'internal server error' ||
    lower === 'unexpected error' ||
    /an error occurred in the server components render/i.test(rawMessage) ||
    /syntax error at or near|pg_|pgrst\d+|postgres|supabase/i.test(rawMessage)
  ) {
    return fallback;
  }

  // Already a clean, human-readable message from our own app logic
  return rawMessage;
}
