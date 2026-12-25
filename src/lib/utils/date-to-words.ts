const ORDINAL_DAYS: Record<number, string> = {
  1: "First",
  2: "Second",
  3: "Third",
  4: "Fourth",
  5: "Fifth",
  6: "Sixth",
  7: "Seventh",
  8: "Eighth",
  9: "Ninth",
  10: "Tenth",
  11: "Eleventh",
  12: "Twelfth",
  13: "Thirteenth",
  14: "Fourteenth",
  15: "Fifteenth",
  16: "Sixteenth",
  17: "Seventeenth",
  18: "Eighteenth",
  19: "Nineteenth",
  20: "Twentieth",
  21: "Twenty-First",
  22: "Twenty-Second",
  23: "Twenty-Third",
  24: "Twenty-Fourth",
  25: "Twenty-Fifth",
  26: "Twenty-Sixth",
  27: "Twenty-Seventh",
  28: "Twenty-Eighth",
  29: "Twenty-Ninth",
  30: "Thirtieth",
  31: "Thirty-First",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function underHundredToWords(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function yearToWords(year: number): string {
  if (year < 1000 || year > 9999) return String(year);
  if (year >= 2000 && year < 2100) {
    const rem = year - 2000;
    return rem === 0 ? "Two Thousand" : `Two Thousand ${underHundredToWords(rem)}`;
  }
  if (year >= 1900 && year < 2000) {
    const rem = year - 1900;
    return rem === 0
      ? "Nineteen Hundred"
      : `Nineteen Hundred ${underHundredToWords(rem)}`;
  }
  const thousands = Math.floor(year / 1000);
  const rest = year % 1000;
  const hundreds = Math.floor(rest / 100);
  const rem = rest % 100;
  const parts = [`${ONES[thousands]} Thousand`];
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rem > 0) parts.push(underHundredToWords(rem));
  return parts.join(" ");
}

/**
 * Converts a YYYY-MM-DD date string into formal Indian school certificate wording.
 * Example: "2012-08-15" -> "Fifteenth August Two Thousand Twelve".
 */
export function dateToIndianWords(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const trimmed = String(isoDate).trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return "";

  const year = Number.parseInt(match[1], 10);
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);

  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return "";
  // Validate real calendar date (e.g. reject Feb 30) in UTC
  const check = new Date(Date.UTC(year, monthIdx, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== monthIdx ||
    check.getUTCDate() !== day
  ) {
    return "";
  }

  const dayWord = ORDINAL_DAYS[day] ?? String(day);
  const monthWord = MONTHS[monthIdx];
  return `${dayWord} ${monthWord} ${yearToWords(year)}`;
}
