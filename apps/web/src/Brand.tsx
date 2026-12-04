import { ChevronDown, Globe2 } from 'lucide-react';
import { languages, useLocale, type Language } from './locale';

export function BrandMark({ size = 40 }: { size?: number }) {
  return <img className="brand-mark" src="/brand/icon-192.png" width={size} height={size} alt="" />;
}

export function BrandLogo() {
  return (
    <>
      <BrandMark />
      <span>
        Imkon <b>AI</b>
      </span>
    </>
  );
}

export function LanguageSelect() {
  const { language, change, t } = useLocale();
  return (
    <label className="language-picker">
      <Globe2 aria-hidden="true" />
      <span aria-hidden="true">{language.toUpperCase()}</span>
      <ChevronDown aria-hidden="true" />
      <select
        aria-label={t('Interfeys tili')}
        value={language}
        onChange={(e) => change(e.target.value as Language)}
      >
        {Object.entries(languages).map(([code, name]) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
