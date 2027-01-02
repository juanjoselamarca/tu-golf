'use client'

/**
 * Bloque 2 de la portada: el torneo de punta a punta. Tres pasos que avanzan con el scroll junto a un teléfono: crear el
 * torneo y la inscripción (capturas de la app, `e2e/captura-portada-organizar.spec.ts`) y la copa en vivo, que es la
 * pantalla de verdad y se puede tocar. Sin JavaScript se leen los tres pasos seguidos.
 */
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useRef, type ReactNode } from 'react'
import { HOME } from '@/content/home'
import type { FaseDeLaCopa } from '../demo/copa'
import type { Paso } from './guion'
import { useCerca } from './useCerca'
import { useGuion } from './useGuion'

const CopaEnElTelefono = dynamic(() => import('./CopaEnElTelefono'), { ssr: false })

const T = HOME.torneos
const INSCRITOS = [4, 5, 6, 7, 8]
const SIN_JS = `.home-mkt .relato{height:auto}.home-mkt .fijo{position:static;height:auto}.home-mkt .fijo .telefono{height:calc(var(--w)*844/390)}.home-mkt .pasos{display:grid;height:auto}.home-mkt .pasos li{position:static;opacity:1;color:var(--paper-mute)}`

/** Una captura de 390 × 844; las de una misma pantalla van encimadas y se ve una. */
function Captura({ archivo, alt, ver }: { archivo: string; alt: string; ver: boolean }) {
  return <Image className={ver ? 'captura ver' : 'captura'} src={`/home/organizar/${archivo}.webp`} alt={ver ? alt : ''} aria-hidden={!ver} width={780} height={1688} sizes="340px" />
}

export default function Organiza() {
  const relato = useRef<HTMLDivElement>(null)
  const { paso, cuadro, vez } = useGuion(relato)
  const cerca = useCerca(relato)
  // El cuadro es del paso a la vista; los otros dos quedan en el primero.
  const en = (p: Paso) => (p === paso ? cuadro : 0)
  const toque = en(0) === 1 ? 'toque match-play' : en(0) === 3 ? 'toque crear' : null
  const marco = (p: Paso, children: ReactNode) => (
    <div className={`pantalla${p === paso ? ' activa' : p < paso ? ' pasada' : ''}`} inert={p !== paso}>{children}</div>
  )
  return (
    <section className="torneos" aria-labelledby="torneos-title">
      <div className="wrap">
        <h2 id="torneos-title" className="display sec-title">{T.title}</h2>
        <p className="sec-sub">{T.subtitle}</p>
        <div className="relato" ref={relato}>
          <noscript><style>{SIN_JS}</style></noscript>
          <div className="fijo">
            <ol className="pasos">
              {T.steps.map((s, i) => (
                <li key={s.title} className={i === paso ? 'activo' : undefined}>
                  <span className="n" aria-hidden="true">{i + 1}</span>
                  <div><h3>{s.title}</h3><p>{s.desc}</p></div>
                </li>
              ))}
            </ol>
            <div className="telefono" data-theme="light">
              {marco(0, <div className={en(0) >= 2 ? 'lamina al-final' : 'lamina'}>
                <Captura archivo="formato-0" alt={T.formatoAlt} ver={en(0) < 2} />
                <Captura archivo="formato-1" alt={T.formatoAlt} ver={en(0) >= 2} />
                {toque && <span className={toque} aria-hidden="true" />}
              </div>)}
              {marco(1, <div className="lamina">{INSCRITOS.map((n, i) => <Captura key={n} archivo={`panel-${n}`} alt={T.panelAlt} ver={en(1) === i} />)}</div>)}
              {marco(2, cerca && <CopaEnElTelefono fase={en(2) as FaseDeLaCopa} vez={vez} />)}
            </div>
          </div>
        </div>
        <div className="extras">
          <div className="extra">
            <h3>{T.juegos.title} <span className="pronto">{T.juegos.pronto}</span></h3>
            <p>{T.juegos.desc}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
