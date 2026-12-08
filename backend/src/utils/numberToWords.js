/**
 * Amount in words for invoices, in the organization's currency.
 *   India:      "One Lakh Twenty Thousand Rupees and Fifty Paise Only"  (lakh / crore)
 *   elsewhere:  "One Hundred Twenty Thousand Dirhams and Fifty Fils Only" (thousand / million / billion)
 * numberToWords(amount, countryCode = 'IN')
 */
const { countryOf } = require('../config/countries');

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];

const below1000 = (num) => {
  if (num === 0) return '';
  let result = '';
  if (num >= 100) {
    result += `${ones[Math.floor(num / 100)]} Hundred `;
    num %= 100;
  }
  if (num >= 20) {
    result += `${tens[Math.floor(num / 10)]} `;
    num %= 10;
  }
  if (num >= 10 && num < 20) {
    result += `${teens[num - 10]} `;
    num = 0;
  }
  if (num > 0) result += `${ones[num]} `;
  return result.trim();
};

// Indian system: crore, lakh, thousand
const indianWords = (n) => {
  let result = '';
  if (n >= 10000000) { result += `${indianWords(Math.floor(n / 10000000))} Crore `; n %= 10000000; }
  if (n >= 100000) { result += `${below1000(Math.floor(n / 100000))} Lakh `; n %= 100000; }
  if (n >= 1000) { result += `${below1000(Math.floor(n / 1000))} Thousand `; n %= 1000; }
  if (n > 0) result += below1000(n);
  return result.trim();
};

// International system: billion, million, thousand
const internationalWords = (n) => {
  let result = '';
  for (const [size, name] of [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']]) {
    if (n >= size) { result += `${internationalWords(Math.floor(n / size))} ${name} `; n %= size; }
  }
  if (n > 0) result += below1000(n);
  return result.trim();
};

const numberToWords = (amount, countryCode = 'IN') => {
  const c = countryOf(countryCode);
  const [major, minor] = c.words || ['', ''];
  const words = c.code === 'IN' ? indianWords : internationalWords;
  const scale = 10 ** (c.decimals ?? 2);
  const total = Math.round(Math.abs(Number(amount) || 0) * scale);
  const whole = Math.floor(total / scale);
  const fraction = total % scale;
  if (whole === 0 && fraction === 0) return `Zero ${major} Only`;
  let result = whole > 0 ? `${words(whole)} ${major}` : '';
  if (fraction > 0) result += `${result ? ' and ' : ''}${words(fraction)} ${minor}`;
  return `${result} Only`;
};

module.exports = numberToWords;
