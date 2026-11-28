import { describe, it, expect } from 'vitest';
import { APP_CONFIG } from '@/lib/config';
import {
  formatCurrency,
  formatNumber,
  normalizePhone,
  formatPhone,
  isValidPhone,
  truncateText,
  getInitials,
  formatMonthYear,
  formatShortMonthYear,
  getWhatsAppLink,
  getTelLink,
  getOrderProgressMessage,
  parseMeasurementValue,
  formatMeasurementsSummary,
  formatBlankMeasurementsTemplate,
} from '@/lib/formatters';

describe('formatCurrency', () => {
  it('formats whole naira amounts with the currency symbol and comma grouping', () => {
    expect(formatCurrency(1500000)).toBe('₦1,500,000');
  });

  it('formats zero', () => {
    expect(formatCurrency(0)).toBe('₦0');
  });

  it('rounds to whole naira (no decimals)', () => {
    expect(formatCurrency(1500000.75)).toBe('₦1,500,001');
  });
});

describe('formatNumber', () => {
  it('adds comma separators with no currency symbol', () => {
    expect(formatNumber(1500000)).toBe('1,500,000');
  });
});

describe('normalizePhone', () => {
  it('converts a leading 0 to the 234 prefix', () => {
    expect(normalizePhone('08012345678')).toBe('2348012345678');
  });

  it('adds the 234 prefix when missing entirely', () => {
    expect(normalizePhone('8012345678')).toBe('2348012345678');
  });

  it('leaves an already-prefixed number untouched', () => {
    expect(normalizePhone('2348012345678')).toBe('2348012345678');
  });

  it('strips non-digit characters before normalizing', () => {
    expect(normalizePhone('+234 801 234 5678')).toBe('2348012345678');
  });
});

describe('formatPhone', () => {
  it('formats a normalized number into +234 xxx xxx xxxx groups', () => {
    expect(formatPhone('08012345678')).toBe('+234 801 234 5678');
  });

  it('falls back to a bare +prefix for a generic number', () => {
    expect(formatPhone('+447700900000')).toBe('+447700900000');
  });
});

describe('isValidPhone', () => {
  it('returns true for a properly formatted Nigerian number', () => {
    expect(isValidPhone('08012345678')).toBe(true);
  });

  it('returns true for an international number', () => {
    expect(isValidPhone('+447700900000')).toBe(true);
  });

  it('returns false for an empty string', () => {
    expect(isValidPhone('')).toBe(false);
  });

  it('rejects a number that is too short', () => {
    expect(isValidPhone('123')).toBe(false);
  });

  it('accepts a number with a different country prefix', () => {
    expect(isValidPhone('14155552671')).toBe(true);
  });
});

describe('truncateText', () => {
  it('returns the original string when under the limit', () => {
    expect(truncateText('short', 10)).toBe('short');
  });

  it('truncates and appends an ellipsis when over the limit', () => {
    expect(truncateText('this is a long sentence', 10)).toBe('this is a…');
  });
});

describe('getInitials', () => {
  it('takes the first letter of the first two words', () => {
    expect(getInitials('Adebayo Ogunlesi')).toBe('AO');
  });

  it('uppercases lowercase input', () => {
    expect(getInitials('jane doe')).toBe('JD');
  });

  it('handles a single-word name', () => {
    expect(getInitials('Cher')).toBe('C');
  });

  it('ignores extra whitespace between words', () => {
    expect(getInitials('  Ada   Lovelace  ')).toBe('AL');
  });
});

describe('formatMonthYear / formatShortMonthYear', () => {
  it('formats a full month and year', () => {
    expect(formatMonthYear('2024-03-15T14:30:00Z')).toBe('March 2024');
  });

  it('formats an abbreviated month and year', () => {
    expect(formatShortMonthYear('2024-03-15T14:30:00Z')).toBe('Mar 2024');
  });
});

describe('getWhatsAppLink', () => {
  it('builds a bare wa.me link with no message', () => {
    expect(getWhatsAppLink('08012345678')).toBe('https://wa.me/2348012345678');
  });

  it('URL-encodes a pre-filled message', () => {
    const link = getWhatsAppLink('08012345678', 'Hi there!');
    expect(link).toBe('https://wa.me/2348012345678?text=Hi%20there!');
  });
});

describe('getTelLink', () => {
  it('builds normalized tel: link from 080... format', () => {
    expect(getTelLink('08012345678')).toBe('tel:+2348012345678');
  });

  it('builds normalized tel: link from +234 format without double plus', () => {
    expect(getTelLink('+2348012345678')).toBe('tel:+2348012345678');
  });

  it('returns # when phone is empty', () => {
    expect(getTelLink('')).toBe('#');
  });
});

describe('getOrderProgressMessage', () => {
  it('substitutes name, shop, and link into the built-in default for a stage', () => {
    const message = getOrderProgressMessage({
      customerName: 'Chioma Eze',
      shopName: 'Baan Wears',
      status: 'Cutting',
      trackingUrl: 'https://mystitchbook.com/track/abc123',
    });
    expect(message).toContain('Chioma');
    expect(message).toContain('Baan Wears');
    expect(message).toContain('https://mystitchbook.com/track/abc123');
    expect(message).not.toContain('{name}');
    expect(message).not.toContain('{shop}');
    expect(message).not.toContain('{link}');
  });

  it('uses only the first name even when given a full name', () => {
    const message = getOrderProgressMessage({
      customerName: 'Chioma Eze',
      shopName: 'Baan Wears',
      status: 'Ready',
      trackingUrl: 'https://mystitchbook.com/track/abc123',
    });
    expect(message).toContain('Chioma');
    expect(message).not.toContain('Chioma Eze');
  });

  it('prefers a custom template over the built-in default when provided', () => {
    const message = getOrderProgressMessage({
      customerName: 'Chioma Eze',
      shopName: 'Baan Wears',
      status: 'Cutting',
      trackingUrl: 'https://mystitchbook.com/track/abc123',
      customTemplate: 'Hey {name}, custom update from {shop}: {link}',
    });
    expect(message).toBe('Hey Chioma, custom update from Baan Wears: https://mystitchbook.com/track/abc123');
  });
});

describe('parseMeasurementValue', () => {
  it('parses pure integers and decimals', () => {
    expect(parseMeasurementValue('42')).toBe(42);
    expect(parseMeasurementValue('15.5')).toBe(15.5);
    expect(parseMeasurementValue(38.25)).toBe(38.25);
  });

  it('strips inch quotes and surrounding whitespace', () => {
    expect(parseMeasurementValue(' 16.5" ')).toBe(16.5);
    expect(parseMeasurementValue('42”')).toBe(42);
  });

  it('parses fractions like 15 1/2 and 38 1/4', () => {
    expect(parseMeasurementValue('15 1/2')).toBe(15.5);
    expect(parseMeasurementValue('38 1/4')).toBe(38.25);
    expect(parseMeasurementValue('40 3/4"')).toBe(40.75);
    expect(parseMeasurementValue('1/2')).toBe(0.5);
  });

  it('returns null for empty, placeholder or invalid strings', () => {
    expect(parseMeasurementValue('')).toBeNull();
    expect(parseMeasurementValue('--')).toBeNull();
    expect(parseMeasurementValue('abc')).toBeNull();
    expect(parseMeasurementValue(undefined)).toBeNull();
    expect(parseMeasurementValue(null)).toBeNull();
  });
});

describe('formatMeasurementsSummary', () => {
  it('formats customer measurements with labels and notes', () => {
    const text = formatMeasurementsSummary({
      customerName: 'Amina Yusuf',
      gender: 'female',
      measurements: { bust: 38, waist: 30, hips: 42 },
      notes: 'Prefers slightly loose bust fitting',
      labels: { bust: 'Bust', waist: 'Waist', hips: 'Hips' },
    });

    expect(text).toContain('*Measurements: Amina Yusuf*');
    expect(text).toContain('Gender: Female');
    expect(text).toContain('• Bust: 38"');
    expect(text).toContain('• Waist: 30"');
    expect(text).toContain('• Hips: 42"');
    expect(text).toContain('*Notes:* Prefers slightly loose bust fitting');
    expect(text).toContain(`— via ${APP_CONFIG.name}`);
  });

  it('handles empty measurements gracefully', () => {
    const text = formatMeasurementsSummary({
      customerName: 'Chidi Okafor',
      gender: 'male',
      measurements: {},
    });

    expect(text).toContain('*Measurements: Chidi Okafor*');
    expect(text).toContain('Gender: Male');
    expect(text).toContain('_No measurements recorded yet_');
  });

  it('formats augmented measurements into clean sections (top, arms, trousers, headwear)', () => {
    const text = formatMeasurementsSummary({
      customerName: 'Chief Emeka',
      gender: 'male',
      measurements: {
        chest: 44,
        shortSleeve: 10.5,
        sleeveLength: 26,
        trouserLength: 42,
        kneeLength: 24,
        kneeCircumference: 18,
        headCircumference: 22.5,
      },
      labels: {
        chest: 'Chest',
        shortSleeve: 'Short Sleeve Length',
        sleeveLength: 'Long Sleeve Length',
        trouserLength: 'Trouser Length',
        kneeLength: 'Waist to Knee',
        kneeCircumference: 'Round Knee',
        headCircumference: 'Cap / Hat Size',
      },
    });

    expect(text).toContain('*[Top & Body]*');
    expect(text).toContain('• Chest: 44"');
    expect(text).toContain('• Cap / Hat Size: 22.5"');
    expect(text).toContain('*[Arms & Sleeves]*');
    expect(text).toContain('• Short Sleeve Length: 10.5"');
    expect(text).toContain('• Long Sleeve Length: 26"');
    expect(text).toContain('*[Trousers & Skirt]*');
    expect(text).toContain('• Trouser Length: 42"');
    expect(text).toContain('• Waist to Knee: 24"');
    expect(text).toContain('• Round Knee: 18"');
  });
});

describe('formatBlankMeasurementsTemplate', () => {
  it('formats a clean numbered intake form for male customers', () => {
    const template = formatBlankMeasurementsTemplate({
      customerName: 'Babatunde',
      gender: 'male',
      shopName: 'Savile Row Lagos',
    });

    expect(template).toContain('Hello Babatunde! Please reply with your measurements below:');
    expect(template).toContain('*TOP & SHIRT:*');
    expect(template).toContain('1. Neck: ___');
    expect(template).toContain('3. Chest (around fullest part): ___');
    expect(template).toContain('6. Short Sleeve Length: ___');
    expect(template).toContain('*TROUSER:*');
    expect(template).toContain('10. Waist (where you wear your belt/band): ___');
    expect(template).toContain('12. Lap / Thigh Circumference: ___');
    expect(template).toContain('14. Waist to Knee: ___');
    expect(template).toContain('17. Cap / Hat Size (around forehead): ___');
    expect(template).toContain(`— Sent from Savile Row Lagos via ${APP_CONFIG.name}`);
  });

  it('formats a clean numbered intake form for female customers', () => {
    const template = formatBlankMeasurementsTemplate({
      customerName: 'Folake',
      gender: 'female',
    });

    expect(template).toContain('Hello Folake! Please reply with your measurements below:');
    expect(template).toContain('3. Bust (around fullest part): ___');
    expect(template).toContain('4. Under-Bust: ___');
    expect(template).toContain('*TROUSER / SKIRT:*');
    expect(template).toContain('15. Trouser / Skirt Length: ___');
    expect(template).toContain(`— via ${APP_CONFIG.name}`);
  });
});


