import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Link2, LockKeyhole, Menu, Settings2, X } from 'lucide-react';
import type { Capabilities, CommunicationMode, Guest, RoomSummary } from '@muloqot/contracts';
import { api, explain, inviteCode } from './api';
import { Dialog, ErrorText } from './Dialog';
import { InPerson } from './InPerson';
import { Home } from './Home';
import { Room } from './Room';
import { Settings } from './Settings';
import { ModeSelect } from './CommunicationMode';
import { BrandLogo, BrandMark, LanguageSelect } from './Brand';
import { LocaleProvider, useLocale } from './locale';
import './style.css';

const invited = location.pathname === '/join' ? inviteCode(location.href) : '';
if (location.pathname === '/join' && location.hash) history.replaceState(null, '', '/join');
const missing: Capabilities = { calls: false, transcription: false, synthesis: false };

function App() {
  const { t } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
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
    if (path !== '/yonma-yon') void session();
  }, [path === '/yonma-yon']);
  useEffect(() => {
    if (path === '/yonma-yon') return;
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
    setMenuOpen(false);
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
  if (path === '/yonma-yon') return <InPerson home={() => go('/')} />;
  return (
    <>
      <a className="skip" href="#main">
        {t('Asosiy mazmunga o‘tish')}
      </a>
      <header
        className="site-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuToggle.current?.focus();
          }
        }}
      >
        <div className="wrap header-inner">
          <a
            className="brand"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              go('/');
            }}
            aria-label={t('Imkon AI bosh sahifasi')}
          >
            <BrandLogo />
          </a>
          <LanguageSelect />
          <button
            className="menu-toggle icon"
            ref={menuToggle}
            aria-label={t('Menyu')}
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
          <nav
            id="main-navigation"
            className={'site-nav' + (menuOpen ? ' expanded' : '')}
            aria-label={t('Asosiy menyu')}
          >
            {!roomMatch && (
              <a className="nav-link" href="#imkoniyatlar" onClick={() => setMenuOpen(false)}>
                {t('Imkoniyatlar')}
              </a>
            )}
            <button className="plain" onClick={() => open('privacy')}>
              <LockKeyhole />
              {t('Maxfiylik')}
            </button>
            {guest ? (
              <button
                className="profile"
                aria-label={t('Shaxsiy sozlamalar: {name}', { name: guest.name })}
                onClick={() => open('settings')}
              >
                <Settings2 />
                <span>{guest.name}</span>
              </button>
            ) : (
              <button className="nav-join" onClick={() => open('join')}>
                <Link2 />
                {t('Xonaga qo‘shilish')}
              </button>
            )}
          </nav>
        </div>
      </header>
      <div className={roomMatch ? 'workspace-shell' : 'landing-shell'}>
        <div className="wrap">
          {pageError && (
            <div className="page-error">
              <ErrorText text={pageError} />
              <button onClick={() => void session()}>{t('Qayta urinish')}</button>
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
                <BrandMark size={52} />
                <h1>{t('Suhbat xonasi')}</h1>
                {loaded ? (
                  <>
                    <p>{t('Bu xonaga kirish uchun taklif havolasi kerak.')}</p>
                    <button onClick={() => open('join')}>{t('Taklif orqali kirish')}</button>
                  </>
                ) : (
                  <p role="status">{t('Yuklanmoqda…')}</p>
                )}
              </main>
            )
          ) : (
            <Home
              nearby={() => go('/yonma-yon')}
              guest={guest}
              rooms={rooms}
              create={() => open('create')}
              join={() => open('join')}
              enter={(id) => go('/room/' + id)}
              privacy={() => open('privacy')}
            />
          )}
        </div>
      </div>
      <footer className="site-footer">
        <div className="wrap footer-inner">
          <a
            className="brand"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              go('/');
            }}
            aria-label={t('Bosh sahifaga qaytish')}
          >
            <BrandLogo />
          </a>
          <span className="footer-motto">{t('To‘siqlarsiz muloqot')}</span>
          <button className="footer-link" onClick={() => open('privacy')}>
            <LockKeyhole />
            {t('Maxfiylik qoidalari')}
          </button>
        </div>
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
                {t('Xona nomi')}
                <input
                  required
                  autoFocus
                  maxLength={64}
                  value={title}
                  placeholder={t('Masalan, Oilaviy suhbat')}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
            ) : (
              <label>
                {t('Taklif havolasi yoki kod')}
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
                  {t('Ismingiz')}
                  <input
                    required
                    autoComplete="off"
                    maxLength={48}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('Suhbatda ko‘rinadigan ism')}
                  />
                </label>
                <ModeSelect value={mode} change={setMode} />
                <p className="hint">
                  {t(
                    'Profil 12 soatgacha, xona va xabarlar 4 soatgacha saqlanadi. Kamera, mikrofon va nutqni qayta ishlashni o‘zingiz yoqasiz.',
                  )}
                </p>
                <label className="check">
                  <input
                    required
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  {t('Ismim va xabarlarim shu muddatga saqlanishiga roziman.')}
                </label>
              </>
            )}
            {guest && (
              <p className="hint">
                {t('{name} sifatida kirasiz. Kamera va mikrofon o‘chiq bo‘ladi.', {
                  name: guest.name,
                })}
              </p>
            )}
            <ErrorText text={error} />
            <button className="primary" disabled={busy || !loaded}>
              {busy
                ? t('Kutilmoqda…')
                : modal === 'create'
                  ? t('Xonani yaratish')
                  : t('Xonaga kirish')}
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
            {t(
              'Ismingiz va xabarlaringiz xonadagi ishtirokchilarga ko‘rinadi. Xona taklifini o‘zingiz ishongan odamlarga yuboring.',
            )}
          </p>
          <p>
            {t(
              'Mehmon profili 12 soatgacha, xona 4 soatgacha yashaydi. Xona tugashi bilan suhbat tarixi o‘chiriladi. Profilingizni sozlamalardan oldinroq o‘chirishingiz mumkin.',
            )}
          </p>
          <p>
            {t(
              'Server qo‘ng‘iroqlarni yozmaydi. Ovozdan subtitr olish va xabarni ovozli o‘qish uchun alohida rozilik berasiz. Ovoz xizmati yuborilgan bo‘laklarni xotirada qayta ishlaydi.',
            )}
          </p>
          <button onClick={close}>{t('Tushunarli')}</button>
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <LocaleProvider>
    <App />
  </LocaleProvider>,
);
