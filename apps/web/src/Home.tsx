import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Captions,
  Hand,
  Link2,
  LockKeyhole,
  MessageCircle,
  MessagesSquare,
  Plus,
  UsersRound,
  Video,
} from 'lucide-react';
import type { Guest, RoomSummary } from '@muloqot/contracts';
import { useLocale } from './locale';

const modes = [
  {
    icon: Hand,
    tone: 'sign',
    name: 'Imo-ishorali videoaloqa',
    description:
      'Yuz ifodasi va qo‘l harakatlarini to‘liq ko‘rish uchun kamera orqali suhbatlashing.',
  },
  {
    icon: AudioLines,
    tone: 'voice',
    name: 'Ovoz va subtitrlar',
    description:
      'Nutq xizmati yoqilganda o‘zbekcha nutqni yozuvga aylantiring yoki xabarlarni ovozli tinglang.',
  },
  {
    icon: MessageCircle,
    tone: 'text',
    name: 'Matn va tezkor iboralar',
    description:
      'Xabar yozing yoki tayyor iborani tanlang. Kerakli iboralarni o‘zingiz ham qo‘sha olasiz.',
  },
] as const;

function ConversationPreview() {
  const { t } = useLocale();
  return (
    <figure className="call-preview">
      <figcaption className="preview-heading">
        <span>
          <Video aria-hidden="true" />
          {t('Xona ko‘rinishi')}
        </span>
        <span className="preview-label">{t('Namuna')}</span>
      </figcaption>
      <img
        className="preview-photo"
        src="/media/conversation-1120.webp"
        srcSet="/media/conversation-560.webp 560w, /media/conversation-1120.webp 1120w"
        sizes="(max-width: 759px) 92vw, (max-width: 1400px) 46vw, 595px"
        width={1120}
        height={840}
        fetchPriority="high"
        alt={t('Suhbat oynasi namunasida ayol qo‘lini ko‘tarib salomlashmoqda.')}
      />
      <div className="preview-caption">
        <span className="preview-caption-icon">
          <Captions aria-hidden="true" />
        </span>
        <div>
          <span>{t('Yozilgan xabar')}</span>
          <strong>{t('Salom, hammaga!')}</strong>
        </div>
      </div>
    </figure>
  );
}

function Methods() {
  const { t } = useLocale();
  return (
    <section className="methods" id="imkoniyatlar" aria-labelledby="methods-title">
      <div className="section-intro">
        <h2 id="methods-title" tabIndex={-1}>
          {t('Suhbat qanday ishlaydi?')}
        </h2>
        <p>{t('Bir xonada uch xil muloqot usuli. Suhbat davomida ular orasida erkin o‘ting.')}</p>
      </div>
      <div className="method-list">
        {modes.map(({ icon: Icon, tone, name, description }) => (
          <article className={'method method-' + tone} key={tone}>
            <span className="method-icon">
              <Icon aria-hidden="true" />
            </span>
            <div>
              <h3>{t(name)}</h3>
              <p>{t(description)}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Home({
  guest,
  rooms,
  create,
  nearby,
  join,
  enter,
  privacy,
}: {
  guest: Guest | null;
  rooms: RoomSummary[];
  create: () => void;
  nearby: () => void;
  join: () => void;
  enter: (id: string) => void;
  privacy: () => void;
}) {
  const { t } = useLocale();
  const [before, after] = t('Muloqot qilish uchun {accent} gapirish shart emas.').split('{accent}');
  const accent = t('bir xil tilda');
  return (
    <main id="main" className={guest ? 'home dashboard' : 'home'}>
      {guest ? (
        <section className="dashboard-rooms" aria-labelledby="dashboard-title">
          <div className="dashboard-heading">
            <div>
              <p className="overline">
                <UsersRound aria-hidden="true" />
                {t('Shaxsiy maydon')}
              </p>
              <h1 id="dashboard-title" tabIndex={-1}>
                {t('Suhbatlarim')}
              </h1>
              <p>{t('Mavjud xonani oching yoki yangi suhbat boshlang.')}</p>
            </div>
            <div className="actions">
              <button className="primary" onClick={create}>
                <Plus />
                {t('Suhbatni boshlash')}
              </button>
              <button onClick={nearby}>
                <UsersRound />
                {t('Yonma-yon suhbat')}
              </button>
              <button onClick={join}>
                <Link2 />
                {t('Taklif bilan kirish')}
              </button>
            </div>
          </div>
          {rooms.length ? (
            <ul className="room-list">
              {rooms.map((r) => (
                <li key={r.id}>
                  <button onClick={() => enter(r.id)}>
                    <span className="room-symbol">
                      <MessagesSquare />
                    </span>
                    <span className="room-summary">
                      <strong>{r.title}</strong>
                      <small>
                        {t('Ishtirokchilar soni: {count}', { count: r.count })} ·{' '}
                        {t(r.ownerId === guest.id ? 'Siz yaratgansiz' : 'Siz a’zosiz')}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rooms-empty">
              <MessagesSquare aria-hidden="true" />
              <div>
                <h2>{t('Faol xonalar hozircha yo‘q')}</h2>
                <p>{t('Xona yarating yoki suhbatdoshingiz yuborgan taklif havolasini oching.')}</p>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="hero" aria-labelledby="welcome-title">
          <div className="hero-copy">
            <p className="overline hero-category">{t('Inklyuziv muloqot platformasi')}</p>
            <h1 id="welcome-title" tabIndex={-1} aria-label={before + accent + after}>
              {before}
              <em>{accent}</em>
              {after}
            </h1>
            <p className="hero-description">
              {t(
                'Imo-ishora, ovoz va matn bitta shaxsiy xonada. Har kim o‘ziga qulay usulda suhbatga qo‘shiladi.',
              )}
            </p>
            <div className="actions hero-actions">
              <button className="primary" onClick={create}>
                {t('Suhbatni boshlash')}
                <ArrowRight />
              </button>
              <button onClick={nearby}>
                <UsersRound />
                {t('Yonma-yon suhbat')}
              </button>
              <a className="button secondary" href="#imkoniyatlar">
                {t('Qanday ishlaydi?')}
                <ArrowDown />
              </a>
            </div>
            <div className="hero-facts">
              <span>
                <UsersRound />
                {t('2–5 kishi')}
              </span>
              <button className="fact-link" onClick={join}>
                <Link2 />
                {t('Taklif orqali kirish')}
              </button>
            </div>
          </div>
          <ConversationPreview />
        </section>
      )}
      <Methods />
      <section className="privacy-strip" aria-labelledby="home-privacy">
        <span className="privacy-icon">
          <LockKeyhole aria-hidden="true" />
        </span>
        <div>
          <h2 id="home-privacy">{t('Suhbat sizning nazoratingizda')}</h2>
          <p>
            {t('Kamera va mikrofonni o‘zingiz yoqasiz. Xona yakunlanganda xabarlar o‘chiriladi.')}
          </p>
        </div>
        <button className="text-button" onClick={privacy}>
          {t('Maxfiylik haqida')}
          <ArrowUpRight />
        </button>
      </section>
    </main>
  );
}
