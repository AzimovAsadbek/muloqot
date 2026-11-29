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
  publish,
  settings,
}: {
  id: string;
  available: boolean;
  consent: boolean;
  publish: (body: string, confidence: number | null) => Promise<void>;
  settings: () => void;
}) {
  const controller = useRef<AbortController | null>(null),
    [active, setActive] = useState(false),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Transcript | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setActive(false);
  };
  useEffect(() => {
    if (!consent) {
      stop();
      setPending(null);
    }
    return stop;
  }, [id, consent]);
  async function start() {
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
              t: Transcript = await r.json();
            if (c.signal.aborted) return;
            if (!t.text) {
              setNotice('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
              return;
            }
            if (t.confidence === null || t.confidence < CAPTION_THRESHOLD) {
              setPending(t);
              stop();
              setNotice('Ishonch past. Yuborishdan oldin subtitrni tekshiring.');
              return;
            }
            try {
              await publish(t.text, t.confidence);
              setNotice('Subtitr yuborildi.');
            } catch (e) {
              setPending(t);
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
    } catch {
      if (!c.signal.aborted) {
        setError(explain(new Error('not_allowed')));
        stop();
      }
    }
  }
  return (
    <section className="panel">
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
            setBusy(true);
            try {
              await publish(pending.text, pending.confidence);
              setPending(null);
              setNotice('Subtitr yuborildi.');
            } catch (e) {
              setError(explain(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Subtitrni tekshiring
            <textarea
              value={pending.text}
              maxLength={1000}
              onChange={(e) => setPending({ ...pending, text: e.target.value })}
            />
          </label>
          <div className="actions">
            <button disabled={busy}>Subtitrni yuborish</button>
            <button
              type="button"
              onClick={() => {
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
          disabled={!available}
          aria-pressed={active}
          onClick={() => (active ? stop() : void start())}
        >
          {active ? <Square /> : <AudioLines />}
          {active ? 'Subtitrni to‘xtatish' : 'Subtitrni boshlash'}
        </button>
      )}
      <div className="hint" role="status">
        {active ? 'Mikrofon tinglamoqda. ' : ''}
        {notice}
      </div>
      <ErrorText text={error} />
    </section>
  );
}
