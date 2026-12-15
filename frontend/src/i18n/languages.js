// Languages of the app and which ones each country's organizations can choose.
// English is always offered. Dictionaries live in ./dict/<code>.json (English text -> translation).

export const LANGUAGES = {
  en: { code: 'en', name: 'English', nativeName: 'English', rtl: false },
  hi: { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', rtl: false },
  ta: { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', rtl: false },
  ar: { code: 'ar', name: 'Arabic', nativeName: 'العربية', rtl: true },
  si: { code: 'si', name: 'Sinhala', nativeName: 'සිංහල', rtl: false },
  ms: { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', rtl: false },
  zh: { code: 'zh', name: 'Chinese', nativeName: '中文', rtl: false },
};

/** Check if a language is RTL */
export const isRTL = (code) => LANGUAGES[code]?.rtl ?? false;

// Country (ISO code) -> languages offered after English
const BY_COUNTRY = {
  IN: ['hi', 'ta'],
  LK: ['si', 'ta'],
  MY: ['ms', 'zh', 'ta'],
  SG: ['zh', 'ms', 'ta'],
  BN: ['ms'],
  ID: ['ms'],
  CN: ['zh'], TW: ['zh'], HK: ['zh'], MO: ['zh'],
  NP: ['hi'], FJ: ['hi'], MU: ['hi'],
  // Arabic-speaking countries
  AE: ['ar'], SA: ['ar'], QA: ['ar'], KW: ['ar'], BH: ['ar'], OM: ['ar'], EG: ['ar'], JO: ['ar'],
  LB: ['ar'], IQ: ['ar'], SY: ['ar'], YE: ['ar'], LY: ['ar'], TN: ['ar'], DZ: ['ar'], MA: ['ar'],
  SD: ['ar'], MR: ['ar'], PS: ['ar'],
};

/** Languages an organization in this country can use (English first). No country = all. */
export const languagesFor = (countryCode) => {
  const extra = countryCode ? BY_COUNTRY[String(countryCode).toUpperCase()] || [] : Object.keys(LANGUAGES).filter((c) => c !== 'en');
  return ['en', ...extra].map((c) => LANGUAGES[c]);
};
