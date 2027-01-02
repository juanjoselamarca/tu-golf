'use client'

import { tituloDeGrupoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { ChevronRight } from '@/components/icons'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { botonDeTextoStyle } from '../pantalla/Seccion'
import { BotonDeSumar } from './BotonDeSumar'
import { HojaDeEquipos } from './HojaDeEquipos'
import { HojaDelHcpDelEquipo } from './HojaDelHcpDelEquipo'
import { ListaDelPaso2, RotuloDelHcp } from './ListaDelPaso2'

interface Props {
  nueva: NuevaRonda
  nav: Navegacion
  paso2: PasoDeJugadores
  nombreDelTee: (tee: string | null, genero: string | null) => string | null
  onAbrirFicha: (id: string) => void
  onAgregar: () => void
}

/** Scramble, Best Ball y Foursome con jugadores: los equipos ya armados, lo que les falta y cómo cambiarlos. */
export function EquiposDelPaso2({ nueva, nav, paso2, nombreDelTee, onAbrirFicha, onAgregar }: Props) {
  const { porEquipos, agregar } = paso2
  const { equipos } = porEquipos
  const neto = nueva.form.modo === 'neto'
  const completos = equipos.every(e => e.huecos === 0)
  const abrirHcp = (i: number) => { porEquipos.elegirHoja(i); nav.abrirHoja('hcp-del-equipo') }

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {equipos.map((e, i) => (
          <section key={i} aria-labelledby={`equipo-${i}`}>
            {neto && i === 0 && <RotuloDelHcp />}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 44 }}>
              <h2 id={`equipo-${i}`} style={{ ...tituloDeGrupoStyle, minWidth: 0, overflowWrap: 'anywhere' }}>{e.nombre}</h2>
              {e.hcp && (
                <button
                  type="button"
                  onClick={() => abrirHcp(i)}
                  style={{
                    appearance: 'none', minHeight: 44, padding: 0, border: 0, background: 'transparent', color: 'var(--text-2)', cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'inherit', fontSize: FONT_SIZE.small, fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  HCP del equipo
                  <b style={{ fontSize: FONT_SIZE.h2, color: 'var(--text)' }}>{formatearHandicap(e.hcp.hcp)}</b>
                  <span style={{ width: 20, display: 'grid', placeItems: 'center' }}><ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></span>
                </button>
              )}
            </div>
            <ListaDelPaso2
              etiqueta={e.nombre}
              jugadores={e.jugadores}
              huecos={e.huecos}
              neto={neto}
              hayTees={nueva.tees.length > 0}
              nombreDelTee={nombreDelTee}
              onAbrir={onAbrirFicha}
              onAgregar={onAgregar}
            />
          </section>
        ))}
      </div>

      {completos && equipos.length === 1 && (
        <p style={{ margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>Juega contra el par. Con un rival hay ganador.</p>
      )}
      {completos && agregar.cupo > 0 && <BotonDeSumar texto="Agregar jugador" onSumar={onAgregar} />}
      {completos && porEquipos.puedeAgregarRival && <BotonDeSumar texto="Agregar equipo rival" onSumar={nueva.agregarEquipo} />}
      {(completos || equipos.length > 1) && (
        <button type="button" onClick={() => nav.abrirHoja('equipos')} style={{ ...botonDeTextoStyle, alignSelf: 'center', marginTop: -8 }}>Cambiar equipos</button>
      )}

      <HojaDeEquipos nueva={nueva} nav={nav} reparto={porEquipos.reparto} />
      <HojaDelHcpDelEquipo formato={nueva.form.formato} equipo={porEquipos.enHoja} nav={nav} />
    </>
  )
}
