/**
 * Central plug-and-play seasonal accent registry for the MyStitchBook brand logo.
 *
 * Flip `ACTIVE_SEASONAL_OVERRIDE` to:
 *  - `'auto'`      -> automatically enables accents during scheduled calendar windows
 *  - `'christmas'` -> force Christmas cap on regardless of date
 *  - `'none'`      -> disable all seasonal logo accents immediately
 */
export type SeasonalAccentId =
  | 'none'
  | 'christmas'
  | 'new_year'
  | 'valentine'
  | 'independence_ng'
  | 'eid';

export const ACTIVE_SEASONAL_OVERRIDE: SeasonalAccentId | 'auto' = 'auto';

/**
 * Resolves which seasonal accent (if any) should adorn the header brand logo.
 * Pure & deterministic so it is safe in SSR, client components, and unit tests.
 */
export function getActiveSeasonalAccent(
  now: Date = new Date(),
  override: SeasonalAccentId | 'auto' = ACTIVE_SEASONAL_OVERRIDE
): SeasonalAccentId {
  if (override !== 'auto') {
    return override;
  }

  const month = now.getMonth() + 1; // 1-12
  const day = now.getDate(); // 1-31

  // Christmas / Detty December festive window: Dec 1 - Dec 27
  if (month === 12 && day >= 1 && day <= 27) {
    return 'christmas';
  }

  return 'none';
}
