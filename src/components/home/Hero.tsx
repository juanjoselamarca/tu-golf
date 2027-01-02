import { HOME } from '@/content/home'
import PgaBroadcast from './PgaBroadcast'
import CTAButton from './CTAButton'
import HoyJuegas from './HoyJuegas'
import DemoDel18 from './demo/DemoDel18'
import { JugarEl18 } from './demo/JugarEl18'
import { HOME_LINKS } from './links'

/**
 * Bloque 1 del home: qué es Golfers+ en una frase, la app en un teléfono que se puede jugar (el 18 de un torneo) y el
 * widget del PGA Tour. Server Component: hidratan la demo, el widget y los CTA.
 */
export default function Hero() {
  const h = HOME.hero
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-bg" aria-hidden="true" />
      <div className="wrap hero-grid">
        <div className="hero-copy">
          {/* Solo con sesión y un torneo hoy; si no, no pinta nada. */}
          <HoyJuegas />
          <h1 id="hero-title" className="display">{h.title}</h1>
          <p className="sub">{h.subtitle}</p>
          <div className="hcta">
            {/* Con sesión no se ofrece crear cuenta: lo decide `<html data-sesion>` (SesionDelInicio), sin salto. */}
            <JugarEl18 className="commit solo-anonimo">{h.ctaJugar}</JugarEl18>
            <CTAButton className="ghost solo-anonimo" href={HOME_LINKS.register} location="hero" target="register">
              {h.ctaPrimary}
            </CTAButton>
            <CTAButton className="commit solo-con-sesion" href={HOME_LINKS.miGolf} location="hero" target="mi_golf">
              {h.ctaConSesion}
            </CTAButton>
            <JugarEl18 className="ghost solo-con-sesion">{h.ctaJugar}</JugarEl18>
          </div>
          <p className="trust solo-anonimo">{h.trust}</p>
        </div>
        <DemoDel18 />
        {/* Se auto-oculta si el feed del PGA cae o no hay torneo: el hero queda completo sin él. */}
        <div className="pgaslot">
          <PgaBroadcast />
        </div>
      </div>
    </section>
  )
}
