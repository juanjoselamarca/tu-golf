import Image from 'next/image'
import { HOME } from '@/content/home'
import PgaBroadcast from './PgaBroadcast'
import CTAButton from './CTAButton'
import { HOME_LINKS } from './links'

/**
 * Bloque 1 del home: qué es Golfers+ en una frase, un pantallazo real de la app
 * y el widget del PGA Tour. Server Component: solo el widget y los CTA hidratan.
 */
export default function Hero() {
  const h = HOME.hero
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-bg" aria-hidden="true" />
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 id="hero-title" className="display">{h.title}</h1>
          <p className="sub">{h.subtitle}</p>
          <div className="hcta">
            <CTAButton className="commit" href={HOME_LINKS.register} location="hero" target="register">
              {h.ctaPrimary}
            </CTAButton>
            <CTAButton className="ghost" href={HOME_LINKS.torneoEjemplo} location="hero" target="torneo_ejemplo">
              {h.ctaSecondary}
            </CTAButton>
          </div>
          <p className="trust">{h.trust}</p>
        </div>
        <figure className="shot hero-shot">
          <Image
            src="/home/app-marcador-neto.webp"
            alt={h.shotAlt}
            width={720}
            height={1062}
            preload
            sizes="(max-width: 860px) 300px, 360px"
          />
        </figure>
        {/* Se auto-oculta si el feed del PGA cae o no hay torneo: el hero queda completo sin él. */}
        <div className="pgaslot">
          <PgaBroadcast />
        </div>
      </div>
    </section>
  )
}
