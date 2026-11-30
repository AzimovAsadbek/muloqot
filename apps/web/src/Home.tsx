import {
  ArrowDownLeft,
  ArrowRight,
  AudioLines,
  Captions,
  Link2,
  MessageCircle,
  MessagesSquare,
  Plus,
  Video,
} from 'lucide-react';
import type { Guest, RoomSummary } from '@muloqot/contracts';

export function Home({
  guest,
  rooms,
  create,
  join,
  enter,
}: {
  guest: Guest | null;
  rooms: RoomSummary[];
  create: () => void;
  join: () => void;
  enter: (id: string) => void;
}) {
  return (
    <main id="main" className="home">
      <section className="hero">
        <div className="hero-copy">
          <h1 tabIndex={-1}>
            Muloqot qilish uchun <em>bir xil tilda gapirish shart emas.</em>
          </h1>
          <p>
            Bitta xonada imo-ishora, ovoz va matn orqali suhbatlashing. Erkin imo-ishorani o‘zbekcha
            nutqqa va nutqni imo-ishoraga avtomatik tarjima qilish ustida ishlayapmiz.
          </p>
          <div className="actions">
            <button className="primary" onClick={create}>
              <Plus />
              Suhbatni boshlash
            </button>
            <a className="how-link" href="#imkoniyatlar">
              Qanday ishlaydi?
            </a>
            <button onClick={join}>
              <Link2 />
              Xonaga qo‘shilish
            </button>
          </div>
          <span className="small-note">
            <span className="dot" />
            2–5 kishi uchun shaxsiy xona
          </span>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-grid" />
          <div className="bubble word">
            Salom!
            <i />
          </div>
          <div className="bubble sound">
            {[12, 24, 43, 29, 58, 37, 20, 45, 30, 13].map((v, i) => (
              <i key={i} className={'bar bar-' + v} />
            ))}
          </div>
          <div className="bubble caption">
            <Captions strokeWidth={1.6} />
          </div>
          <span className="art-star">✳</span>
        </div>
      </section>
      {guest && (
        <section className="rooms">
          <div className="section-title">
            <h2>Suhbatlarim</h2>
            <span>{rooms.length} ta xona</span>
          </div>
          {rooms.length ? (
            <div className="room-list">
              {rooms.map((r) => (
                <button key={r.id} onClick={() => enter(r.id)}>
                  <MessagesSquare />
                  <span>
                    <strong>{r.title}</strong>
                    <small>
                      {r.count} kishi · {r.ownerId === guest.id ? 'Siz yaratgansiz' : 'Siz a’zosiz'}
                    </small>
                  </span>
                  <ArrowRight />
                </button>
              ))}
            </div>
          ) : (
            <p className="muted">
              Xona yarating yoki taklif havolasi orqali qo‘shiling. Faol suhbatlaringiz shu yerda
              ko‘rinadi.
            </p>
          )}
        </section>
      )}
      <section className="ways" id="imkoniyatlar">
        <div className="section-title">
          <h2 tabIndex={-1}>Suhbat qanday ishlaydi?</h2>
          <ArrowDownLeft aria-hidden="true" />
        </div>
        <div className="ways-grid">
          <article>
            <span className="feature-icon mint">
              <MessageCircle />
            </span>
            <h3>Matn va tezkor iboralar</h3>
            <p>Fikringizni yozing yoki tayyor iborani tanlab, o‘zingizga moslab yuboring.</p>
          </article>
          <article>
            <span className="feature-icon peach">
              <AudioLines />
            </span>
            <h3>Ovoz va subtitrlar</h3>
            <p>
              O‘zbekcha nutqni matnga aylantiring yoki kelgan xabarlarni ovozli tinglang. Buning
              uchun nutq xizmati yoqilgan bo‘lishi kerak.
            </p>
          </article>
          <article>
            <span className="feature-icon lilac">
              <Video />
            </span>
            <h3>Imo-ishorali videoaloqa</h3>
            <p>
              Kamerani ochib yuz ifodasi va qo‘l harakatlarini ko‘rsating. Kadr to‘liq ko‘rinadi.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
