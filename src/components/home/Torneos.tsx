import Image from 'next/image'
import { HOME } from '@/content/home'
import CTAButton from './CTAButton'
import { HOME_LINKS } from './links'

/** Medidas reales de cada pantallazo en /public/home (ancho 720). */
const SHOTS = {
  crear: { src: '/home/app-crear.webp', height: 1311 },
  anotar: { src: '/home/app-anotar.webp', height: 1274 },
  podio: { src: '/home/app-podio.webp', height: 1122 },
} as const

/** Bloque 2: el torneo de punta a punta, en tres pasos con la pantalla real de cada uno. */
export default function Torneos() {
  const t = HOME.torneos
  return (
    <section className="torneos" aria-labelledby="torneos-title">
      <div className="wrap">
        <h2 id="torneos-title" className="display sec-title">{t.title}</h2>
        <p className="sec-sub">{t.subtitle}</p>
        <ol className="steps">
          {t.steps.map((s, i) => {
            const shot = SHOTS[s.shot]
            return (
              <li key={s.shot} className="step">
                <figure className="shot">
                  <Image src={shot.src} alt={s.alt} width={720} height={shot.height} sizes="(max-width: 860px) 280px, 300px" />
                </figure>
                <h3><span className="n" aria-hidden="true">{i + 1}</span>{s.title}</h3>
                <p>{s.desc}</p>
              </li>
            )
          })}
        </ol>
        <p className="formats">{t.formats}</p>
        <div className="caso">
          <Image className="caso-logos" src="/home/lb-open-logos.webp" alt={t.caso.logosAlt} width={420} height={218} sizes="210px" />
          <div className="caso-txt">
            <h3>{t.caso.title}</h3>
            <p>{t.caso.desc}</p>
            <CTAButton className="ghost" href={HOME_LINKS.lbOpen} location="torneos" target="lb_open">
              {t.caso.cta}
            </CTAButton>
          </div>
        </div>
      </div>
    </section>
  )
}
