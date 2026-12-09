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
          <p className="pronto">{g.ia.pronto}</p>
          <h3>{g.ia.title}</h3>
          <p>{g.ia.desc}</p>
        </div>
        <div className="close">
          <p className="display close-title">{g.closeTitle}</p>
          <CTAButton className="commit" href={HOME_LINKS.register} location="cierre" target="register">
            {g.cta}
          </CTAButton>
          <p className="trust">{g.closeNote}</p>
        </div>
      </div>
    </section>
  )
}
