import { useEffect, useRef, useState } from 'react';
import { AudioLines, Square } from 'lucide-react';
import { CAPTION_THRESHOLD, type Transcript } from '@muloqot/contracts';
import { capture } from './speech';
import { request, explain } from './api';
import { ErrorText } from './Dialog';
export function Captions({
  id,
  available,
  consent,
  connected,
  publish,
  settings,
}: {
  id: string;
  available: boolean;
  consent: boolean;
  connected: boolean;
  publish: (
    body: string,
    confidence: number | null,
    key: string,
    previous?: string,
  ) => Promise<void>;
  settings: () => void;
}) {
  const controller = useRef<AbortController | null>(null),
    [active, setActive] = useState(false),
    [listening, setListening] = useState(false),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<(Transcript & { key: string; attempted?: string }) | null>(
      null,
    ),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null),
    review = useRef<HTMLTextAreaElement>(null);
  const reviewFocus = useRef(false),
    returnFocus = useRef(false);
  const reviewing = pending !== null;
  useEffect(() => {
    if (reviewing && reviewFocus.current) review.current?.focus();
    if (!reviewing && returnFocus.current) trigger.current?.focus();
    returnFocus.current = false;
    reviewFocus.current = false;
  }, [reviewing]);
  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setActive(false);
    setListening(false);
  };
  useEffect(() => {
    if (!consent) {
      stop();
      setPending(null);
    }
    return stop;
  }, [id, consent, connected]);
  async function start() {
    if (!connected) return;
    if (!consent) {
      settings();
      return;
    }
    const c = new AbortController();
    controller.current = c;
    setActive(true);
    setError('');
    setNotice('');
    let chain = Promise.resolve(),
      queued = 0;
    try {
      await capture((blob) => {
        if (queued >= 2) {
          setNotice('Ovoz oqimi tezlashdi. Keyingi jumlani sekinroq takrorlang.');
          return;
        }
        queued++;
        chain = chain
          .then(async () => {
            if (c.signal.aborted) return;
            const r = await request('/rooms/' + id + '/speech/transcribe', 'POST', blob, c.signal),
              result: Transcript = await r.json(),
              t = { ...result, key: crypto.randomUUID() };
            if (c.signal.aborted) return;
            if (!t.text) {
              setNotice('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
              return;
            }
            if (t.confidence === null || t.confidence < CAPTION_THRESHOLD) {
              reviewFocus.current = document.activeElement === trigger.current;
              setPending(t);
              stop();
              setNotice('Ishonch past. Yuborishdan oldin subtitrni tekshiring.');
              return;
            }
            try {
              await publish(t.text, t.confidence, t.key);
              setNotice('Subtitr yuborildi.');
            } catch (e) {
              if (!c.signal.aborted) {
                reviewFocus.current = document.activeElement === trigger.current;
                setPending({ ...t, attempted: t.text });
              }
              throw e;
            }
          })
          .catch((e) => {
            if (!c.signal.aborted) {
              setError(explain(e));
              stop();
            }
          })
          .finally(() => {
            queued--;
          });
      }, c.signal);
      if (!c.signal.aborted) setListening(true);
    } catch {
      if (!c.signal.aborted) {
        setError(explain(new Error('not_allowed')));
        stop();
      }
    }
  }
  return (
    <section id="speech-panel" tabIndex={-1} className="panel">
      <div className="panel-title">
        <AudioLines />
        <h2>Nutqdan subtitr</h2>
      </div>
      <p className="hint">
        {available
          ? 'Pauza qilganingizda jumla suhbatga yuboriladi. Noaniq natijani avval o‘zingiz tekshirasiz.'
          : 'O‘zbekcha nutqni tanish xizmati hozir ulanmagan.'}
      </p>
      {pending ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pending.text.trim()) return;
            const form = e.currentTarget;
            setError('');
            setBusy(true);
            try {
              await publish(pending.text, pending.confidence, pending.key, pending.attempted);
              returnFocus.current =
                form.contains(document.activeElement) || document.activeElement === document.body;
              setPending(null);
              setNotice('Subtitr yuborildi.');
            } catch (e) {
              setPending((current) =>
                current ? { ...current, attempted: current.attempted ?? pending.text } : null,
              );
              setError(explain(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Subtitrni tekshiring
            <textarea
              ref={review}
              readOnly={busy}
              value={pending.text}
              maxLength={1000}
              onChange={(e) => setPending({ ...pending, text: e.target.value })}
            />
          </label>
          <div className="actions">
            <button disabled={busy}>Subtitrni yuborish</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                returnFocus.current = true;
                setPending(null);
                setNotice('');
              }}
            >
              Bekor qilish
            </button>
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
          {active ? 'Subtitrni to‘xtatish' : 'Subtitrni boshlash'}
        </button>
      )}
      <div className="hint" role="status">
        {active ? (listening ? 'Mikrofon tinglamoqda. ' : 'Mikrofon tayyorlanmoqda. ') : ''}
        {notice}
      </div>
      <ErrorText text={error} />
    </section>
  );
}
