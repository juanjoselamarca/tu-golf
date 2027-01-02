'use client'

/**
 * La demo del hero: a quien entra le queda el 18 de un torneo. Anota, finaliza, ve cómo queda la tabla, abre cualquier
 * tarjeta y se lleva la imagen del resultado. Son los componentes de la app con datos inventados (`partida.ts`): nada se
 * guarda ni sale del navegador. Siempre en claro, también con la app en oscuro: es un teléfono dentro de la página.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { ScorerHeader } from '@/app/ronda-libre/[codigo]/score/components/ScorerHeader'
import { MiniScorecardGrid } from '@/app/ronda-libre/[codigo]/score/components/MiniScorecardGrid'
import { HoleInfoRow } from '@/app/ronda-libre/[codigo]/score/components/HoleInfoRow'
import { ScoreDisplay } from '@/app/ronda-libre/[codigo]/score/components/ScoreDisplay'
import { HoleControlBar } from '@/app/ronda-libre/[codigo]/score/components/HoleControlBar'
import { ScorerNavBar } from '@/app/ronda-libre/[codigo]/score/components/ScorerNavBar'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'
import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { HOME } from '@/content/home'
import { movimientoReducido } from '@/hooks/en-vivo/useMovimientoReducido'
import CTAButton from '../CTAButton'
import { HOME_LINKS } from '../links'
import { cuenta, HOYOS, MI_HCP, NUMEROS, PAR_POR_HOYO, TU, ULTIMO, voz, type Pantalla } from './partida'
import { ANCLA_DE_LA_DEMO, alPedirJugar } from './pedido-de-jugar'
import { Tablero } from './Tablero'
import { useFilaALaVista } from './useFilaALaVista'
import { usePartidaDel18 } from './usePartidaDel18'

const D = HOME.demo
const ORDEN: Pantalla[] = ['tabla', 'anotar', 'imagen']
const SIN_FECHA = { date_start: null }
const nada = () => false
const SIN_LA_IMAGEN = { armando: D.armandoImagen, demora: D.demoraImagen, fallo: D.sinImagen }

type Partida = ReturnType<typeof usePartidaDel18>

export default function DemoDel18() {
  const telefono = useRef<HTMLDivElement>(null)
  const demo = useRef<HTMLDivElement>(null)
  const p = usePartidaDel18(telefono)
  const { pantalla, jugar } = p

  useEffect(() => alPedirJugar(() => {
    jugar()
    demo.current?.scrollIntoView({ block: 'start', behavior: movimientoReducido() ? 'auto' : 'smooth' })
  }), [jugar])
  // Tocaron «Jugar el 18» antes de hidratar: el link ya dejó la página acá.
  const alMontar = useRef(jugar)
  useEffect(() => { if (window.location.hash === `#${ANCLA_DE_LA_DEMO}`) alMontar.current() }, [])

  // La pantalla que se va queda `inert` y suelta el foco: pasa a la que llega, sin mover la página.
  const anterior = useRef(pantalla)
  useEffect(() => {
    if (anterior.current === pantalla) return
    anterior.current = pantalla
    telefono.current?.querySelector<HTMLElement>('.pantalla.activa')?.focus({ preventScroll: true })
  }, [pantalla])

  const marco = (id: Pantalla, children: ReactNode) => {
    const paso = ORDEN.indexOf(id) - ORDEN.indexOf(pantalla)
    return <div className={`pantalla${paso === 0 ? ' activa' : paso < 0 ? ' pasada' : ''}`} inert={paso !== 0} tabIndex={-1}>{children}</div>
  }

  return (
    <div className="demo" id={ANCLA_DE_LA_DEMO} ref={demo}>
      <p className="demo-voz" aria-live="polite">{voz(p)}</p>
      <div ref={telefono} className="telefono" data-theme="light" role="region" aria-label={D.region}>
        {marco('tabla', <LaTabla p={p} />)}
        {marco('anotar', <ElAnotador p={p} />)}
        {marco('imagen', <LaImagen p={p} />)}
      </div>
    </div>
  )
}

function LaTabla({ p }: { p: Partida }) {
  const rueda = useRef<HTMLDivElement>(null)
  const alAbrir = useFilaALaVista(rueda, 'tr, [data-testid="fila-del-resultado"]')
  useEffect(() => { if (p.pantalla === 'tabla') rueda.current?.scrollTo({ top: 0 }) }, [p.pantalla, p.cerrada])
  return (
    <>
      <div ref={rueda} className="tel-rueda" onClick={alAbrir}>
        <TorneoHeader name={D.torneo} format="stroke_play" modo="neto" torneo={{ status: p.cerrada ? 'closed' : 'in_progress', ...SIN_FECHA }} courseName={D.club} holeCount={ULTIMO} />
        <Tablero mios={p.mios} tigerTermino={p.tigerTermino} cerrada={p.cerrada} />
      </div>
      <div className="tel-pie">
        {p.cerrada
          ? <button type="button" className="tel-boton" onClick={() => p.setPantalla('imagen')}>{D.verImagen}</button>
          : <button type="button" className="tel-boton" disabled={p.finalizada} onClick={p.jugar}>{p.anotados[ULTIMO] == null ? D.anotar : D.volverATarjeta}</button>}
      </div>
    </>
  )
}

function ElAnotador({ p }: { p: Partida }) {
  const { hoyo, setHoyo, mios, marcar } = p
  const fila = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const caja = fila.current
    const casilla = caja?.querySelector<HTMLElement>(`[data-hoyo="${hoyo}"]`)
    if (caja && casilla) caja.scrollLeft = hoyo === ULTIMO ? caja.scrollWidth : casilla.offsetLeft - caja.clientWidth / 2
  }, [hoyo, p.pantalla])
  const { par, stroke_index, yardaje } = HOYOS[hoyo - 1]
  const { gross, neto, vsPar, jugados } = cuenta(mios, MI_HCP)
  const golpes = mios[hoyo] as number | undefined
  return (
    <>
      <ScorerHeader
        currentHole={hoyo} modoLabel="Stroke Play Neto" courseName={D.club} totalHoles={ULTIMO} holesPlayed={jugados} isMatchPlay={false}
        matchResult={null} activeIsPlayerA showStableford={false} showNet totalStableford={0} displayOverUnder={vsPar} hcpLabel={null}
        onExit={() => p.setPantalla('tabla')} theme={theme}
      />
      <MiniScorecardGrid
        totalHoles={ULTIMO} hoyos={NUMEROS} scores={{ [TU]: mios }} activeJugadorId={TU} parMap={PAR_POR_HOYO} currentHole={hoyo}
        setCurrentHole={setHoyo} modoJuego="neto" hasStrokeAdvantage={nada} totalGross={gross} totalNet={neto} showNet isStrokePlayNeto
        progressRowRef={fila} theme={theme}
      />
      <HoleInfoRow par={par} strokeIndex={stroke_index} yardaje={yardaje} showStrokes={false} strokesOnHole={0} accion={null} theme={theme} />
      <div className="tel-golpes">
        <ScoreDisplay
          score={golpes} par={par} scoreAnimating={p.numeroCambia} saveCheckVisible={false} showStrokeDots={false} strokesOnHole={0} showNet
          showStableford={false} isStrokePlayNeto currentNetDiff={null} currentStablefordPts={null} showStrokeIndexWarning={false}
          isAboveDoubleBogey={false} theme={theme}
        />
      </div>
      <HoleControlBar
        score={golpes} onDecrement={() => marcar((golpes ?? par) - 1)} onIncrement={() => marcar((golpes ?? par) + 1)}
        decrementBg={theme.buttonBg} decrementColor={theme.buttonText} decrementBorder={theme.buttonBorder}
      />
      <ScorerNavBar
        currentHoleIdx={hoyo - 1} isLastHole={hoyo === ULTIMO} canFinalize finalizando={false} descartando={false}
        onPrev={() => setHoyo(hoyo - 1)} onNext={() => setHoyo(hoyo + 1)} onFinalize={p.finalizar} theme={theme}
      />
    </>
  )
}

function LaImagen({ p }: { p: Partida }) {
  return (
    <>
      <div className="tel-imagen">
        {/* Un blob recién dibujado en el navegador: `next/image` no aporta nada. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.imagen.estado === 'lista' && <img src={p.imagen.url} alt={D.imagenAlt} />}
        {p.imagen.estado !== 'lista' && <p role="status">{SIN_LA_IMAGEN[p.imagen.estado]}</p>}
      </div>
      <div className="tel-pie">
        <button type="button" className="tel-boton suave" onClick={p.jugar}>{D.otraVez}</button>
        <CTAButton className="tel-boton solo-anonimo" href={HOME_LINKS.register} location="demo" target="register">{D.crear}</CTAButton>
        <CTAButton className="tel-boton solo-con-sesion" href={HOME_LINKS.miGolf} location="demo" target="mi_golf">{HOME.hero.ctaConSesion}</CTAButton>
      </div>
    </>
  )
}
