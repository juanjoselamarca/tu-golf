'use client'

// src/app/organizador/nuevo/pasos/HojaVerEjemplo.tsx
//
// «Ver ejemplo» del paso 3 (diseño v4, mockup ver-ejemplo): una hoja «Así lo verán los jugadores» con el leaderboard
// REAL. No dibuja una miniatura propia: elige el componente con la misma función que el en vivo
// (`componenteDelLeaderboard`) y lo pinta con los datos de ejemplo (12 «Jugador N», `datos-de-ejemplo.ts`). Si el
// leaderboard cambia, el ejemplo cambia solo. Sin fetch ni escrituras.

import { botonDeOroStyle } from './estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { desempateParaGuardar } from '@/golf/torneo/desempate-del-torneo'
import type { TournamentConfig } from '@/lib/draft/types'
import { componenteDelLeaderboard, varianteDelBorrador } from '@/lib/torneo/componente-del-leaderboard'
import { copaDeEjemplo, equiposDeEjemplo, HOYOS_DEL_EJEMPLO, jugadoresDeEjemplo, llaveDeEjemplo, matchesDeEjemplo } from '@/lib/torneo/datos-de-ejemplo'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import IndividualLeaderboard from '@/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard'
import PadreHijoEnVivo from '@/app/torneo/[slug]/en-vivo/formats/PadreHijoEnVivo'
import CopaRyder from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import MatchPlayHeadToHead from '@/app/torneo/[slug]/en-vivo/formats/MatchPlayHeadToHead'
import LlaveDeMatchPlay from '@/app/torneo/[slug]/en-vivo/formats/llave/LlaveDeMatchPlay'
import { lineaDeLoElegido } from './variantes'
import { tablaPropiaDelBorrador } from '@/golf/formats/tabla-stableford'

type ConfigDelEjemplo = Pick<TournamentConfig, 'format' | 'modo' | 'categories' | 'stableford_config' | 'match_play_config' | 'desempate'>

export interface HojaVerEjemploProps {
  abierta: boolean
  onCerrar: () => void
  config: ConfigDelEjemplo
  /** «Puntos por hoyo: Propios» elegido aunque la tabla todavía sea la oficial. */
  puntosPropios?: boolean
}

export function HojaVerEjemplo({ abierta, onCerrar, config, puntosPropios }: HojaVerEjemploProps) {
  return (
    <BottomSheet
      abierto={abierta}
      onCerrar={onCerrar}
      etiqueta="Así lo verán los jugadores"
      // «Listo» siempre a la vista, aunque el leaderboard sea largo.
      pie={<button type="button" onClick={onCerrar} style={botonDeOroStyle(true, false)}>Listo</button>}
    >
      <div style={cabezaStyle}>
        <h2 style={tituloStyle}>Así lo verán los jugadores</h2>
        <span style={etiquetaEjemploStyle}>ejemplo</span>
      </div>
      <p style={lineaStyle}>{lineaDeLoElegido(config, puntosPropios)}</p>
      {/* `inert`: es una muestra; nada adentro se toca ni recibe foco (seguir, abrir un match, ir al panel). */}
      {/* La caja scrollea a lo ancho (afuera de lo `inert`, que no se deja tocar): una tabla que no cabe a 390 px se
          ve entera deslizando, como en el en vivo, en vez de quedar cortada. */}
      <div style={cajaStyle}>
        <div data-testid="ejemplo-leaderboard" inert style={{ width: 'fit-content', minWidth: '100%' }}>
          <LeaderboardDeEjemplo config={config} />
        </div>
      </div>
    </BottomSheet>
  )
}

/** El componente que el en vivo pinta para este formato y variante, con los datos de ejemplo. */
export function LeaderboardDeEjemplo({ config }: { config: ConfigDelEjemplo }) {
  const format = config.format || 'stroke_play'
  const modo = config.modo ?? 'gross'
  const desempate = desempateParaGuardar(config) ?? 'empate'
  // La misma variante con que el en vivo va a leer el torneo que sale de este borrador.
  switch (componenteDelLeaderboard(format, varianteDelBorrador(config))) {
    case 'individual': {
      const f = format === 'stableford' ? 'stableford' : 'stroke_play'
      // Con puntos propios el ejemplo cuenta con la tabla del borrador, como el motor contará el torneo publicado.
      const tabla = f === 'stableford' ? tablaPropiaDelBorrador(config) ?? undefined : undefined
      return <IndividualLeaderboard players={jugadoresDeEjemplo(f, modo, desempate, tabla)} format={f} modo={modo} holeCount={HOYOS_DEL_EJEMPLO} />
    }
    case 'equipos': {
      const f = format === 'scramble' || format === 'foursome' ? format : 'best_ball'
      const teams = equiposDeEjemplo(f, modo, desempate)
      return <PadreHijoEnVivo teams={teams} competencia={teams} holeCount={HOYOS_DEL_EJEMPLO} formato={format} delEvento={false} cerrado />
    }
    case 'copa': {
      const cats = config.categories ?? []
      const equipos = esCopaPorEquipos(format, cats)
        ? ([nombreDeEquipo(cats[0]?.name, 1), nombreDeEquipo(cats[1]?.name, 2)] as const)
        : null
      // Las tiras de la copa son tarjetas propias: en el en vivo quedan a 16 px del borde de la página; acá, con un
      // margen igual, en vez de tocar el borde de la caja (las tablas sí van de borde a borde, como en la página).
      return (
        <div style={{ padding: 12 }}>
          <CopaRyder copa={copaDeEjemplo(modo, equipos)} audiencia="player" cerrada={false} />
        </div>
      )
    }
    case 'uno_contra_uno':
      return <MatchPlayHeadToHead matches={matchesDeEjemplo(modo)} />
    case 'llave':
      // Como el en vivo (`LiveView`): la llave como queda al iniciar (`llaveDeEjemplo`, armada con `armarLlave`). Con las
      // llaves apagadas no se llega acá.
      return (
        <div style={{ padding: 12 }}>
          <LlaveDeMatchPlay llave={llaveDeEjemplo()} />
        </div>
      )
  }
}

/** El nombre que escribió el organizador; mientras no escribe, «Equipo 1» / «Equipo 2» (como el placeholder). */
function nombreDeEquipo(nombre: string | undefined, n: number): string {
  return nombre?.trim() || `Equipo ${n}`
}

const cabezaStyle: React.CSSProperties = { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }

const tituloStyle: React.CSSProperties = { margin: 0, fontSize: 22, fontWeight: 600, lineHeight: 1.25, color: 'var(--text)' }

const etiquetaEjemploStyle: React.CSSProperties = {
  flex: 'none',
  marginTop: 4,
  padding: '2px 8px',
  borderRadius: 6,
  border: '1px solid var(--border-md)',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--text-2)',
}

const lineaStyle: React.CSSProperties = { margin: '4px 0 16px', fontSize: 15, color: 'var(--text-2)' }

const cajaStyle: React.CSSProperties = {
  borderRadius: 14,
  border: '1px solid var(--border-md)',
  background: 'var(--bg)',
  // Sin relleno (mockup: `.sheet .pb{padding:0}`): el leaderboard real usa todo el ancho que tendría en la página.
  padding: 0,
  overflowX: 'auto',
  overflowY: 'hidden',
}

