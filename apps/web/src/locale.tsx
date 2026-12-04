import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import catalogue from './messages.json';

export const languages = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' } as const;
export type Language = keyof typeof languages;
type Variables = Record<string, string | number>;
type Translate = (source: string, variables?: Variables) => string;
const translations: Record<string, { en: string; ru: string }> = catalogue;
const preferenceKey = 'imkon-ui-language';

function languageSetting(): Language {
  try {
    const saved = localStorage.getItem(preferenceKey);
    return saved === 'en' || saved === 'ru' ? saved : 'uz';
  } catch {
    return 'uz';
  }
}

function translate(language: Language, source: string, variables?: Variables) {
  const message = (language !== 'uz' && translations[source]?.[language]) || source;
  if (!variables) return message;
  return message.replace(/\{(\w+)\}/g, (match, name: string) => String(variables[name] ?? match));
}

const Locale = createContext<{
  language: Language;
  change: (language: Language) => void;
  t: Translate;
} | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(languageSetting);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = translate(language, 'Imkon AI · Suhbat maydoni');
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        translate(
          language,
          'Imkon AI — matn, ovoz va video orqali suhbatlashish uchun shaxsiy xona.',
        ),
      );
  }, [language]);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === preferenceKey || event.key === null) setLanguage(languageSetting());
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function change(next: Language) {
    setLanguage(next);
    try {
      localStorage.setItem(preferenceKey, next);
    } catch {
      /* The current tab still updates. */
    }
  }
  return (
    <Locale.Provider
      value={{ language, change, t: (source, values) => translate(language, source, values) }}
    >
      {children}
    </Locale.Provider>
  );
}

export function useLocale() {
  const value = useContext(Locale);
  if (!value) throw new Error('Missing locale provider');
  return value;
}
