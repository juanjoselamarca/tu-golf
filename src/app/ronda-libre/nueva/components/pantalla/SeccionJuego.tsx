'use client'

import { useState, type ReactNode } from 'react'
import { FORMAT_META, type FormatoJuego, type ModoJuego } from '@/golf/core/rules'
import { LIMITES_SKINS, type ConfigSkins } from '@/golf/formats/skins'
import { LIMITES_JUEGO } from '@/golf/formats/personalizado'
import { jugadoresMinimos, maxRivales } from '@/golf/ronda-libre/plantilla-de-jugadores'
import type { TimbaDelFormulario } from '../../hooks/timba-del-formulario'
import { MARCA_PROXIMAMENTE } from '../juego/BannerDeJuego'
import { ArmarSkins } from '../skins/ArmarSkins'
import { BannerSkins } from '../skins/BannerSkins'
import { TITULO_SKINS } from '../skins/catalogo'
import { BannerTimba } from '../timba/BannerTimba'
import { TITULO_TIMBA } from '../timba/catalogo'
import { ElegirJuegoTimba } from '../timba/ElegirJuegoTimba'
import { OpcionesEnFila, type OpcionEnFila } from './OpcionesEnFila'
import { Seccion, botonDeTextoStyle } from './Seccion'

/** Lo que se elige en «Juego»: un formato del motor o uno de los juegos (Timba libre, Skins), que van sobre stroke play. */
export type EleccionDeJuego = FormatoJuego | 'timba' | 'skins'

/** A la vista siempre: lo que juega casi todo el mundo. */
export const JUEGOS_A_LA_VISTA: readonly FormatoJuego[] = ['stroke_play', 'match_play', 'scramble']
/** Detrás de «Más»: el resto de los formatos y los juegos. */
export const JUEGOS_EN_MAS: readonly EleccionDeJuego[] = ['stableford', 'best_ball', 'foursome', 'timba', 'skins']

/** «2 jug.», «1 a 4 jug.»: todos los botones llevan su segunda línea, también stroke play, y la fila queda pareja. */
function rotuloDeJugadores(min: number, max: number): string {
  return min === max ? `${min} jug.` : `${min} a ${max} jug.`
}

function nombreDe(e: EleccionDeJuego): string {
  if (e === 'timba') return TITULO_TIMBA
  if (e === 'skins') return TITULO_SKINS
  return FORMAT_META[e].label
}

interface Props {
  formato: FormatoJuego
  juego: 'timba' | 'skins' | null
  onFormato: (f: FormatoJuego) => void
  modo: ModoJuego
  holes: number
  timba: { puedeElegir: boolean; actual: TimbaDelFormulario | null; onElegir: () => void; onTimba: (t: TimbaDelFormulario) => void }
  skins: { puedeElegir: boolean; actual: ConfigSkins | null; onElegir: () => void; onSkins: (c: ConfigSkins) => void }
}

/**
 * Cómo se juega. A la vista, lo de casi todos (stroke play, match play, scramble) y «Más» con el resto en la misma
 * pantalla. Timba libre y Skins que todavía no están abiertos a todos se ven marcados «Próximamente»: tocarlos explica
 * el juego (no es una venta: ningún plan lo desbloquea). Elegido uno, su panel queda justo debajo.
 */
export function SeccionJuego({ formato, juego, onFormato, modo, holes, timba, skins }: Props) {
  const elegido: EleccionDeJuego = juego ?? formato
  const elegidoEnMas = JUEGOS_EN_MAS.includes(elegido)
  const [abierto, setAbierto] = useState(elegidoEnMas)
  const [banner, setBanner] = useState<'timba' | 'skins' | null>(null)

  const opcion = (e: EleccionDeJuego): OpcionEnFila<EleccionDeJuego> => {
    if (e === 'timba' || e === 'skins') {
      const puede = e === 'timba' ? timba.puedeElegir : skins.puedeElegir
      const { min, max } = e === 'timba' ? LIMITES_JUEGO.jugadores : { min: LIMITES_SKINS.jugadores.min, max: maxRivales('stroke_play') + 1 }
      return { valor: e, texto: nombreDe(e), detalle: puede ? rotuloDeJugadores(min, max) : MARCA_PROXIMAMENTE, deshabilitada: !puede }
    }
    return { valor: e, texto: nombreDe(e), detalle: rotuloDeJugadores(jugadoresMinimos(e), maxRivales(e) + 1) }
  }

  const elegir = (e: EleccionDeJuego) => {
    if (e === 'timba') timba.onElegir()
    else if (e === 'skins') skins.onElegir()
    else onFormato(e)
  }

  const fila = abierto
    ? JUEGOS_A_LA_VISTA.map(opcion)
    : [
        ...JUEGOS_A_LA_VISTA.map(opcion),
        // Cerrado con uno de «Más» elegido, el botón lo nombra: lo elegido nunca queda escondido.
        elegidoEnMas
          ? { ...opcion(elegido), valor: elegido, detalle: 'Más juegos' }
          : { valor: 'mas' as const, texto: 'Más', detalle: `${JUEGOS_EN_MAS.length} juegos` },
      ]

  return (
    <Seccion
      id="nueva-ronda-juego"
      titulo="Juego"
      accion={abierto ? (
        <button type="button" style={botonDeTextoStyle} onClick={() => setAbierto(false)}>Menos juegos</button>
      ) : undefined}
    >
      <OpcionesEnFila<EleccionDeJuego | 'mas'>
        tituloId="nueva-ronda-juego"
        opciones={fila}
        valor={elegido}
        onElegir={v => {
          if (v === 'mas' || (!abierto && elegidoEnMas && v === elegido)) setAbierto(true)
          else elegir(v)
        }}
      />
      {abierto && (
        <OpcionesEnFila<EleccionDeJuego>
          tituloId="nueva-ronda-juego"
          columnas={3}
          opciones={JUEGOS_EN_MAS.map(opcion)}
          valor={elegido}
          onElegir={elegir}
          onDeshabilitada={v => { if (v === 'timba' || v === 'skins') setBanner(v) }}
        />
      )}

      {timba.actual && (
        <PanelDelJuego onComoSeJuega={() => setBanner('timba')}>
          <ElegirJuegoTimba timba={timba.actual} onTimba={timba.onTimba} modo={modo} holes={holes} />
        </PanelDelJuego>
      )}
      {skins.actual && (
        <PanelDelJuego onComoSeJuega={() => setBanner('skins')}>
          <ArmarSkins skins={skins.actual} onSkins={skins.onSkins} modo={modo} holes={holes} />
        </PanelDelJuego>
      )}

      <BannerTimba abierto={banner === 'timba'} onCerrar={() => setBanner(null)} proximamente={!timba.puedeElegir} />
      <BannerSkins abierto={banner === 'skins'} onCerrar={() => setBanner(null)} proximamente={!skins.puedeElegir} />
    </Seccion>
  )
}

function PanelDelJuego({ children, onComoSeJuega }: { children: ReactNode; onComoSeJuega: () => void }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 4, padding: '12px 14px', borderRadius: 14,
      border: '1px solid var(--campo, var(--border-md))', background: 'var(--input-bg, var(--bg-surface))',
    }}>
      {children}
      <button type="button" onClick={onComoSeJuega} style={{ ...botonDeTextoStyle, alignSelf: 'flex-start', fontSize: 15 }}>
        ¿Cómo se juega?
      </button>
    </div>
  )
}
