import Image from 'next/image'
import { HOME } from '@/content/home'

/** Franja entre el hero y los torneos: la foto de un torneo profesional y los logos de los grandes del golf. */
export default function TourPro() {
  const t = HOME.tour
  return (
    <section className="tour" aria-labelledby="tour-title">
      <div className="tour-photo">
        <Image src="/home/tour/campo-tour.webp" alt={t.photoAlt} fill sizes="100vw" />
      </div>
      <div className="wrap tour-body">
        <div className="tour-card">
          <h2 id="tour-title" className="display">{t.title}</h2>
          <p>{t.desc}</p>
        </div>
        <ul className="tour-logos">
          {t.logos.map((l) => (
            <li key={l.src}>
              <Image src={l.src} alt={l.alt} width={l.w} height={l.h} sizes="240px" unoptimized={l.src.endsWith('.svg')} />
            </li>
          ))}
        </ul>
        <p className="tour-aviso">{t.aviso}</p>
      </div>
    </section>
  )
}
