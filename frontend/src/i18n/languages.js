// Languages of the app and which ones each country's organizations can choose.
// English is always offered. Dictionaries live in ./dict/<code>.json (English text -> translation).

export const LANGUAGES = {
  en: { code: 'en', name: 'English', nativeName: 'English' },
  hi: { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  ta: { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  ar: { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  si: { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  ms: { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  zh: { code: 'zh', name: 'Chinese', nativeName: '中文' },
};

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
