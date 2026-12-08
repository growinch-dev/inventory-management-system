import { createContext, useContext, useState, useEffect } from 'react';
import en from '../locales/en';
import hi from '../locales/hi';
import { taxName, taxIdLabel, regLabel, itemCodeLabel } from '../utils/country';

const translations = { en, hi };

const LanguageContext = createContext();

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

export const LanguageProvider = ({ children }) => {
  const [language, setLanguage] = useState(() => {
    // Get from localStorage or default to 'en'
    return localStorage.getItem('app_language') || 'en';
  });

  useEffect(() => {
    localStorage.setItem('app_language', language);
    // Update document lang attribute
    document.documentElement.lang = language;
  }, [language]);

  const t = (key, params = {}) => {
    // Support nested keys like 'nav.dashboard'
    const keys = key.split('.');
    let value = translations[language];

    for (const k of keys) {
      value = value?.[k];
    }

    // Fallback to English if translation not found
    if (value === undefined) {
      value = translations['en'];
      for (const k of keys) {
        value = value?.[k];
      }
    }

    // If still not found, return the key
    if (value === undefined) {
      return key;
    }

    // Replace parameters like {name} with actual values
    if (typeof value === 'string' && value.includes('{')) {
      // {taxName} {taxIdLabel} {regLabel} {itemCodeLabel} come from the organization's country
      const countryParams = { taxName: taxName(), taxIdLabel: taxIdLabel(), regLabel: regLabel(), itemCodeLabel: itemCodeLabel() };
      return value.replace(/\{(\w+)\}/g, (_, paramKey) => params[paramKey] ?? countryParams[paramKey] ?? `{${paramKey}}`);
    }

    return value;
  };

  const switchLanguage = (lang) => {
    if (translations[lang]) {
      setLanguage(lang);
    }
  };

  const value = {
    language,
    setLanguage: switchLanguage,
    t,
    availableLanguages: [
      { code: 'en', name: 'English', nativeName: 'English' },
      { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
    ],
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export default LanguageContext;
