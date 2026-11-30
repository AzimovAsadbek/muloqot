import { useState } from 'react';
import { ModeSelect } from './CommunicationMode';
import { Dialog, ErrorText } from './Dialog';
import { api, explain } from './api';
import type { Guest, Preferences } from '@muloqot/contracts';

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
  const [name, setName] = useState(guest.name),
    [prefs, setPrefs] = useState({ ...guest.preferences }),
    [phrases, setPhrases] = useState(prefs.phrases.join('\n'));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false);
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
              preferences: { ...prefs, phrases: custom },
            });
            save(result.guest);
            close();
          } catch (e) {
            setError(explain(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Ismingiz
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={48} />
        </label>
        <ModeSelect value={prefs.mode} change={(value) => change('mode', value)} />
        <fieldset>
          <legend>O‘qish va tinglash</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.largeText}
              onChange={(e) => change('largeText', e.target.checked)}
            />
            Katta yozuv
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.showCaptions}
              onChange={(e) => change('showCaptions', e.target.checked)}
            />
            So‘nggi xabarni subtitrda ko‘rsatish
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.speechConsent}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  speechConsent: e.target.checked,
                  autoRead: e.target.checked && p.autoRead,
                }))
              }
            />
            Ovoz va matnni nutq xizmatida qayta ishlashga roziman
          </label>
          <p className="hint">
            Nutq xizmati shu platformada ishlaydi. Ovoz vaqtincha qayta ishlanadi. Yuborilgan
            subtitrlar xona tarixiga qo‘shiladi.
          </p>
          <label className="check">
            <input
              type="checkbox"
              disabled={!prefs.speechConsent}
              checked={prefs.autoRead}
              onChange={(e) => change('autoRead', e.target.checked)}
            />
            Boshqalarning yangi xabarlarini ovozli o‘qish
          </label>
          <label>
            O‘qish tezligi
            <select value={prefs.rate} onChange={(e) => change('rate', Number(e.target.value))}>
              {[0.7, 0.85, 1, 1.2, 1.4].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <label>
          Shaxsiy iboralar
          <textarea
            value={phrases}
            onChange={(e) => setPhrases(e.target.value)}
            maxLength={1452}
            rows={3}
            placeholder="Har bir iborani yangi qatorga yozing"
          />
        </label>
        <ErrorText text={error} />
        <button className="primary" disabled={busy}>
          Saqlash
        </button>
      </form>
      <div className="danger-zone">
        {confirm ? (
          <>
            <p>Profilingiz, xabarlaringiz va siz yaratgan barcha xonalar o‘chiriladi.</p>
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
              Ha, profilimni o‘chirish
            </button>{' '}
            <button onClick={() => setConfirm(false)}>Bekor qilish</button>
          </>
        ) : (
          <button className="plain danger-text" onClick={() => setConfirm(true)}>
            Mehmon profilini o‘chirish
          </button>
        )}
      </div>
    </Dialog>
  );
}
