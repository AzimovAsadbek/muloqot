import { BrandMark } from './Brand';
import { useLocale } from './locale';
import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clipboard,
  DoorOpen,
  Link2,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Settings2,
  Square,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { Capabilities, Guest, Message } from '@muloqot/contracts';
import { api, ApiError, explain } from './api';
import { Dialog, ErrorText } from './Dialog';
import { useRoom } from './useRoom';
import { modeOptions } from './CommunicationMode';
import { SignOutput } from './SignOutput';
import { MediaPanel } from './MediaPanel';
import { Captions } from './Captions';
import { CaptionBand } from './CaptionBand';
import { usePlayback } from './speech';

const phrases: Record<string, string[]> = {
  Suhbat: ['Salom!', 'Iltimos, takrorlang.', 'Biroz sekinroq.', 'Rahmat!'],
  Javob: ['Ha.', 'Yo‘q.', 'Tushundim.', 'Bir daqiqa.'],
};
interface RoomCommand {
  id: string;
  generation: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body: string;
  kind: 'text' | 'phrase';
  messageId?: string;
  baseRevision?: number;
}
export function Room({
  id,
  guest,
  profile,
  caps,
  initialInvite,
  rememberInvite,
  home,
  settings,
}: {
  id: string;
  guest: Guest;
  profile: (guest: Guest) => void;
  caps: Capabilities;
  initialInvite: string;
  rememberInvite: (code: string) => void;
  home: () => void;
  settings: () => void;
}) {
  const { t, language } = useLocale();
  const clock = useMemo(
    () => new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }),
    [language],
  );
  const { state, error, baseline, connection, send, media, refresh } = useRoom(id, profile);
  const [invite, setInvite] = useState(initialInvite),
    [dialog, setDialog] = useState<'invite' | 'exit' | 'remove' | 'delete' | null>(null);
  const [target, setTarget] = useState(''),
    [deleting, setDeleting] = useState<Message | null>(null),
    [qr, setQr] = useState(''),
    [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState(''),
    [editing, setEditing] = useState<Message | null>(null),
    [kind, setKind] = useState<'text' | 'phrase'>('text'),
    [group, setGroup] = useState('Suhbat');
  const [busy, setBusy] = useState(false),
    [fault, setFault] = useState(''),
    [modalError, setModalError] = useState('');
  const [announcementIds, setAnnouncementIds] = useState<string[]>([]);
  const pendingAnnouncements = useRef(new Set<string>());
  const announcementTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(announcementTimer.current), []);
  const composer = useRef<HTMLTextAreaElement>(null),
    list = useRef<HTMLOListElement>(null),
    stick = useRef(true),
    seen = useRef<Set<string> | null>(null);
  const [callActive, setCallActive] = useState(false),
    [uncertain, setUncertain] = useState<RoomCommand | null>(null);
  const choices = guest.communication,
    generation = state?.memberGeneration;
  const lastBaseline = useRef(-1),
    previousMember = useRef<string | undefined>(undefined);
  const playback = usePlayback(
    id,
    generation,
    Boolean(choices?.tts),
    choices?.ttsEpoch ?? 0,
    guest.preferences.rate,
    state?.messages,
    connection === 'Ulangan',
  );
  useEffect(() => {
    if (previousMember.current && generation !== previousMember.current) {
      setDraft('');
      setEditing(null);
      setDeleting(null);
      setUncertain(null);
    }
    previousMember.current = generation;
  }, [generation]);
  const readRef = useRef(playback.read);
  readRef.current = playback.read;
  const link = invite ? location.origin + '/join#' + invite : '',
    open = connection === 'Ulangan';
  useEffect(() => {
    let active = true;
    setQr('');
    if (link && dialog === 'invite')
      QRCode.toDataURL(link, { width: 216, margin: 4, errorCorrectionLevel: 'M' })
        .then((s) => {
          if (active) setQr(s);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [link, dialog]);
  useEffect(() => {
    if (!open || lastBaseline.current !== baseline) {
      seen.current = null;
      lastBaseline.current = baseline;
      clearTimeout(announcementTimer.current);
      announcementTimer.current = undefined;
      pendingAnnouncements.current.clear();
      setAnnouncementIds([]);
    }
    if (!state || !open) return;
    const ids = new Set(state.messages.map((m) => m.id));
    if (seen.current) {
      const added = state.messages.filter((m) => !seen.current!.has(m.id));
      if (added.length) {
        for (const message of added) pendingAnnouncements.current.add(message.id);
        // Allow list mutations to reach assistive technology before the spoken update.
        if (!announcementTimer.current)
          announcementTimer.current = setTimeout(() => {
            setAnnouncementIds([...pendingAnnouncements.current]);
            pendingAnnouncements.current.clear();
            announcementTimer.current = undefined;
          }, 250);
      }
      if (
        guest.preferences.autoRead &&
        choices?.tts &&
        choices.receiveModes.includes('tts') &&
        !(callActive && choices.receiveModes.includes('originalAudio')) &&
        caps.synthesis
      )
        for (const m of added)
          if (m.authorId !== guest.id)
            void readRef.current({ id: m.id, revision: m.revision }, true);
    }
    seen.current = ids;
    if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [
    state,
    guest.id,
    guest.preferences.autoRead,
    caps.synthesis,
    choices,
    open,
    baseline,
    callActive,
  ]);
  const roomId = state?.room.id;
  useEffect(() => {
    if (roomId) document.getElementById('room-name')?.focus();
  }, [roomId]);
  const last = state?.messages.at(-1),
    owner = state?.room.ownerId === guest.id;
  function show(value: typeof dialog) {
    setModalError('');
    setCopied(false);
    setDialog(value);
  }
  async function action(fn: () => Promise<void>, modal = false) {
    (modal ? setModalError : setFault)('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      (modal ? setModalError : setFault)(explain(e));
    } finally {
      setBusy(false);
    }
  }
  function command(
    method: RoomCommand['method'],
    body: string,
    kind: RoomCommand['kind'],
    message?: Message,
  ): RoomCommand {
    return {
      id: crypto.randomUUID(),
      generation: generation ?? '',
      method,
      body,
      kind,
      messageId: message?.id,
      baseRevision: message?.revision,
    };
  }
  async function write(cmd: RoomCommand, checkFirst = false) {
    const root = '/rooms/' + id;
    const headers: Record<string, string> = cmd.generation
      ? { 'X-Member-Generation': cmd.generation }
      : {};
    if (cmd.generation !== (generation ?? '')) throw new Error('membership_changed');
    try {
      let saved = false;
      if (checkFirst && cmd.generation) {
        try {
          await api(root + '/operations/' + cmd.id, 'GET', undefined, headers);
          saved = true;
        } catch (e) {
          if (!(e instanceof ApiError && e.message === 'operation_missing')) throw e;
        }
      }
      if (!saved) {
        if (cmd.method === 'POST')
          await api(
            root + '/messages',
            'POST',
            { body: cmd.body, kind: cmd.kind, clientId: cmd.id },
            headers,
          );
        else
          await api(
            root + '/messages/' + cmd.messageId,
            cmd.method,
            cmd.method === 'PATCH' ? { body: cmd.body } : undefined,
            { ...headers, 'X-Operation-Id': cmd.id, 'X-Base-Revision': String(cmd.baseRevision) },
          );
      }
      setUncertain(null);
      await refresh();
    } catch (e) {
      if (!(e instanceof ApiError) || e.status >= 500) {
        setUncertain(cmd);
        if (cmd.method === 'DELETE') show(null);
      } else if (checkFirst) setUncertain(null);
      if (e instanceof ApiError && e.message === 'stale_revision') await refresh();
      throw e;
    }
  }
  function submit() {
    if (!draft.trim() || busy || !open || uncertain) return;
    const originFocus = document.activeElement;
    void action(async () => {
      await write(command(editing ? 'PATCH' : 'POST', draft, kind, editing ?? undefined));
      setDraft((current) => (current === draft ? '' : current));
      setEditing(null);
      setKind('text');
      stick.current = true;
      if (document.activeElement === originFocus) composer.current?.focus();
    });
  }
  if (!state)
    return (
      <main id="main" className="surface">
        <BrandMark size={52} />
        <button onClick={home}>
          <ArrowLeft />
          {t('Suhbatlarim')}
        </button>
        <h1>{t('Suhbat xonasi')}</h1>
        {error ? <ErrorText text={error} /> : <p role="status">{t('Xona yuklanmoqda…')}</p>}
      </main>
    );
  return (
    <main
      id="main"
      className={
        'room-page' +
        (callActive ? ' active-call' : '') +
        (guest.preferences.largeText ? ' large' : '')
      }
    >
      <button className="plain" onClick={home}>
        <ArrowLeft />
        {t('Suhbatlarim')}
      </button>
      <div className="room-heading">
        <div>
          <div className={open ? 'status' : 'status pending'} role="status">
            <span className={'dot' + (open ? '' : ' waiting')} />
            {t(connection)} <span aria-hidden="true">·</span>{' '}
            {t('{count}/5 kishi', { count: state.members.length })}
          </div>
          <h1 id="room-name" tabIndex={-1}>
            {state.room.title}
          </h1>
        </div>
        <div className="actions">
          {owner && (
            <button className="primary" onClick={() => show('invite')}>
              <Link2 />
              {t('Taklif qilish')}
            </button>
          )}
          <button
            className="icon"
            aria-label={t('Xona sozlamalari')}
            title={t('Xona sozlamalari')}
            onClick={settings}
          >
            <Settings2 />
          </button>
          <button
            className="icon"
            aria-label={owner ? t('Xonani yakunlash') : t('Xonadan chiqish')}
            title={owner ? t('Xonani yakunlash') : t('Xonadan chiqish')}
            onClick={() => show('exit')}
          >
            <DoorOpen />
          </button>
        </div>
      </div>
      <a className="how-link" href={'#' + modeOptions[guest.preferences.mode ?? 'text'].target}>
        {t(modeOptions[guest.preferences.mode ?? 'text'].action)}
        <ChevronRight aria-hidden="true" />
      </a>
      {choices && choices.responseModes.some((m) => m !== 'text') && (
        <nav className="chips response-shortcuts" aria-label={t('Javob berish usullari')}>
          {choices.responseModes.map((m) => {
            const target = {
              text: ['message', 'Matn'],
              phrase: ['phrase-panel', 'Tezkor iboralar'],
              speech: ['speech-panel', 'Nutq'],
              sign: ['camera-panel', 'Imo-ishora'],
            }[m];
            return (
              <a className="button secondary" href={'#' + target[0]} key={m}>
                {t(target[1])}
              </a>
            );
          })}
        </nav>
      )}
      <ErrorText text={error || fault || playback.error} />
      <div className="room-grid">
        <div className="conversation">
          <MediaPanel
            id={id}
            calls={caps.calls}
            originalAudio={choices ? choices.receiveModes.includes('originalAudio') : true}
            onActive={setCallActive}
            connected={open}
            members={state.members}
            send={send}
            channel={media}
          />
          {(choices?.receiveModes.includes('captions') ?? guest.preferences.showCaptions) && (
            <CaptionBand key={[last?.id, last?.revision].join('|')} message={last} />
          )}
          <section id="conversation-panel" tabIndex={-1} className="panel chat">
            <div className="panel-title">
              <MessageSquare />
              <h2>{t('Suhbat')}</h2>
              {playback.playing && (
                <button className="plain" onClick={playback.stop}>
                  <Square />
                  {t('Ovozni to‘xtatish')}
                </button>
              )}
            </div>
            {state.messages.length === 0 && (
              <p className="empty">
                {t('Suhbatni boshlang. Matn yozing yoki quyidagi iboralardan foydalaning.')}
              </p>
            )}
            <div className="sr-only" aria-live="polite" aria-atomic="false">
              <span key={announcementIds.at(-1)}>
                {state.messages
                  .filter((m) => announcementIds.includes(m.id))
                  .map((m) => m.authorName + '. ' + m.body)
                  .join(' ')}
              </span>
            </div>
            <div role="log" aria-label={t('Suhbat xabarlari')} aria-live="off">
              <ol
                className="messages"
                ref={list}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                }}
              >
                {state.messages.map((m) => (
                  <li key={m.id} className={m.authorId === guest.id ? 'own' : ''}>
                    <div className="msg-meta">
                      <strong>{m.authorName}</strong>
                      <time dateTime={new Date(m.createdAt).toISOString()}>
                        {clock.format(m.createdAt)}
                      </time>
                      {m.kind === 'caption' && <span>{t('Subtitr')}</span>}
                      {m.editedAt && <span>{t('Tahrirlangan')}</span>}
                    </div>
                    <p>{m.body}</p>
                    <div className="msg-actions">
                      {caps.synthesis && (
                        <button
                          className="icon"
                          aria-label={t('Tinglash: {text}', { text: m.body.slice(0, 35) })}
                          onClick={() =>
                            choices?.tts
                              ? void playback.read({ id: m.id, revision: m.revision })
                              : settings()
                          }
                        >
                          <Volume2 />
                        </button>
                      )}
                      {m.authorId === guest.id && (
                        <>
                          <button
                            className="icon"
                            aria-label={t('Tahrirlash: {text}', { text: m.body.slice(0, 35) })}
                            onClick={() => {
                              setEditing(m);
                              setDraft(m.body);
                              composer.current?.focus();
                            }}
                          >
                            <Pencil />
                          </button>
                          <button
                            className="icon"
                            aria-label={t('O‘chirish: {text}', { text: m.body.slice(0, 35) })}
                            onClick={() => {
                              setDeleting(m);
                              show('delete');
                            }}
                          >
                            <Trash2 />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="composer">
              <label htmlFor="message">{editing ? t('Xabarni tahrirlash') : t('Xabaringiz')}</label>
              <textarea
                id="message"
                ref={composer}
                value={draft}
                rows={2}
                maxLength={1000}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('Xabaringizni yozing…')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              {editing &&
                state.messages.some(
                  (m) => m.id === editing.id && m.revision !== editing.revision,
                ) && (
                  <div className="hint">
                    <p>
                      {t('Joriy matn')}: {state.messages.find((m) => m.id === editing.id)?.body}
                    </p>
                    <button
                      onClick={() =>
                        setEditing(state.messages.find((m) => m.id === editing.id) ?? null)
                      }
                    >
                      {t('Joriy tahrir asosida davom etish')}
                    </button>
                  </div>
                )}
              {uncertain && (
                <div className="hint">
                  <p>{t('Avvalgi amal uchun javob kelmadi. Yangi qoralamangiz saqlanadi.')}</p>
                  <button
                    disabled={busy || !open}
                    onClick={() =>
                      void action(async () => {
                        await write(uncertain, true);
                        if (uncertain.method !== 'DELETE')
                          setDraft((value) => (value === uncertain.body ? '' : value));
                        setEditing(null);
                      })
                    }
                  >
                    {t('Yuborilganini tekshirish')}
                  </button>
                </div>
              )}
              <div className="actions">
                <button
                  className="primary"
                  disabled={!draft.trim() || busy || !open || Boolean(uncertain)}
                  onClick={submit}
                >
                  {editing ? <Check /> : <Send />}
                  {editing ? t('Tahrirni saqlash') : t('Yuborish')}
                </button>
                {editing && (
                  <button
                    onClick={() => {
                      setEditing(null);
                      setDraft('');
                    }}
                  >
                    {t('Bekor qilish')}
                  </button>
                )}
                {callActive && (
                  <button
                    type="button"
                    onClick={() => document.getElementById('camera-panel')?.focus()}
                  >
                    {t('Videoga qaytish')}
                  </button>
                )}
                {caps.synthesis && draft.trim() && (
                  <button
                    className="plain"
                    onClick={() =>
                      choices?.tts ? void playback.read({ preview: draft }) : settings()
                    }
                  >
                    <Volume2 />
                    {t('Tinglab ko‘rish')}
                  </button>
                )}
              </div>
            </div>
          </section>
          <section id="phrase-panel" tabIndex={-1} className="panel phrase-panel">
            <div className="panel-title">
              <Plus />
              <h2>{t('Tezkor iboralar')}</h2>
            </div>
            <div className="phrase-tabs">
              {['Suhbat', 'Javob', 'Shaxsiy'].map((g) => (
                <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                  {group === g && <Check aria-hidden="true" />}
                  {t(g)}
                </button>
              ))}
            </div>
            <div className="chips">
              {(group === 'Shaxsiy'
                ? guest.preferences.phrases
                : phrases[group].map((s) => t(s))
              ).map((s, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setDraft((d) => ((d ? d + ' ' : '') + s).slice(0, 1000));
                    setKind('phrase');
                    composer.current?.focus();
                  }}
                >
                  {s}
                  <ChevronRight />
                </button>
              ))}
              {group === 'Shaxsiy' && !guest.preferences.phrases.length && (
                <button onClick={settings}>
                  <Plus />
                  {t('Ibora qo‘shish')}
                </button>
              )}
            </div>
          </section>
        </div>
        <aside>
          <section className="panel">
            <div className="panel-title">
              <Users />
              <h2>{t('Ishtirokchilar')}</h2>
            </div>
            <ul className="members">
              {state.members.map((m) => (
                <li key={m.id}>
                  <span className="avatar" aria-hidden="true">
                    {m.name.trim().slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{m.name}</strong>
                    <small>
                      {m.id === state.room.ownerId ? t('Xona egasi') : t('Ishtirokchi')}
                      {m.id === guest.id ? ' · ' + t('Siz') : ''}
                    </small>
                  </span>
                  {owner && m.id !== guest.id && (
                    <button
                      className="icon"
                      aria-label={t('{name}ni xonadan chiqarish', { name: m.name })}
                      onClick={() => {
                        setTarget(m.id);
                        show('remove');
                      }}
                    >
                      <X />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <SignOutput
            key={[
              id,
              last?.id,
              last?.revision,
              open,
              choices?.receiveModes.includes('verifiedSign'),
            ].join('|')}
            room={id}
            message={last}
            available={open && Boolean(caps.reviewedSigns)}
            preferred={Boolean(choices?.receiveModes.includes('verifiedSign'))}
          />
          <Captions
            key={[id, generation, choices?.asrEpoch].join('|')}
            id={id}
            generation={generation ?? ''}
            available={caps.messageProtocol === 2 && caps.transcription}
            consent={Boolean(choices?.asr)}
            epoch={choices?.asrEpoch ?? 0}
            connected={open}
            settings={settings}
            refresh={refresh}
          />
          <p className="hint retention">
            {t(
              'Xona {time} gacha ochiq. Oxirgi 200 ta xabar saqlanadi. Xona yakunlanganda ular o‘chiriladi.',
              { time: clock.format(state.room.expiresAt) },
            )}
          </p>
        </aside>
      </div>
      {dialog === 'invite' && (
        <Dialog title="Suhbatga taklif" close={() => show(null)}>
          <p>{t('Havola yoki QR kodni suhbatdoshingizga bering.')}</p>
          {link && (
            <>
              {qr && (
                <img
                  className="qr"
                  width={216}
                  height={216}
                  src={qr}
                  alt={t('Xonaga qo‘shilish QR kodi')}
                />
              )}
              <label>
                {t('Taklif havolasi')}
                <input value={link} readOnly onFocus={(e) => e.target.select()} />
              </label>
              <button
                className="primary"
                onClick={() =>
                  void action(async () => {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                  }, true)
                }
              >
                {copied ? <Check /> : <Clipboard />}
                {copied ? t('Nusxalandi') : t('Havolani nusxalash')}
              </button>
            </>
          )}
          <p className="hint">{t('Yangi havola yaratilganda oldingisi bekor bo‘ladi.')}</p>
          <button
            disabled={busy}
            onClick={() =>
              void action(async () => {
                const r = await api<{ invite: string }>('/rooms/' + id + '/invite', 'POST');
                setInvite(r.invite);
                rememberInvite(r.invite);
                setCopied(false);
              }, true)
            }
          >
            {t('Yangi havola yaratish')}
          </button>
          <ErrorText text={modalError} />
        </Dialog>
      )}
      {dialog && dialog !== 'invite' && (
        <Dialog
          title={
            dialog === 'delete'
              ? 'Xabar o‘chirilsinmi?'
              : dialog === 'remove'
                ? 'Ishtirokchi chiqarilsinmi?'
                : owner
                  ? 'Xonani yakunlaysizmi?'
                  : 'Xonadan chiqasizmi?'
          }
          close={() => show(null)}
        >
          <p>
            {dialog === 'delete'
              ? t('Xabar hamma uchun o‘chiriladi.')
              : dialog === 'remove'
                ? t('Ishtirokchi uziladi va avvalgi taklif havolasi bekor bo‘ladi.')
                : owner
                  ? t('Suhbat hamma uchun tugaydi va xona tarixi o‘chiriladi.')
                  : t('Xabarlaringiz xona tugaguncha saqlanadi.')}
          </p>
          <ErrorText text={modalError} />
          <div className="actions">
            <button onClick={() => show(null)}>{t('Bekor qilish')}</button>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  if (dialog === 'delete' && deleting) {
                    await write(command('DELETE', '', 'text', deleting));
                    setDeleting(null);
                    await refresh();
                  } else if (dialog === 'remove') {
                    const r = await api<{ invite: string }>(
                      '/rooms/' + id + '/members/' + target,
                      'DELETE',
                    );
                    setInvite(r.invite);
                    rememberInvite(r.invite);
                    await refresh();
                  } else {
                    await api('/rooms/' + id + (owner ? '' : '/leave'), owner ? 'DELETE' : 'POST');
                    home();
                  }
                  show(null);
                }, true)
              }
            >
              {dialog === 'delete'
                ? t('Xabarni o‘chirish')
                : dialog === 'remove'
                  ? t('Chiqarish')
                  : owner
                    ? t('Xonani yakunlash')
                    : t('Chiqish')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
