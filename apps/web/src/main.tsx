import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, LockKeyhole, Settings2 } from 'lucide-react';
import type { Capabilities, CommunicationMode, Guest, RoomSummary } from '@muloqot/contracts';
import { api, explain, inviteCode } from './api';
import { Dialog, ErrorText } from './Dialog';
import { Home } from './Home';
import { Room } from './Room';
import { Settings } from './Settings';
import './style.css';

const invited = location.pathname === '/join' ? inviteCode(location.href) : '';
if (location.pathname === '/join' && location.hash) history.replaceState(null, '', '/join');
const missing: Capabilities = { calls: false, transcription: false, synthesis: false };

import { ModeSelect } from './CommunicationMode';

function BrandLogo() {
  return (
    <>
      <img src="/brand/icon-192.png" width={40} height={40} alt="" />
      <span>
        Imkon <b>AI</b>
      </span>
    </>
  );
}

function App() {
  const [mode, setMode] = useState<CommunicationMode>('text');
  const [path, setPath] = useState(location.pathname),
    [guest, setGuest] = useState<Guest | null>(null),
    [loaded, setLoaded] = useState(false),
    [caps, setCaps] = useState(missing),
    [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [modal, setModal] = useState<'create' | 'join' | 'settings' | 'privacy' | null>(
      location.pathname === '/join' ? 'join' : null,
    ),
    [name, setName] = useState(''),
    [title, setTitle] = useState(''),
    [invite, setInvite] = useState(invited);
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [pageError, setPageError] = useState('');
  const freshInvite = useRef({ id: '', invite: '' });
  const session = async () => {
    try {
      const r = await api<{ guest: Guest | null }>('/session');
      setGuest(r.guest);
      setPageError('');
    } catch (e) {
      setPageError(explain(e));
    } finally {
      setLoaded(true);
    }
  };
  useEffect(() => {
    void session();
    const pop = () => {
      setPath(location.pathname);
      setModal(location.pathname === '/join' ? 'join' : null);
      if (location.hash) {
        setInvite(inviteCode(location.href));
        history.replaceState(null, '', location.pathname);
      }
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    let live = true;
    api<Capabilities>('/capabilities')
      .then((r) => {
        if (live) setCaps(r);
      })
      .catch(() => {
        if (live) setCaps(missing);
      });
    return () => {
      live = false;
    };
  }, [path, modal === 'settings']);
  useEffect(() => {
    let live = true;
    if (guest && path === '/')
      api<{ rooms: RoomSummary[] }>('/rooms')
        .then((r) => {
          if (live) setRooms(r.rooms);
        })
        .catch((e) => {
          if (live) setPageError(explain(e));
        });
    else setRooms([]);
    return () => {
      live = false;
    };
  }, [guest, path]);
  useEffect(() => {
    const clear = () => setGuest(null);
    window.addEventListener('guest-expired', clear);
    const timer = guest ? setTimeout(clear, Math.max(0, guest.expiresAt - Date.now())) : undefined;
    return () => {
      window.removeEventListener('guest-expired', clear);
      clearTimeout(timer);
    };
  }, [guest]);
  const roomMatch = path.match(/^\/room\/([0-9a-f-]{36})$/);
  function go(next: string) {
    history.pushState(null, '', next);
    setPath(next);
    setModal(null);
    setError('');
    setPageError('');
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('main h1')?.focus());
  }
  function open(value: typeof modal) {
    setModal(value);
    setError('');
    setConsent(false);
  }
  function close() {
    if (busy) return;
    setModal(null);
    if (path === '/join') go('/');
  }
  async function enter() {
    if (busy || !loaded) return;
    setError('');
    const code = modal === 'join' ? inviteCode(invite) : '';
    if (modal === 'join' && !code) {
      setError('To‘liq taklif havolasi yoki 32 belgili kodni kiriting.');
      return;
    }
    setBusy(true);
    try {
      if (!guest) {
        const r = await api<{ guest: Guest }>('/guests', 'POST', { name, consent, mode });
        setGuest(r.guest);
      }
      const r =
        modal === 'create'
          ? await api<{ room: RoomSummary; invite?: string }>('/rooms', 'POST', { title })
          : await api<{ room: RoomSummary; invite?: string }>('/rooms/join', 'POST', {
              invite: code,
            });
      freshInvite.current = { id: r.room.id, invite: r.invite || '' };
      setInvite('');
      setTitle('');
      go('/room/' + r.room.id);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <a className="skip" href="#main">
        Asosiy mazmunga o‘tish
      </a>
      <header className="site-header">
        <div className="wrap header-inner">
          <a
            className="brand"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              go('/');
            }}
            aria-label="Imkon AI bosh sahifasi"
          >
            <BrandLogo />
          </a>
          <nav aria-label="Asosiy menyu">
            {!roomMatch && (
              <a className="nav-link" href="#imkoniyatlar">
                Imkoniyatlar
              </a>
            )}
            <button className="plain" onClick={() => open('privacy')}>
              <LockKeyhole />
              Maxfiylik
            </button>
            {guest && (
              <button
                className="profile"
                aria-label={'Shaxsiy sozlamalar: ' + guest.name}
                onClick={() => open('settings')}
              >
                <Settings2 />
                <span>{guest.name}</span>
              </button>
            )}
          </nav>
        </div>
      </header>
      <div className="wrap">
        {pageError && (
          <div className="page-error">
            <ErrorText text={pageError} />
            <button onClick={() => void session()}>Qayta urinish</button>
          </div>
        )}
        {roomMatch ? (
          guest ? (
            <Room
              key={roomMatch[1]}
              id={roomMatch[1]}
              guest={guest}
              caps={caps}
              profile={setGuest}
              initialInvite={
                freshInvite.current.id === roomMatch[1] ? freshInvite.current.invite : ''
              }
              rememberInvite={(invite) => {
                freshInvite.current = { id: roomMatch[1], invite };
              }}
              home={() => go('/')}
              settings={() => open('settings')}
            />
          ) : (
            <main id="main" className="surface">
              <h1>Suhbat xonasi</h1>
              {loaded ? (
                <>
                  <p>Bu xonaga kirish uchun taklif havolasi kerak.</p>
                  <button onClick={() => open('join')}>Taklif orqali kirish</button>
                </>
              ) : (
                <p role="status">Yuklanmoqda…</p>
              )}
            </main>
          )
        ) : (
          <Home
            guest={guest}
            rooms={rooms}
            create={() => open('create')}
            join={() => open('join')}
            enter={(id) => go('/room/' + id)}
          />
        )}
      </div>
      <footer className="wrap">
        <span className="brand">
          <BrandLogo />
        </span>
        <span lang="en">Communication Without Barriers</span>
      </footer>
      {(modal === 'create' || modal === 'join') && (
        <Dialog title={modal === 'create' ? 'Xona yaratish' : 'Xonaga qo‘shilish'} close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enter();
            }}
          >
            {modal === 'create' ? (
              <label>
                Xona nomi
                <input
                  required
                  autoFocus
                  maxLength={64}
                  value={title}
                  placeholder="Masalan, Oilaviy suhbat"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
            ) : (
              <label>
                Taklif havolasi yoki kod
                <input
                  required
                  autoFocus
                  spellCheck={false}
                  autoComplete="off"
                  value={invite}
                  onChange={(e) => setInvite(e.target.value)}
                />
              </label>
            )}
            {!guest && (
              <>
                <label>
                  Ismingiz
                  <input
                    required
                    autoComplete="off"
                    maxLength={48}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Suhbatda ko‘rinadigan ism"
                  />
                </label>
                <ModeSelect value={mode} change={setMode} />
                <p className="hint">
                  Profil 12 soatgacha, xona va xabarlar 4 soatgacha saqlanadi. Kamera, mikrofon va
                  nutqni qayta ishlashni o‘zingiz yoqasiz.
                </p>
                <label className="check">
                  <input
                    required
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  Ismim va xabarlarim shu muddatga saqlanishiga roziman.
                </label>
              </>
            )}
            {guest && (
              <p className="hint">
                {guest.name} sifatida kirasiz. Kamera va mikrofon o‘chiq bo‘ladi.
              </p>
            )}
            <ErrorText text={error} />
            <button className="primary" disabled={busy || !loaded}>
              {busy ? 'Kutilmoqda…' : modal === 'create' ? 'Xonani yaratish' : 'Xonaga kirish'}
              <ArrowRight />
            </button>
          </form>
        </Dialog>
      )}
      {modal === 'settings' && guest && (
        <Settings
          guest={guest}
          save={setGuest}
          close={close}
          erase={() => {
            setGuest(null);
            freshInvite.current = { id: '', invite: '' };
            go('/');
          }}
        />
      )}
      {modal === 'privacy' && (
        <Dialog title="Maxfiylik" close={close}>
          <p>
            Ismingiz va xabarlaringiz xonadagi ishtirokchilarga ko‘rinadi. Xona taklifini o‘zingiz
            ishongan odamlarga yuboring.
          </p>
          <p>
            Mehmon profili 12 soatgacha, xona 4 soatgacha yashaydi. Xona tugashi bilan suhbat tarixi
            o‘chiriladi. Profilingizni sozlamalardan oldinroq o‘chirishingiz mumkin.
          </p>
          <p>
            Server qo‘ng‘iroqlarni yozmaydi. Ovozdan subtitr olish va xabarni ovozli o‘qish uchun
            alohida rozilik berasiz. Ovoz xizmati yuborilgan bo‘laklarni xotirada qayta ishlaydi.
          </p>
          <button onClick={close}>Tushunarli</button>
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
