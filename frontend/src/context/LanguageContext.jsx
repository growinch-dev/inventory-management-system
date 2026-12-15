import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import en from '../locales/en';
import hi from '../locales/hi';
import { taxName, taxIdLabel, regLabel, itemCodeLabel } from '../utils/country';
import useAuthStore from '../store/authStore';
import { languagesFor, LANGUAGES, isRTL } from '../i18n/languages';
import { setDictionary, lookup } from '../i18n/domTranslator';

// Keyed texts (t('nav.dashboard')); every other screen text is translated by the dictionaries.
const translations = { en, hi };
// Dictionaries: English text -> translation, one file per language, loaded only when chosen.
const DICTS = import.meta.glob('../i18n/dict/*.json');

const LanguageContext = createContext();

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

const readKey = (obj, key) => key.split('.').reduce((v, k) => v?.[k], obj);

export const LanguageProvider = ({ children }) => {
  const [saved, setSaved] = useState(() => {
    try { return localStorage.getItem('app_language') || 'en'; } catch { return 'en'; }
  });
  const [dict, setDict] = useState(null);

  // Languages offered depend on the organization's country (English always)
  const countryCode = useAuthStore((s) => s.tenant?.countryCode);
  const role = useAuthStore((s) => s.user?.role);
  const available = useMemo(
    () => languagesFor(role === 'super_admin' && !countryCode ? null : countryCode || 'IN'),
    [countryCode, role]
  );
  const language = available.some((l) => l.code === saved) ? saved : 'en';

  useEffect(() => {
    try { localStorage.setItem('app_language', saved); } catch { /* private mode */ }
  }, [saved]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRTL(language) ? 'rtl' : 'ltr';
    let cancelled = false;
    const load = DICTS[`../i18n/dict/${language}.json`];
    if (language === 'en' || !load) {
      setDict(null);
      setDictionary(null);
      return undefined;
    }
    load().then((m) => {
      if (cancelled) return;
      const d = m.default || m;
      setDict(d);
      setDictionary(d);
    }).catch(() => { setDict(null); setDictionary(null); });
    return () => { cancelled = true; };
  }, [language]);

  const t = (key, params = {}) => {
    let value = readKey(translations[language], key);
    if (value === undefined) {
      const english = readKey(translations.en, key);
      // not in the keyed files: translate the English text with the dictionary
      value = english !== undefined && dict ? lookup(english) || english : english;
    }
    if (value === undefined) return key;

    if (typeof value === 'string' && value.includes('{')) {
      // {taxName} {taxIdLabel} {regLabel} {itemCodeLabel} come from the organization's country
      const countryParams = { taxName: taxName(), taxIdLabel: taxIdLabel(), regLabel: regLabel(), itemCodeLabel: itemCodeLabel() };
      return value.replace(/\{(\w+)\}/g, (_, paramKey) => params[paramKey] ?? countryParams[paramKey] ?? `{${paramKey}}`);
    }
    return value;
  };

  const switchLanguage = (lang) => {
    if (LANGUAGES[lang]) setSaved(lang);
  };

  const value = {
    language,
    setLanguage: switchLanguage,
    t,
    availableLanguages: available,
    isRTL: isRTL(language),
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export default LanguageContext;
