import { useLocale } from './locale';
import { useEffect, useRef, useState } from 'react';
import type { Message } from '@muloqot/contracts';
import { Hand } from 'lucide-react';
import { request } from './api';

interface Match {
  status: string;
  clipId?: string;
  messageRevision?: number;
  version?: string;
}
export function SignOutput({
  room,
  message,
  available,
  preferred,
}: {
  room: string;
  message?: Message;
  available: boolean;
  preferred: boolean;
}) {
  const { t } = useLocale();
  const [asked, setAsked] = useState(
      preferred && available && Boolean(message) && !document.hidden,
    ),
    [result, setResult] = useState<{ path?: string; status: string }>({ status: '' });
  const player = useRef<HTMLVideoElement>(null),
    allowNextPlay = useRef(false);
  const verifyPlay = useRef<() => Promise<boolean>>(async () => false);
  const base = message ? '/rooms/' + room + '/messages/' + message.id + '/sign' : '',
    revision = message?.revision;
  useEffect(() => {
    if (!asked || !available || !base) return;
    const controller = new AbortController();
    let path = '',
      busy: Promise<boolean> | undefined;
    const check = () => {
      if (!busy)
        busy = (async () => {
          try {
            const r: Match = await (
              await request(base + '?revision=' + revision, 'GET', undefined, controller.signal)
            ).json();
            if (controller.signal.aborted) return false;
            if (
              r.status === 'reviewed' &&
              r.messageRevision === revision &&
              r.clipId &&
              r.version
            ) {
              const next =
                '/api/v1' +
                base +
                '/' +
                encodeURIComponent(r.clipId) +
                '?revision=' +
                revision +
                '&catalog=' +
                encodeURIComponent(r.version);
              if (!path || next === path) {
                path = next;
                setResult({ path, status: 'Ko‘rib chiqilgan imo-ishora videosi' });
                return true;
              }
            }
            player.current?.pause();
            setResult({ status: 'Bu gap uchun tekshirilgan video hozircha yo‘q.' });
          } catch {
            if (!controller.signal.aborted) {
              player.current?.pause();
              setResult({ status: 'Videoni yuklab bo‘lmadi.' });
            }
          }
          return false;
        })().finally(() => {
          busy = undefined;
        });
      return busy;
    };
    verifyPlay.current = check;
    void check();
    const timer = setInterval(() => {
      if (!document.hidden) void check();
    }, 4000);
    function hide() {
      if (document.hidden) {
        player.current?.pause();
        setAsked(false);
        setResult({ status: '' });
      }
    }
    document.addEventListener('visibilitychange', hide);
    return () => {
      controller.abort();
      allowNextPlay.current = false;
      verifyPlay.current = async () => false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [asked, available, base, revision]);
  return (
    <section className="panel sign-output" aria-label={t('Imo-ishora tarjimasi')}>
      <div className="panel-title">
        <Hand aria-hidden="true" />
        <h2>{t('Imo-ishora tarjimasi')}</h2>
      </div>
      <p>
        {t(
          'Kamera orqali erkin gapni o‘zbekchaga avtomatik tarjima qilish tadqiqot bosqichida. Suhbatdoshingiz sizni videoaloqada ko‘ra oladi.',
        )}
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
            {t(asked ? 'Ishora videosini yopish' : 'So‘nggi xabarni imo-ishorada ko‘rish')}
          </button>
          {asked && <p role="status">{t(result.status || 'Video qidirilmoqda…')}</p>}
          {asked && result.path && (
            <video
              ref={player}
              controls
              playsInline
              preload="metadata"
              aria-label={t('Xabarning imo-ishoradagi tarjimasi')}
              src={result.path}
              onPlay={async (e) => {
                if (allowNextPlay.current) {
                  allowNextPlay.current = false;
                  return;
                }
                const el = e.currentTarget;
                el.pause();
                if ((await verifyPlay.current()) && el === player.current && !document.hidden) {
                  allowNextPlay.current = true;
                  void el.play().catch(() => {
                    allowNextPlay.current = false;
                  });
                }
              }}
              onError={() => setResult({ status: 'Video hozir mavjud emas.' })}
            />
          )}
        </>
      ) : (
        <p>
          {t(
            'O‘zbekcha gaplar uchun mutaxassis tasdiqlagan ishora videolari hozircha mavjud emas.',
          )}
        </p>
      )}
    </section>
  );
}
