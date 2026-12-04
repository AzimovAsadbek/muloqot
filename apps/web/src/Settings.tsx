import { useLocale } from './locale';
import { useState } from 'react';
import { ModeSelect } from './CommunicationMode';
import { Dialog, ErrorText } from './Dialog';
import { api, explain } from './api';
import { initialChoices, type Choices, type Guest, type Preferences } from '@muloqot/contracts';

export function Settings({
  guest,
  save,
  close,
  erase,
}: {
  guest: Guest;
  save: (g: Guest) => void;
  close: () => void;
  erase: () => void;
}) {
  const { t, language } = useLocale();
  const rateFormat = new Intl.NumberFormat(language);
  const [name, setName] = useState(guest.name),
    [prefs, setPrefs] = useState({ ...guest.preferences }),
    [phrases, setPhrases] = useState(prefs.phrases.join('\n'));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false);
  const [base, setBase] = useState(guest.communication);
  const [choices, setChoices] = useState<Choices>(guest.communication ?? initialChoices);
  const [conflict, setConflict] = useState(false);
  function toggleMode<K extends 'receiveModes' | 'responseModes'>(k: K, item: Choices[K][number]) {
    setChoices((old) => {
      const list: string[] = old[k];
      const next = list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
      return next.length ? { ...old, [k]: next } : old;
    });
  }
  const change = <K extends keyof Preferences>(k: K, v: Preferences[K]) =>
    setPrefs((p) => ({ ...p, [k]: v }));
  return (
    <Dialog title="Shaxsiy sozlamalar" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const custom = phrases
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean);
            if (custom.length > 12 || custom.some((s) => s.length > 120)) {
              setError('12 tagacha ibora kiriting. Har biri 120 belgigacha bo‘lsin.');
              return;
            }
            const result = await api<{ guest: Guest }>('/me', 'PATCH', {
              name,
              preferences: {
                ...prefs,
                showCaptions: base ? choices.receiveModes.includes('captions') : prefs.showCaptions,
                phrases: custom,
                speechConsent: choices.asr || choices.tts,
                autoRead: choices.tts && choices.receiveModes.includes('tts') && prefs.autoRead,
              },
              ...(base
                ? {
                    communication: {
                      baseRevision: base.revision,
                      changes: {
                        asr: choices.asr,
                        tts: choices.tts,
                        responseModes: choices.responseModes,
                        receiveModes: choices.receiveModes,
                      },
                    },
                  }
                : {}),
            });
            save(result.guest);
            close();
          } catch (e) {
            setError(explain(e));
            if (e instanceof Error && e.message === 'stale_revision') setConflict(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {t('Ismingiz')}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={48} />
        </label>
        <ModeSelect value={prefs.mode} change={(value) => change('mode', value)} />
        {base && (
          <>
            <fieldset>
              <legend>{t('Javob berish usullari')}</legend>
              {(
                [
                  ['text', 'Matn'],
                  ['phrase', 'Tezkor iboralar'],
                  ['speech', 'Nutq'],
                  ['sign', 'Imo-ishora'],
                ] as const
              ).map(([v, label]) => (
                <label className="check" key={v}>
                  <input
                    type="checkbox"
                    checked={choices.responseModes.includes(v)}
                    onChange={() => toggleMode('responseModes', v)}
                  />
                  {t(label)}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>{t('Qabul qilish usullari')}</legend>
              {(
                [
                  ['text', 'Matn'],
                  ['captions', 'Subtitr'],
                  ['originalAudio', 'Suhbatdoshning asl ovozi'],
                  ['tts', 'Ovozli o‘qish'],
                  ['verifiedSign', 'Tekshirilgan ishora videosi'],
                ] as const
              ).map(([v, label]) => (
                <label className="check" key={v}>
                  <input
                    type="checkbox"
                    checked={choices.receiveModes.includes(v)}
                    onChange={() => toggleMode('receiveModes', v)}
                  />
                  {t(label)}
                </label>
              ))}
            </fieldset>
          </>
        )}
        <fieldset>
          <legend>{t('O‘qish va tinglash')}</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.largeText}
              onChange={(e) => change('largeText', e.target.checked)}
            />
            {t('Katta yozuv')}
          </label>
          {!base && (
            <label className="check">
              <input
                type="checkbox"
                checked={prefs.showCaptions}
                onChange={(e) => change('showCaptions', e.target.checked)}
              />
              {t('So‘nggi xabarni subtitrda ko‘rsatish')}
            </label>
          )}
          {base && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={choices.asr}
                  onChange={(e) => setChoices({ ...choices, asr: e.target.checked })}
                />
                {t('Ovozimni matnga olishga roziman')}
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={choices.tts}
                  onChange={(e) => setChoices({ ...choices, tts: e.target.checked })}
                />
                {t('Matnni ovoz chiqarish uchun yuborishga roziman')}
              </label>
            </>
          )}
          <p className="hint">
            {t(
              'Nutq xizmati shu platformada ishlaydi. Ovoz vaqtincha qayta ishlanadi. Yuborilgan subtitrlar xona tarixiga qo‘shiladi.',
            )}
          </p>
          <label className="check">
            <input
              type="checkbox"
              disabled={!choices.tts || !choices.receiveModes.includes('tts')}
              checked={choices.tts && choices.receiveModes.includes('tts') && prefs.autoRead}
              onChange={(e) => change('autoRead', e.target.checked)}
            />
            {t('Boshqalarning yangi xabarlarini ovozli o‘qish')}
          </label>
          <label>
            {t('O‘qish tezligi')}
            <select value={prefs.rate} onChange={(e) => change('rate', Number(e.target.value))}>
              {[0.7, 0.85, 1, 1.2, 1.4].map((n) => (
                <option key={n} value={n}>
                  {rateFormat.format(n)}×
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <label>
          {t('Shaxsiy iboralar')}
          <textarea
            value={phrases}
            onChange={(e) => setPhrases(e.target.value)}
            maxLength={1452}
            rows={3}
            placeholder={t('Har bir iborani yangi qatorga yozing')}
          />
        </label>
        <ErrorText text={error} />
        {conflict && (
          <button
            type="button"
            onClick={async () => {
              try {
                const { guest: latest } = await api<{ guest: Guest }>('/session');
                save(latest);
                setBase(latest.communication);
                setChoices(latest.communication);
                setPrefs(latest.preferences);
                setName(latest.name);
                setPhrases(latest.preferences.phrases.join('\n'));
                setConflict(false);
                setError('');
              } catch (e) {
                setError(explain(e));
              }
            }}
          >
            {t('Joriy sozlamalarni olish')}
          </button>
        )}
        <button className="primary" disabled={busy || conflict}>
          {t('Saqlash')}
        </button>
      </form>
      <div className="danger-zone">
        {confirm ? (
          <>
            <p>{t('Profilingiz, xabarlaringiz va siz yaratgan barcha xonalar o‘chiriladi.')}</p>
            <button
              className="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api('/me', 'DELETE');
                  erase();
                } catch (e) {
                  setError(explain(e));
                  setBusy(false);
                }
              }}
            >
              {t('Ha, profilimni o‘chirish')}
            </button>{' '}
            <button onClick={() => setConfirm(false)}>{t('Bekor qilish')}</button>
          </>
        ) : (
          <button className="plain danger-text" onClick={() => setConfirm(true)}>
            {t('Mehmon profilini o‘chirish')}
          </button>
        )}
      </div>
    </Dialog>
  );
}
