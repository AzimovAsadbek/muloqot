import { useEffect, useState } from 'react';
import type { Message } from '@muloqot/contracts';
import { request } from './api';

export function SignOutput({
  room,
  message,
  available,
}: {
  room: string;
  message?: Message;
  available: boolean;
}) {
  const [asked, setAsked] = useState(false);
  const [result, setResult] = useState<{ path?: string; status: string }>({ status: '' });
  const base = message ? '/rooms/' + room + '/messages/' + message.id + '/sign' : '';
  useEffect(() => {
    if (!asked || !available || !base) return;
    const controller = new AbortController();
    void request(base, 'GET', undefined, controller.signal)
      .then((r) => r.json())
      .then((r) => {
        if (controller.signal.aborted) return;
        setResult(
          r.status === 'reviewed'
            ? {
                path: '/api/v1' + base + '/' + encodeURIComponent(r.clipId),
                status: 'Ko‘rib chiqilgan imo-ishora videosi',
              }
            : { status: 'Bu gap uchun tekshirilgan video hozircha yo‘q.' },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ status: 'Videoni yuklab bo‘lmadi.' });
      });
    return () => controller.abort();
  }, [asked, available, base]);
  return (
    <section className="panel sign-output" aria-label="Imo-ishora tarjimasi">
      <h2>Imo-ishora tarjimasi</h2>
      <p>
        Kamera orqali erkin gapni o‘zbekchaga avtomatik tarjima qilish tadqiqot bosqichida.
        Suhbatdoshingiz sizni videoaloqada ko‘ra oladi.
      </p>
      {available ? (
        <>
          <button
            type="button"
            disabled={!message}
            aria-pressed={asked}
            onClick={() => {
              setAsked(!asked);
              setResult({ status: '' });
            }}
          >
            {asked ? 'Ishora videosini yopish' : 'So‘nggi xabarni imo-ishorada ko‘rish'}
          </button>
          {asked && <p role="status">{result.status || 'Video qidirilmoqda…'}</p>}
          {asked && result.path && (
            <video
              controls
              playsInline
              preload="metadata"
              aria-label="Xabarning imo-ishoradagi tarjimasi"
              src={result.path}
              onError={() => setResult({ status: 'Video hozir mavjud emas.' })}
            />
          )}
        </>
      ) : (
        <p>O‘zbekcha gaplar uchun mutaxassis tasdiqlagan ishora videolari hozircha mavjud emas.</p>
      )}
    </section>
  );
}
