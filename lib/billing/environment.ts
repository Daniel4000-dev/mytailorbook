import 'server-only';

export const PRODUCTION_SUPABASE_PROJECT_REF = 'dbbzgdklhxshgqhwrxoq';
export const STAGING_SUPABASE_PROJECT_REF = 'atmtzcimmdzfzkixiiyl';

function getProjectRef(url?: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    // https://<project-ref>.supabase.co
    const match = parsed.hostname.match(/^([a-z0-9]+)\.supabase\.co$/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

function resolveDatabaseEnv(supabaseUrl?: string): string | undefined {
  if (process.env.DATABASE_ENV) {
    return process.env.DATABASE_ENV.trim();
  }
  const url = supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const actualRef = getProjectRef(url);
  if (actualRef === PRODUCTION_SUPABASE_PROJECT_REF) return 'production';
  if (actualRef === STAGING_SUPABASE_PROJECT_REF) return 'staging';
  if (actualRef) return 'development';
  return undefined;
}

export function getBillingEnv(): 'live' | 'test' {
  const env = process.env.BILLING_ENV?.trim();
  if (env === 'live' || env === 'test') {
    return env;
  }
  const paystackKey = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  if (paystackKey.startsWith('sk_live_')) return 'live';
  if (paystackKey.startsWith('sk_test_')) return 'test';
  const dbEnv = resolveDatabaseEnv();
  if (dbEnv === 'production') return 'live';
  if (dbEnv === 'staging' || dbEnv === 'development') return 'test';
  throw new Error('BILLING_ENV must be strictly "live" or "test"');
}

function parseJwtPayload(token: string): { role?: string; ref?: string } {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return {};
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = Buffer.from(base64, 'base64').toString('utf8');
    return JSON.parse(jsonStr);
  } catch {
    return {};
  }
}

export function validateBillingEnvironment() {
  const billingEnv = getBillingEnv();
  const paystackKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!paystackKey) throw new Error('PAYSTACK_SECRET_KEY is missing');
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL is missing');
  if (!serviceRoleKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY is missing');

  const actualRef = getProjectRef(supabaseUrl);
  if (!actualRef) throw new Error('Malformed NEXT_PUBLIC_SUPABASE_URL');

  const dbEnv = resolveDatabaseEnv(supabaseUrl);

  // Guard against accidentally passing a publishable key to the admin client
  if (serviceRoleKey.startsWith('sb_publishable_') || serviceRoleKey.startsWith('pk_')) {
    throw new Error('CRITICAL: Admin client requires a secret key, but a publishable/public key was provided.');
  }

  const payload = parseJwtPayload(serviceRoleKey);
  if (payload.role && payload.role !== 'service_role') {
    throw new Error(`CRITICAL: Admin client requires a key with role "service_role", but provided key has role "${payload.role}".`);
  }
  if (payload.ref && actualRef && payload.ref !== actualRef) {
    throw new Error(`CRITICAL: Admin client key belongs to project "${payload.ref}", but database URL points to "${actualRef}".`);
  }

  // 1. BILLING_ENV=live requires sk_live_
  if (billingEnv === 'live' && !paystackKey.startsWith('sk_live_')) {
    throw new Error('CRITICAL: BILLING_ENV is live but PAYSTACK_SECRET_KEY does not start with sk_live_');
  }

  // 2. BILLING_ENV=test requires sk_test_
  if (billingEnv === 'test' && !paystackKey.startsWith('sk_test_')) {
    throw new Error('CRITICAL: BILLING_ENV is test but PAYSTACK_SECRET_KEY does not start with sk_test_');
  }

  // 3. DATABASE_ENV validation
  if (dbEnv === 'production') {
    if (actualRef !== PRODUCTION_SUPABASE_PROJECT_REF) {
      throw new Error('CRITICAL: DATABASE_ENV is production but Supabase URL does not match production project ref');
    }
    if (billingEnv !== 'live') {
      throw new Error('CRITICAL: DATABASE_ENV is production but BILLING_ENV is not live');
    }
  } else if (dbEnv === 'staging') {
    if (actualRef !== STAGING_SUPABASE_PROJECT_REF) {
      throw new Error('CRITICAL: DATABASE_ENV is staging but Supabase URL does not match staging project ref');
    }
    if ((actualRef as string) === PRODUCTION_SUPABASE_PROJECT_REF) {
      throw new Error('CRITICAL: Staging environment MUST NOT connect to production Supabase');
    }
    if (billingEnv === 'live') {
      throw new Error('CRITICAL: DATABASE_ENV is staging but BILLING_ENV is live');
    }
  } else if (dbEnv === 'development') {
    if ((actualRef as string) === PRODUCTION_SUPABASE_PROJECT_REF) {
      throw new Error('CRITICAL: Development environment MUST NOT connect to production Supabase');
    }
    if (billingEnv === 'live') {
      throw new Error('CRITICAL: DATABASE_ENV is development but BILLING_ENV is live');
    }
  } else {
    throw new Error('DATABASE_ENV must be production, staging, or development');
  }
}

export function validateCronEnvironment() {
  validateBillingEnvironment();
  
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
    throw new Error('CRITICAL: subscription-grace cron cannot run in non-production Vercel deployments');
  }

  if (resolveDatabaseEnv() !== 'production') {
    throw new Error('CRITICAL: subscription-grace cron must only run against the production database');
  }

  if (getBillingEnv() !== 'live') {
    throw new Error('CRITICAL: subscription-grace cron must only run in live billing environment');
  }
}

export function validateWebhookEnvironment(mode: 'live' | 'test') {
  const dbEnv = resolveDatabaseEnv();
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim() || '';

  if (mode === 'live') {
    if (dbEnv !== 'production') {
      throw new Error('CRITICAL: Live webhook cannot operate against a non-production database');
    }
    if (paystackSecret && !paystackSecret.startsWith('sk_live_')) {
      throw new Error('CRITICAL: Live webhook requires a sk_live_ PAYSTACK_SECRET_KEY');
    }
  } else {
    if (dbEnv === 'production') {
      throw new Error('CRITICAL: Test webhook cannot operate against the production database');
    }
    if (paystackSecret && !paystackSecret.startsWith('sk_test_')) {
      throw new Error('CRITICAL: Test webhook requires a sk_test_ PAYSTACK_SECRET_KEY');
    }
  }
}

export function getPlanCode(
  interval: 'monthly' | 'yearly',
  businessMode: 'bespoke' | 'rtw' | 'hybrid' = 'bespoke',
  tierLevel: 'pro' | 'business' = 'pro'
): string {
  let rawCode: string | undefined;
  if (businessMode === 'rtw') {
    rawCode =
      interval === 'yearly'
        ? process.env.PAYSTACK_RTW_YEARLY_PLAN_CODE
        : process.env.PAYSTACK_RTW_MONTHLY_PLAN_CODE;
  } else if (businessMode === 'hybrid') {
    rawCode =
      interval === 'yearly'
        ? process.env.PAYSTACK_HYBRID_YEARLY_PLAN_CODE
        : process.env.PAYSTACK_HYBRID_MONTHLY_PLAN_CODE;
  } else if (tierLevel === 'business') {
    rawCode =
      interval === 'yearly'
        ? process.env.PAYSTACK_BUSINESS_YEARLY_PLAN_CODE ||
          process.env.NEXT_PUBLIC_PAYSTACK_BUSINESS_YEARLY_PLAN_CODE
        : process.env.PAYSTACK_BUSINESS_MONTHLY_PLAN_CODE ||
          process.env.NEXT_PUBLIC_PAYSTACK_BUSINESS_MONTHLY_PLAN_CODE;
  } else {
    rawCode =
      interval === 'yearly'
        ? process.env.PAYSTACK_YEARLY_PLAN_CODE || process.env.NEXT_PUBLIC_PAYSTACK_YEARLY_PLAN_CODE
        : process.env.PAYSTACK_MONTHLY_PLAN_CODE || process.env.NEXT_PUBLIC_PAYSTACK_PLAN_CODE;
  }
  const code = rawCode?.trim();

  if (!code) {
    throw new Error(`Missing plan code configuration for ${businessMode}/${tierLevel}/${interval}`);
  }
  return code;
}
