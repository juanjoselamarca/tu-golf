import Image from 'next/image'
import { HOME } from '@/content/home'
import CTAButton from './CTAButton'
import { HOME_LINKS } from './links'

/** Bloque 3: lo que queda entre torneos, y el cierre con la única acción principal. */
export default function TuGolf() {
  const g = HOME.tuGolf
  return (
    <section className="tugolf" aria-labelledby="tugolf-title">
      <div className="wrap">
        <h2 id="tugolf-title" className="display sec-title">{g.title}</h2>
        <ul className="rows">
          {g.items.map((it) => (
            <li key={it.title}>
              <h3>{it.title}</h3>
              <p>{it.desc}</p>
            </li>
          ))}
        </ul>
        <div className="ia">
          <h3>{g.ia.title} <span className="pronto">{g.ia.pronto}</span></h3>
          <p>{g.ia.desc}</p>
        </div>
        <div className="close">
          {/* Fondo: fairway y lago de un major (Unsplash). La capa navy asegura el contraste del texto. */}
          <Image className="close-bg" src="/home/tour/cierre.webp" alt="" fill sizes="(max-width: 860px) 100vw, 1100px" />
          <p className="display close-title">{g.closeTitle}</p>
          {/* Con sesión, Mi Golf en vez de crear cuenta (SesionDelInicio marca `<html data-sesion>`). */}
          <CTAButton className="commit solo-anonimo" href={HOME_LINKS.register} location="cierre" target="register">
            {g.cta}
          </CTAButton>
          <CTAButton className="commit solo-con-sesion" href={HOME_LINKS.miGolf} location="cierre" target="mi_golf">
            {g.ctaConSesion}
          </CTAButton>
          <p className="trust solo-anonimo">{g.closeNote}</p>
        </div>
      </div>
    </section>
  )
}
