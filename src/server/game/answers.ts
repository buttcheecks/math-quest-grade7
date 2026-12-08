const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06f0-\u06f9]/g;
const MINUS_SIGNS = /[\u2212\u2010-\u2015\u00af]/g;
const WHITESPACE = /[\s\u00a0\u2000-\u200f\u202a-\u202e\u2066-\u2069]/g;

function toAsciiDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/**
 * Turns a learner's answer into a comparable form. Accepts Arabic-Indic digits,
 * Arabic decimal/thousands separators, unicode minus signs, extra spaces and
 * mixed numbers such as "1 1/2".
 */
export function normalizeAnswer(raw: string): string {
  let value = toAsciiDigits(String(raw ?? ''))
    .replace(MINUS_SIGNS, '-')
    .replace(/[٫]/g, '.')
    .replace(/[٬,]/g, '')
    .replace(/[٪%]/g, '')
    .trim();

  // Mixed number: "2 3/4" -> "11/4".
  const mixed = /^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (mixed) {
    const whole = Number(mixed[1]);
    const numerator = Number(mixed[2]);
    const denominator = Number(mixed[3]);
    if (denominator !== 0) {
      const sign = whole < 0 ? -1 : 1;
      const total = Math.abs(whole) * denominator + numerator;
      value = `${sign * total}/${denominator}`;
    }
  }

  value = value.replace(WHITESPACE, '').replace(/^\+/, '');
  if (value === '-0') value = '0';
  // "3/4" and "3 / 4" are equal after whitespace removal; "0.75" and ".75" too.
  if (/^[+-]?\.\d+$/.test(value)) value = value.replace(/^([+-]?)\./, '$10.');
  return value;
}

/** Parses integers, decimals, simple fractions and mixed numbers. */
export function parseNumeric(raw: string): number | null {
  const value = normalizeAnswer(raw);
  if (!value) return null;

  const fraction = /^([+-]?\d+)\/(\d+)$/.exec(value);
  if (fraction) {
    const numerator = Number(fraction[1]);
    const denominator = Number(fraction[2]);
    if (denominator === 0) return null;
    return numerator / denominator;
  }

  if (/^[+-]?\d+(?:\.\d+)?$/.test(value)) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

export function answersMatch(expected: string, given: string): boolean {
  const normalizedExpected = normalizeAnswer(expected);
  const normalizedGiven = normalizeAnswer(given);
  if (!normalizedGiven) return false;
  if (normalizedExpected === normalizedGiven) return true;

  const expectedNumber = parseNumeric(normalizedExpected);
  const givenNumber = parseNumeric(normalizedGiven);
  if (expectedNumber !== null && givenNumber !== null) {
    const scale = Math.max(1, Math.abs(expectedNumber), Math.abs(givenNumber));
    return Math.abs(expectedNumber - givenNumber) <= 1e-9 * scale;
  }

  return false;
}

/** Formats a fraction for display, reducing it when possible. */
export function formatFraction(numerator: number, denominator: number): string {
  if (denominator === 0) return '—';
  const sign = denominator < 0 ? -1 : 1;
  let n = Math.abs(numerator);
  let d = Math.abs(denominator);
  const divisor = gcd(n, d);
  n /= divisor;
  d /= divisor;
  const signed = sign * numerator < 0 ? -n : n;
  return d === 1 ? String(signed) : `${signed}/${d}`;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

export function lcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs((a * b) / gcd(a, b));
}
