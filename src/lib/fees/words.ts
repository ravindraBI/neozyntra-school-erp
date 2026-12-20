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

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h && rest) return `${ONES[h]} Hundred ${twoDigits(rest)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigits(rest);
}

/**
 * Converts a rupee amount into words using the Indian numbering system
 * (Crore / Lakh / Thousand / Hundred).
 */
export function amountToIndianWords(rawAmount: number): string {
  const safe = Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0;
  const totalPaise = Math.round(safe * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  if (rupees === 0 && paise === 0) {
    return "Rupees Zero Only";
  }

  const parts: string[] = [];
  let remaining = rupees;

  const crore = Math.floor(remaining / 10_000_000);
  remaining %= 10_000_000;
  if (crore > 0) parts.push(`${amountToIndianNumberWords(crore)} Crore`);

  const lakh = Math.floor(remaining / 100_000);
  remaining %= 100_000;
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);

  const thousand = Math.floor(remaining / 1_000);
  remaining %= 1_000;
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);

  if (remaining > 0) parts.push(threeDigits(remaining));

  const rupeeText = parts.length > 0 ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  const paiseText = paise > 0 ? ` and ${twoDigits(paise)} Paise` : "";
  return `${rupeeText}${paiseText} Only`;
}

function amountToIndianNumberWords(n: number): string {
  if (n < 100) return twoDigits(n);
  if (n < 1_000) return threeDigits(n);
  const thousand = Math.floor(n / 1_000);
  const rest = n % 1_000;
  return rest
    ? `${twoDigits(thousand)} Thousand ${threeDigits(rest)}`
    : `${twoDigits(thousand)} Thousand`;
}
