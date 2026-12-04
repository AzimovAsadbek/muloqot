import { useEffect, useRef, useState } from 'react';
import { AudioLines, Square } from 'lucide-react';
import type { Draft } from '@muloqot/contracts';
import { useLocale } from './locale';
import { capture } from './speech';
import { api, ApiError, request, explain } from './api';
import { ErrorText } from './Dialog';

export function Captions({
  id,
  generation,
  available,
  consent,
  epoch,
  connected,
  settings,
  refresh,
}: {
  id: string;
  generation: string;
  available: boolean;
  consent: boolean;
  epoch: number;
  connected: boolean;
  settings: () => void;
  refresh: () => Promise<void>;
}) {
  const { t } = useLocale();
  const c = useRef<AbortController | null>(null),
    mic = useRef<AbortController | null>(null);
  const [active, setActive] = useState(false),
    [listening, setListening] = useState(false),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<
    (Draft & { original: string; opId: string; uncertain?: boolean }) | null
  >(null);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null),
    review = useRef<HTMLTextAreaElement>(null),
    focusReview = useRef(false);
  const root = '/rooms/' + id,
    headers = { 'X-Member-Generation': generation, 'X-Consent-Epoch': String(epoch) };
  function stop() {
    c.current?.abort();
    c.current = null;
    mic.current?.abort();
    mic.current = null;
    setActive(false);
    setListening(false);
  }
  useEffect(() => {
    setPending(null);
    return stop;
  }, [id, generation, consent, epoch]);
  useEffect(() => {
    if (!connected) stop();
  }, [connected]);
  useEffect(() => {
    if (pending && focusReview.current) {
      review.current?.focus();
      focusReview.current = false;
    }
  }, [pending]);
  function done() {
    setPending(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  async function start() {
    if (!connected || c.current) return;
    if (!consent) {
      settings();
      return;
    }
    const job = new AbortController(),
      recording = new AbortController();
    c.current = job;
    mic.current = recording;
    setActive(true);
    setNotice('');
    setError('');
    const turn = crypto.randomUUID();
    try {
      await capture((blob) => {
        if (recording.signal.aborted || job.signal.aborted) return;
        recording.abort();
        setListening(false);
        void request(root + '/drafts/transcribe', 'POST', blob, job.signal, {
          ...headers,
          'X-Turn-Id': turn,
        })
          .then((r) => r.json())
          .then((r: Draft) => {
            if (job.signal.aborted) return;
            if (!r.text) {
              setNotice('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
              return;
            }
            focusReview.current = document.activeElement === trigger.current;
            setPending({ ...r, original: r.text, opId: crypto.randomUUID() });
            setNotice('Subtitr faqat sizga ko‘rinadi. Matnni tekshiring.');
          })
          .catch((e) => {
            if (!job.signal.aborted) setError(explain(e));
          })
          .finally(() => {
            if (c.current === job) stop();
          });
      }, recording.signal);
      if (!recording.signal.aborted) setListening(true);
    } catch (e) {
      if (!job.signal.aborted) {
        setError(explain(e instanceof DOMException ? new Error('not_allowed') : e));
        stop();
      }
    }
  }
  async function approve() {
    if (!pending || !connected || busy || !pending.text.trim()) return;
    let d = { ...pending };
    const path = root + '/drafts/' + d.draftId;
    setBusy(true);
    setError('');
    try {
      if (d.uncertain) {
        try {
          await api(root + '/operations/' + d.opId, 'GET', undefined, headers);
          await refresh();
          done();
          setNotice('Subtitr yuborildi.');
          return;
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        }
      }
      const body = d.text.trim();
      if (body !== d.original) {
        const patch = await api<{ draftRevision: number; expiresAt: number }>(
          path,
          'PATCH',
          { baseRevision: d.draftRevision, body },
          headers,
        );
        d = { ...d, ...patch, original: body };
        setPending(d);
      }
      d = { ...d, uncertain: true };
      setPending(d);
      await api(
        path + '/approve',
        'POST',
        { opId: d.opId, baseRevision: d.draftRevision, body },
        headers,
      );
      await refresh();
      done();
      setNotice('Subtitr yuborildi.');
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="speech-panel" tabIndex={-1} className="panel">
      <div className="panel-title">
        <AudioLines />
        <h2>{t('Nutqdan subtitr')}</h2>
      </div>
      <p className="hint">
        {t(
          available
            ? 'Har bir jumlani avval tekshirasiz. Tasdiqlangan matn xonaga yuboriladi.'
            : 'O‘zbekcha nutqni tanish xizmati hozir ulanmagan.',
        )}
      </p>
      {pending ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void approve();
          }}
        >
          <label>
            {t('Subtitrni tekshiring')}
            <textarea
              ref={review}
              value={pending.text}
              maxLength={1000}
              readOnly={busy || pending.uncertain}
              onChange={(e) => setPending({ ...pending, text: e.target.value })}
            />
          </label>
          <div className="actions">
            <button disabled={!connected || busy || !pending.text.trim()}>
              {t(pending.uncertain ? 'Yuborilganini tekshirish' : 'Subtitrni yuborish')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void api(root + '/drafts/' + pending.draftId, 'DELETE', undefined, {
                  ...headers,
                  'X-Base-Revision': String(pending.draftRevision),
                }).catch(() => {});
                done();
                setError('');
                setNotice('');
              }}
            >
              {t('Bekor qilish')}
            </button>
            {!pending.uncertain && (
              <button
                type="button"
                disabled={busy || !connected}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await api<{ expiresAt: number }>(
                      root + '/drafts/' + pending.draftId,
                      'PATCH',
                      { baseRevision: pending.draftRevision, extend: true },
                      headers,
                    );
                    setPending({ ...pending, expiresAt: r.expiresAt });
                    setNotice('Qoralama muddati uzaytirildi.');
                  } catch (e) {
                    setError(explain(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('Vaqtni uzaytirish')}
              </button>
            )}
          </div>
        </form>
      ) : (
        <button
          ref={trigger}
          disabled={!available || !connected}
          aria-pressed={active}
          onClick={() => (active ? stop() : void start())}
        >
          {active ? <Square /> : <AudioLines />}
          {t(active ? 'Subtitrni to‘xtatish' : 'Subtitrni boshlash')}
        </button>
      )}
      <div className="hint" role="status">
        {active ? t(listening ? 'Mikrofon tinglamoqda.' : 'Mikrofon tayyorlanmoqda.') + ' ' : ''}
        {t(notice)}
      </div>
      <ErrorText text={error} />
    </section>
  );
}
