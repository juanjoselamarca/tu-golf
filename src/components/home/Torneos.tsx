import Image from 'next/image'
import { HOME } from '@/content/home'

/** Los tres pantallazos son la pantalla completa de un celular de 390x844, a 720x1558: mismo marco, misma altura. */
const SHOTS = {
  crear: '/home/paso-crear.webp',
  anotar: '/home/paso-anotar.webp',
  copa: '/home/paso-copa.webp',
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
            return (
              <li key={s.shot} className="step">
                <figure className="shot">
                  <Image src={SHOTS[s.shot]} alt={s.alt} width={720} height={1558} sizes="(max-width: 860px) 280px, 300px" />
                </figure>
                <h3><span className="n" aria-hidden="true">{i + 1}</span>{s.title}</h3>
                <p>{s.desc}</p>
              </li>
            )
          })}
        </ol>
        <p className="formats">{t.formats}</p>
        <ul className="fotos">
          {t.fotos.map((f) => (
            <li key={f.src}>
              <Image src={f.src} alt={f.alt} width={720} height={900} sizes="(max-width: 860px) 33vw, 360px" />
            </li>
          ))}
        </ul>
        <div className="extras">
          <div className="extra">
            <h3>{t.campeonatos.title}</h3>
            <p>{t.campeonatos.desc}</p>
          </div>
          <div className="extra">
            <h3>{t.juegos.title} <span className="pronto">{t.juegos.pronto}</span></h3>
            <p>{t.juegos.desc}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
