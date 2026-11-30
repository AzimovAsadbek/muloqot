import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Captions as CaptionIcon,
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
import type { Capabilities, Guest, Message, SendMessage } from '@muloqot/contracts';
import { api, explain } from './api';
import { Dialog, ErrorText } from './Dialog';
import { useRoom } from './useRoom';
import { modeOptions } from './CommunicationMode';
import { SignOutput } from './SignOutput';
import { MediaPanel } from './MediaPanel';
import { Captions } from './Captions';
import { usePlayback } from './speech';

const phrases: Record<string, string[]> = {
  Suhbat: ['Salom!', 'Iltimos, takrorlang.', 'Biroz sekinroq.', 'Rahmat!'],
  Javob: ['Ha.', 'Yo‘q.', 'Tushundim.', 'Bir daqiqa.'],
};
const clock = new Intl.DateTimeFormat('uz', { hour: '2-digit', minute: '2-digit' });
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
  const { state, error, connection, send, media, refresh } = useRoom(id, profile);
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
    requestId = useRef({ key: '', id: '' }),
    list = useRef<HTMLOListElement>(null),
    stick = useRef(true),
    seen = useRef<Set<string> | null>(null);
  const playback = usePlayback(id, guest.preferences.speechConsent, guest.preferences.rate);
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
    if (!state) return;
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
      if (guest.preferences.autoRead && caps.synthesis)
        for (const m of added) if (m.authorId !== guest.id) void readRef.current(m.body, true);
    }
    seen.current = ids;
    if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [state, guest.id, guest.preferences.autoRead, caps.synthesis]);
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
  async function publish(
    body: string,
    type: SendMessage['kind'],
    confidence: number | null = null,
    clientId: string = crypto.randomUUID(),
    previous?: string,
  ) {
    const path = '/rooms/' + id + '/messages';
    const saved = await api<{ id: string; body?: string }>(path, 'POST', {
      body,
      kind: type,
      confidence,
      clientId,
    });
    if (
      type === 'caption' &&
      previous !== undefined &&
      saved.body === previous &&
      previous !== body
    )
      await api(path + '/' + saved.id, 'PATCH', { body });
    await refresh();
  }
  function submit() {
    if (!draft.trim() || busy) return;
    const originFocus = document.activeElement;
    void action(async () => {
      if (editing) {
        await api('/rooms/' + id + '/messages/' + editing.id, 'PATCH', { body: draft });
        await refresh();
      } else {
        const key = kind + '|' + draft;
        if (requestId.current.key !== key) requestId.current = { key, id: crypto.randomUUID() };
        await publish(draft, kind, null, requestId.current.id);
      }
      setDraft((current) => (current === draft ? '' : current));
      setEditing(null);
      setKind('text');
      requestId.current = { key: '', id: '' };
      stick.current = true;
      if (document.activeElement === originFocus) composer.current?.focus();
    });
  }
  if (!state)
    return (
      <main id="main" className="surface">
        <button onClick={home}>
          <ArrowLeft />
          Suhbatlarim
        </button>
        <h1>Suhbat xonasi</h1>
        {error ? <ErrorText text={error} /> : <p role="status">Xona yuklanmoqda…</p>}
      </main>
    );
  return (
    <main id="main" className={'room-page' + (guest.preferences.largeText ? ' large' : '')}>
      <button className="plain" onClick={home}>
        <ArrowLeft />
        Suhbatlarim
      </button>
      <div className="room-heading">
        <div>
          <div className="status" role="status">
            <span className={'dot' + (open ? '' : ' waiting')} />
            {connection} <span>·</span> {state.members.length}/5 kishi
          </div>
          <h1 id="room-name" tabIndex={-1}>
            {state.room.title}
          </h1>
        </div>
        <div className="actions">
          {owner && (
            <button className="primary" onClick={() => show('invite')}>
              <Link2 />
              Taklif qilish
            </button>
          )}
          <button className="icon" aria-label="Xona sozlamalari" onClick={settings}>
            <Settings2 />
          </button>
          <button
            className="icon"
            aria-label={owner ? 'Xonani yakunlash' : 'Xonadan chiqish'}
            onClick={() => show('exit')}
          >
            <DoorOpen />
          </button>
        </div>
      </div>
      <a className="how-link" href={'#' + modeOptions[guest.preferences.mode ?? 'text'].target}>
        {modeOptions[guest.preferences.mode ?? 'text'].action}
      </a>
      <ErrorText text={error || fault || playback.error} />
      <div className="room-grid">
        <div className="conversation">
          {guest.preferences.showCaptions && (
            <section className="caption-band">
              <div>
                <CaptionIcon />
                Subtitr
              </div>
              {last ? (
                <>
                  <p>{last.body}</p>
                  <small>{last.authorName}</small>
                </>
              ) : (
                <p className="caption-empty">Birinchi xabar shu yerda ko‘rinadi.</p>
              )}
            </section>
          )}
          <section id="conversation-panel" tabIndex={-1} className="panel chat">
            <div className="panel-title">
              <MessageSquare />
              <h2>Suhbat</h2>
              {playback.playing && (
                <button className="plain" onClick={playback.stop}>
                  <Square />
                  Ovozni to‘xtatish
                </button>
              )}
            </div>
            {state.messages.length === 0 && (
              <p className="empty">
                Suhbatni boshlang. Matn yozing yoki quyidagi iboralardan foydalaning.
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
            <div role="log" aria-label="Suhbat xabarlari" aria-live="off">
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
                      {m.kind === 'caption' && <span>Subtitr</span>}
                      {m.editedAt && <span>Tahrirlangan</span>}
                    </div>
                    <p>{m.body}</p>
                    <div className="msg-actions">
                      {caps.synthesis && (
                        <button
                          className="icon"
                          aria-label={'Tinglash: ' + m.body.slice(0, 35)}
                          onClick={() =>
                            guest.preferences.speechConsent
                              ? void playback.read(m.body)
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
                            aria-label={'Tahrirlash: ' + m.body.slice(0, 35)}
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
                            aria-label={'O‘chirish: ' + m.body.slice(0, 35)}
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
              <label htmlFor="message">{editing ? 'Xabarni tahrirlash' : 'Xabaringiz'}</label>
              <textarea
                id="message"
                ref={composer}
                value={draft}
                rows={2}
                maxLength={1000}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Xabaringizni yozing…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="actions">
                <button className="primary" disabled={!draft.trim() || busy} onClick={submit}>
                  {editing ? <Check /> : <Send />}
                  {editing ? 'Tahrirni saqlash' : 'Yuborish'}
                </button>
                {editing && (
                  <button
                    onClick={() => {
                      setEditing(null);
                      setDraft('');
                    }}
                  >
                    Bekor qilish
                  </button>
                )}
                {caps.synthesis && draft.trim() && (
                  <button
                    className="plain"
                    onClick={() =>
                      guest.preferences.speechConsent ? void playback.read(draft) : settings()
                    }
                  >
                    <Volume2 />
                    Tinglab ko‘rish
                  </button>
                )}
              </div>
            </div>
          </section>
          <section className="panel phrase-panel">
            <div className="panel-title">
              <Plus />
              <h2>Tezkor iboralar</h2>
            </div>
            <div className="phrase-tabs">
              {['Suhbat', 'Javob', 'Shaxsiy'].map((g) => (
                <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                  {g}
                </button>
              ))}
            </div>
            <div className="chips">
              {(group === 'Shaxsiy' ? guest.preferences.phrases : phrases[group]).map((s, i) => (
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
                  Ibora qo‘shish
                </button>
              )}
            </div>
          </section>
        </div>
        <aside>
          <section className="panel">
            <div className="panel-title">
              <Users />
              <h2>Ishtirokchilar</h2>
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
                      {m.id === state.room.ownerId ? 'Xona egasi' : 'Ishtirokchi'}
                      {m.id === guest.id ? ' · Siz' : ''}
                    </small>
                  </span>
                  {owner && m.id !== guest.id && (
                    <button
                      className="icon"
                      aria-label={m.name + 'ni xonadan chiqarish'}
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
          <MediaPanel
            id={id}
            calls={caps.calls}
            connected={open}
            members={state.members}
            send={send}
            channel={media}
          />
          <SignOutput
            key={[id, last?.id, last?.editedAt].join('|')}
            room={id}
            message={last}
            available={Boolean(caps.reviewedSigns)}
          />
          <Captions
            id={id}
            available={caps.transcription}
            consent={guest.preferences.speechConsent}
            connected={open}
            settings={settings}
            publish={(s, c, key, previous) => publish(s, 'caption', c, key, previous)}
          />
          <p className="hint retention">
            Xona {clock.format(state.room.expiresAt)} gacha ochiq. Oxirgi 200 ta xabar saqlanadi.
            Xona yakunlanganda ular o‘chiriladi.
          </p>
        </aside>
      </div>
      {dialog === 'invite' && (
        <Dialog title="Suhbatga taklif" close={() => show(null)}>
          <p>Havola yoki QR kodni suhbatdoshingizga bering.</p>
          {link && (
            <>
              {qr && (
                <img
                  className="qr"
                  width={216}
                  height={216}
                  src={qr}
                  alt="Xonaga qo‘shilish QR kodi"
                />
              )}
              <label>
                Taklif havolasi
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
                {copied ? 'Nusxalandi' : 'Havolani nusxalash'}
              </button>
            </>
          )}
          <p className="hint">Yangi havola yaratilganda oldingisi bekor bo‘ladi.</p>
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
            Yangi havola yaratish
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
              ? 'Xabar hamma uchun o‘chiriladi.'
              : dialog === 'remove'
                ? 'Ishtirokchi uziladi va avvalgi taklif havolasi bekor bo‘ladi.'
                : owner
                  ? 'Suhbat hamma uchun tugaydi va xona tarixi o‘chiriladi.'
                  : 'Xabarlaringiz xona tugaguncha saqlanadi.'}
          </p>
          <ErrorText text={modalError} />
          <div className="actions">
            <button onClick={() => show(null)}>Bekor qilish</button>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  if (dialog === 'delete' && deleting) {
                    await api('/rooms/' + id + '/messages/' + deleting.id, 'DELETE');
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
                ? 'Xabarni o‘chirish'
                : dialog === 'remove'
                  ? 'Chiqarish'
                  : owner
                    ? 'Xonani yakunlash'
                    : 'Chiqish'}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
