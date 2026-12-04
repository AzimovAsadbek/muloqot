import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  EyeOff,
  Hand,
  Mic,
  RotateCcw,
  Square,
  UsersRound,
  Volume2,
} from 'lucide-react';
import type { LocalGrant, Transcript } from '@muloqot/contracts';
import { BrandLogo, LanguageSelect } from './Brand';
import { OfflineEncounter } from './OfflineEncounter';
import { useLocale } from './locale';
import { Dialog, ErrorText } from './Dialog';
import { explain, request } from './api';
import { capture, playAudio } from './speech';
import { reserveMicrophone } from './microphone';

type Role = LocalGrant['role'];
type Stage = 'write' | 'review' | 'present';
type Phase = 'idle' | 'connecting' | 'listening' | 'processing' | 'playing';
const phrases = [
  'Bir dona chipta, iltimos.',
  'Soat nechada?',
  'Narxi qancha?',
  'Iltimos, yozib ko‘rsating.',
  'Ha.',
  'Yo‘q.',
  'Boshqa.',
  'Iltimos, takrorlang.',
];
const introduction = 'Men telefon orqali javob beraman. Siz gapirishingiz yoki yozishingiz mumkin.';
export function InPerson({ home }: { home: () => void }) {
  const { t } = useLocale();
  const [role, setRole] = useState<Role>('owner'),
    [stage, setStage] = useState<Stage>('write');
  const [draft, setDraft] = useState(''),
    [presented, setPresented] = useState('');
  const [confirmedBy, setConfirmedBy] = useState<'typed' | 'author' | 'assisted'>('typed');
  const [personal, setPersonal] = useState(false),
    [covered, setCovered] = useState(false);
  const [dialog, setDialog] = useState<'asr' | 'tts' | 'end' | 'switch' | null>(null);
  const [phase, setPhase] = useState<Phase>('idle'),
    [error, setError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [checkingNetwork, setCheckingNetwork] = useState(false);
  const networkProbe = useRef<AbortController | null>(null);
  const turn = useRef(crypto.randomUUID()),
    op = useRef<AbortController | null>(null),
    mic = useRef<AbortController | null>(null);
  const finish = useRef<(() => void) | null>(null),
    token = useRef(''),
    entry = useRef<HTMLTextAreaElement>(null),
    card = useRef<HTMLHeadingElement>(null),
    resume = useRef<HTMLButtonElement>(null);
  const currentPersonal = useRef(personal);
  currentPersonal.current = personal;
  function stop() {
    networkProbe.current?.abort();
    networkProbe.current = null;
    setCheckingNetwork(false);
    op.current?.abort();
    op.current = null;
    mic.current?.abort();
    mic.current = null;
    finish.current = null;
    const key = token.current;
    token.current = '';
    if (key)
      void request('/in-person/session', 'DELETE', undefined, undefined, {
        Authorization: 'Bearer ' + key,
      }).catch(() => {});
    setPhase('idle');
  }
  function clear() {
    stop();
    turn.current = crypto.randomUUID();
    setRole('owner');
    setStage('write');
    setDraft('');
    setPresented('');
    setError('');
    setDialog(null);
    setPersonal(false);
    setCovered(false);
  }
  function cover() {
    stop();
    setCovered(true);
    setDialog(null);
    setError('');
  }
  function askToEnd() {
    stop();
    setDialog('end');
  }
  async function checkNetwork() {
    if (networkProbe.current) return;
    const probe = new AbortController();
    networkProbe.current = probe;
    setCheckingNetwork(true);
    setError('');
    try {
      const response = await fetch('/healthz', {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.any([probe.signal, AbortSignal.timeout(4000)]),
      });
      if (!response.ok || (await response.json()).status !== 'ok') throw new Error('network');
      if (!probe.signal.aborted) setOnline(true);
    } catch {
      if (!probe.signal.aborted)
        setError('Serverga ulanib bo‘lmadi. Yozishda davom etishingiz mumkin.');
    } finally {
      if (networkProbe.current === probe) {
        networkProbe.current = null;
        setCheckingNetwork(false);
      }
    }
  }
  useEffect(() => {
    function hide() {
      if (document.visibilityState !== 'hidden') return;
      flushSync(() => {
        if (currentPersonal.current) cover();
        else clear();
      });
    }
    const erase = () => flushSync(clear);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) erase();
    };
    const network = () => {
      networkProbe.current?.abort();
      setOnline(navigator.onLine);
      if (!navigator.onLine) {
        stop();
        setDialog(null);
      }
    };
    const device = () => {
      stop();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', erase);
    window.addEventListener('pageshow', restore);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    navigator.mediaDevices?.addEventListener('devicechange', device);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', erase);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      navigator.mediaDevices?.removeEventListener('devicechange', device);
      stop();
    };
  }, []);
  const ending = dialog === 'end';
  useEffect(() => {
    if (ending) return;
    if (covered) resume.current?.focus();
    else if (stage === 'present') card.current?.focus();
    else entry.current?.focus();
  }, [stage, role, covered, ending]);
  function edit(text: string) {
    stop();
    setDraft(text);
    setError('');
  }
  function present(by: 'typed' | 'author' | 'assisted') {
    if (!draft.trim()) return;
    stop();
    setConfirmedBy(by);
    setPresented(draft.trim());
    setDraft('');
    setStage('present');
    setError('');
  }
  function next() {
    stop();
    turn.current = crypto.randomUUID();
    setRole(role === 'owner' ? 'partner' : 'owner');
    setDraft('');
    setStage('write');
    setDialog(null);
    setError('');
  }
  function ask(purpose: 'asr' | 'tts') {
    stop();
    setError('');
    setDialog(purpose);
  }
  async function voice(purpose: 'asr' | 'tts') {
    if (op.current) return;
    setDialog(null);
    setError('');
    setPhase('connecting');
    const c = new AbortController();
    op.current = c;
    const turnId = turn.current;
    let releaseSpeaker: (() => void) | undefined;
    try {
      if (purpose === 'tts') {
        // Another Imkon tab capturing audio could transmit this shared-device utterance.
        releaseSpeaker = await reserveMicrophone();
        if (c.signal.aborted) return;
      }
      const session = await (
        await request('/in-person/session', 'POST', undefined, c.signal)
      ).json();
      if (c.signal.aborted) return;
      token.current = session.token;
      const auth = { Authorization: 'Bearer ' + session.token };
      const grant = await (
        await request(
          '/in-person/session',
          'PATCH',
          { role, purpose, turnId, expectedConsentEpoch: session.consentEpoch },
          c.signal,
          auth,
        )
      ).json();
      if (c.signal.aborted) return;
      const headers = {
        ...auth,
        'X-Turn-Id': turnId,
        'X-Turn-Role': role,
        'X-Consent-Epoch': String(grant.consentEpoch),
      };
      if (purpose === 'tts') {
        const res = await request(
          '/in-person/synthesize',
          'POST',
          { text: presented, rate: 1 },
          c.signal,
          headers,
        );
        const blob = await res.blob();
        if (c.signal.aborted) return;
        setPhase('playing');
        await playAudio(blob, c.signal);
        if (op.current === c) stop();
      } else {
        const recording = new AbortController();
        mic.current = recording;
        const limit = setTimeout(() => {
          if (op.current === c) {
            setError('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
            stop();
          }
        }, 60000);
        recording.signal.addEventListener('abort', () => clearTimeout(limit), { once: true });
        await capture(
          (blob) => {
            if (recording.signal.aborted || c.signal.aborted) return;
            recording.abort();
            finish.current = null;
            if (blob.size <= 44) {
              setError('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
              stop();
              return;
            }
            setPhase('processing');
            void request('/in-person/transcribe', 'POST', blob, c.signal, headers)
              .then((r) => r.json())
              .then((r: Transcript) => {
                if (c.signal.aborted || turn.current !== turnId) return;
                if (r.text) {
                  setDraft(r.text);
                  setStage('review');
                } else setError('Nutq aniqlanmadi. Qayta gapiring yoki yozing.');
              })
              .catch((e) => {
                if (!c.signal.aborted) setError(explain(e));
              })
              .finally(() => {
                if (op.current === c) stop();
              });
          },
          recording.signal,
          (done) => {
            finish.current = done;
            setPhase('listening');
          },
        );
      }
    } catch (e) {
      if (!c.signal.aborted) {
        setError(
          explain(
            e instanceof DOMException && e.name === 'NotAllowedError'
              ? new Error('not_allowed')
              : e,
          ),
        );
        stop();
      }
    } finally {
      releaseSpeaker?.();
    }
  }
  const author = role === 'owner' ? 'Telefon egasi' : 'Suhbatdosh';
  const busy = phase !== 'idle';
  return (
    <div className="encounter-shell">
      <header className="encounter-nav wrap">
        <a
          className="brand"
          href="/"
          aria-label={t('Imkon AI bosh sahifasi')}
          onClick={(e) => {
            e.preventDefault();
            if (draft || presented || busy) askToEnd();
            else home();
          }}
        >
          <BrandLogo />
        </a>
        <div className="encounter-tools">
          {!covered && !ending && (
            <button onClick={cover}>
              <EyeOff aria-hidden="true" />
              {t('Yashirish')}
            </button>
          )}
          <LanguageSelect />
        </div>
      </header>
      <main id="main" className="encounter">
        <div className="encounter-title">
          <span className="method-icon">
            <UsersRound aria-hidden="true" />
          </span>
          <div>
            <h1 tabIndex={-1}>{t('Yonma-yon suhbat')}</h1>
            <p>{t('Ikki kishi, bitta telefon.')}</p>
          </div>
        </div>
        {ending ? null : covered ? (
          <section className="encounter-card">
            <h2>{t('Suhbat pauzada')}</h2>
            <button ref={resume} className="primary" onClick={() => setCovered(false)}>
              {t('Suhbatni davom ettirish')}
            </button>
            <button onClick={clear}>{t('Yangi suhbat')}</button>
          </section>
        ) : (
          <section
            className={'encounter-card ' + (role === 'partner' ? 'partner' : '')}
            aria-label={t(author)}
          >
            <div className="encounter-byline">
              <strong>{t(author)}</strong>
              <span>{t(stage === 'present' ? 'Tasdiqlangan gap' : 'Hozirgi navbat')}</span>
            </div>
            {stage === 'present' ? (
              <>
                <h2 className="presented-line" ref={card} tabIndex={-1}>
                  {presented}
                </h2>
                <div className="actions">
                  <button className="primary" onClick={next}>
                    {t('Javob berish')}
                    <ArrowRight />
                  </button>
                  <button
                    onClick={() => {
                      stop();
                      setDraft(presented);
                      setPresented('');
                      setStage(confirmedBy === 'typed' ? 'write' : 'review');
                    }}
                  >
                    <RotateCcw />
                    {t('Tuzatish')}
                  </button>
                  {!busy && (
                    <button disabled={!online} onClick={() => ask('tts')}>
                      <Volume2 />
                      {t('Ovoz chiqarib o‘qish')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                {presented && (
                  <details>
                    <summary>{t('Oldingi gapni ko‘rish')}</summary>
                    <p>{presented}</p>
                  </details>
                )}
                <label htmlFor="encounter-draft">
                  {t(stage === 'review' ? 'So‘zlovchi matnni tekshirsin' : 'Nima demoqchisiz?')}
                </label>
                <textarea
                  id="encounter-draft"
                  ref={entry}
                  rows={3}
                  maxLength={1000}
                  autoComplete="off"
                  value={draft}
                  onChange={(e) => edit(e.target.value)}
                />
                {stage === 'review' ? (
                  <>
                    <p>
                      {t(
                        'Son, vaqt va inkorni tekshiring. Yordam berayotgan bo‘lsangiz, gapni muallifga ko‘rsating va uning tasdig‘ini kuting.',
                      )}
                    </p>
                    <div className="actions">
                      <button
                        className="primary"
                        disabled={!draft.trim()}
                        onClick={() => present('author')}
                      >
                        <Check />
                        {t('Tasdiqlab ko‘rsatish')}
                      </button>
                      <button disabled={!draft.trim()} onClick={() => present('assisted')}>
                        <Hand />
                        {t('Muallif tasdiqladi, ko‘rsatish')}
                      </button>
                      <button
                        onClick={() => {
                          edit('');
                          setStage('write');
                        }}
                      >
                        {t('Bekor qilish')}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="chips">
                      {phrases.map((line) => (
                        <button
                          key={line}
                          onClick={() => {
                            edit(t(line));
                            entry.current?.focus();
                          }}
                        >
                          {t(line)}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          edit(t(introduction));
                          entry.current?.focus();
                        }}
                      >
                        {t('Suhbatni tushuntirish')}
                      </button>
                    </div>
                    <div className="actions">
                      <button
                        className="primary"
                        disabled={!draft.trim()}
                        onClick={() => present('typed')}
                      >
                        {t('Katta qilib ko‘rsatish')}
                        <ArrowRight />
                      </button>
                      {!busy && (
                        <button disabled={!online} onClick={() => ask('asr')}>
                          <Mic />
                          {t('Gapni matnga olish')}
                        </button>
                      )}
                    </div>
                  </>
                )}
                <button
                  className="plain"
                  onClick={() => (draft.trim() ? setDialog('switch') : next())}
                >
                  {t('Navbatni almashtirish')}
                </button>
              </>
            )}
            {busy && (
              <div className="actions">
                {phase === 'listening' && (
                  <button onClick={() => finish.current?.()}>
                    <Check />
                    {t('Gapni tugatish')}
                  </button>
                )}
                <button onClick={stop}>
                  <Square />
                  {t('To‘xtatish')}
                </button>
              </div>
            )}
            <p role="status" className="hint">
              {t(
                !online
                  ? 'Internet uzilgan. Yozish va ko‘rsatish ishlaydi.'
                  : {
                      connecting: 'Ovoz xizmati ulanmoqda…',
                      listening: 'Mikrofon tinglamoqda.',
                      processing: 'Matn tayyorlanmoqda…',
                      playing: 'Ovoz o‘qilmoqda.',
                      idle: '',
                    }[phase],
              )}
            </p>
            {!online && (
              <button
                type="button"
                className="plain"
                disabled={checkingNetwork}
                onClick={() => void checkNetwork()}
              >
                {t('Server bilan aloqani tekshirish')}
              </button>
            )}
            <ErrorText text={error} />
          </section>
        )}
        {!covered && !ending && (
          <div className="encounter-footer">
            <label className="check">
              <input
                type="checkbox"
                checked={personal}
                onChange={(e) => setPersonal(e.target.checked)}
              />
              {t('Shaxsiy telefon. Fonda suhbatni pauzada saqlash.')}
            </label>
            <p className="hint">
              {t('Umumiy qurilmada boshqa oynaga o‘tganda suhbat tozalanadi.')}
            </p>
            <OfflineEncounter />
            <button onClick={askToEnd}>
              <ArrowLeft />
              {t('Suhbatni yakunlash')}
            </button>
          </div>
        )}
      </main>
      {dialog && (
        <Dialog
          title={
            dialog === 'end'
              ? 'Suhbatni yakunlaysizmi?'
              : dialog === 'switch'
                ? 'Qoralama bekor qilinsinmi?'
                : 'Ovozga ruxsat'
          }
          close={() => setDialog(null)}
        >
          <p>
            {t(
              dialog === 'asr'
                ? 'Mikrofon atrofdagi ovozlarni ham olishi mumkin. Nutq matnga aylantirish uchun Imkon AI serveriga yuboriladi. Shu navbat uchun so‘zlovchining roziligini oling.'
                : dialog === 'tts'
                  ? 'Ekrandagi tasdiqlangan matn ovoz chiqarish uchun Imkon AI serveriga yuboriladi. Atrofdagilar ham eshitishi mumkin.'
                  : dialog === 'end'
                    ? 'Bu qurilmadagi suhbat matni va ovoz ruxsatlari tozalanadi.'
                    : 'Yozilayotgan gap o‘chadi va navbat boshqa odamga o‘tadi.',
            )}
          </p>
          <div className="actions">
            <button onClick={() => setDialog(null)}>{t('Bekor qilish')}</button>
            {dialog === 'end' && <button onClick={clear}>{t('Yangi suhbat')}</button>}
            <button
              className="primary"
              onClick={() => {
                if (dialog === 'end') {
                  clear();
                  home();
                } else if (dialog === 'switch') next();
                else void voice(dialog);
              }}
            >
              {t(
                dialog === 'asr'
                  ? 'Roziman, mikrofonni yoqish'
                  : dialog === 'tts'
                    ? 'Roziman, shu gapni o‘qish'
                    : dialog === 'end'
                      ? 'Tozalash va chiqish'
                      : 'Navbatni berish',
              )}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
