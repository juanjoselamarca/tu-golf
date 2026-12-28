'use client'

// La tabla de inscritos (diseño v4 · pantalla 6): en una copa, un bloque por equipo con su cuadrado de color, su nombre
// y cuántos tiene; en cada bloque las columnas Tee · Índice · HCP alineadas (`subgrid` en cada fila). Fuera de una copa,
// un solo bloque sin cabeza de equipo. Abajo, «Confirmar los N sugeridos» guarda de un toque los tees que la app propuso.

import { Fragment } from 'react'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { ladoDeLaCategoria } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { Player } from '../types'
import { FilaDeInscrito, type ContextoDeFila } from './FilaDeInscrito'
import { FONT_SIZE } from '@/lib/font-size'

/** Ancla de la tabla: la fila «Tees y HCP» del panel lleva directo acá. */
export const ID_DE_LA_TABLA_DE_INSCRITOS = 'tabla-de-inscritos'

interface BloqueDeInscritos {
  clave: string
  /** null = sin cabeza (no es copa). */
  equipo: { nombre: string; lado: LadoDeCopa | null } | null
  jugadores: Player[]
}

/** En una copa: Equipo A, Equipo B y, si hay, los que todavía no tienen equipo. Fuera de ella, un bloque. */
export function bloquesDeInscritos(players: Player[], lados: ContextoDeFila['lados']): BloqueDeInscritos[] {
  if (!lados) return [{ clave: 'todos', equipo: null, jugadores: players }]
  const de = (l: LadoDeCopa | null) => players.filter((p) => ladoDeLaCategoria(p.category_id, lados) === l)
  const bloques: BloqueDeInscritos[] = (['A', 'B'] as const).map((l) => ({ clave: l, equipo: { nombre: lados[l].nombre, lado: l }, jugadores: de(l) }))
  const sinEquipo = de(null)
  if (sinEquipo.length > 0) bloques.push({ clave: 'sin', equipo: { nombre: 'Sin equipo', lado: null }, jugadores: sinEquipo })
  return bloques.filter((b) => b.jugadores.length > 0)
}

const rotulo = { fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontWeight: 400, padding: '12px 0 4px' } as const

function CabezaDelEquipo({ nombre, lado, cuantos }: { nombre: string; lado: LadoDeCopa | null; cuantos: number }) {
  const color = lado ? EQUIPO_DE_COPA[lado] : null
  return (
    <li role="row" style={{
      gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 8,
      borderBottom: `2px solid ${color?.relleno ?? 'var(--border-md)'}`,
    }}>
      <span role="rowheader" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: color?.texto ?? 'var(--text)' }}>
        {color && <span aria-hidden style={{ width: 14, height: 14, borderRadius: 3, flex: 'none', background: color.relleno }} />}
        <span style={{ overflowWrap: 'anywhere' }}>{nombre}</span>
      </span>
      <span role="cell" aria-label={`${cuantos} ${cuantos === 1 ? 'jugador' : 'jugadores'}`} style={{ fontSize: FONT_SIZE.body, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{cuantos}</span>
    </li>
  )
}

export function TablaDeInscritos({ visibles, players, contexto, etiqueta, vacio }: {
  visibles: Player[]
  /** Todos (también los que el buscador esconde): el botón confirma los sugeridos de todos. */
  players: Player[]
  contexto: ContextoDeFila
  /** id del título que nombra la tabla. */
  etiqueta: string
  /** Lo que se dice si el buscador no encontró a nadie. */
  vacio: string
}) {
  const c = contexto
  const whs = esModoHcpWhs(c.hcpCalcMode)
  const conTee = c.courseTees.length > 0
  const numeros = whs ? ['Índice', 'HCP'] : [presentacionHandicapInscrito(c.hcpCalcMode).rotulo]
  const columnas = ['minmax(0, 1fr)', ...(conTee ? ['max-content'] : []), ...numeros.map(() => 'max-content')].join(' ')
  // Los pendientes los calcula el panel (`useConfirmarTeesSugeridos`, sobre todos los inscritos, no solo los que deja
  // ver el buscador) y decide si toca ofrecerlos: con la inscripción abierta y nada armado, «se confirman al cerrarla».
  const confirmacion = c.sugeridos
  const n = confirmacion.pendientes.length

  return (
    // Ancla de la fila «Tees y HCP» del panel: se entra justo acá (el margen deja la cabecera de la app a la vista).
    <div id={ID_DE_LA_TABLA_DE_INSCRITOS} style={{ scrollMarginTop: 72 }}>
      {conTee && c.teeEditable && (
        <p style={{ margin: '0 0 4px', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text-2)' }}>
          Borde punteado: tee sugerido, falta confirmarlo. Toca un jugador para cambiar su tee{c.categories.length >= 2 ? ` o su ${c.rotuloCategoria.toLowerCase()}` : ''}.
        </p>
      )}
      <ul role="table" aria-labelledby={etiqueta} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: columnas, columnGap: 12 }}>
        {bloquesDeInscritos(visibles, c.lados).map((b) => (
          <Fragment key={b.clave}>
            {b.equipo && <CabezaDelEquipo nombre={b.equipo.nombre} lado={b.equipo.lado} cuantos={b.jugadores.filter((p) => inscritoAprobado(p.status)).length} />}
            <li role="row" aria-hidden style={{ display: 'grid', gridColumn: '1 / -1', gridTemplateColumns: 'subgrid' }}>
              <span style={rotulo} />
              {conTee && <span style={rotulo}>Tee</span>}
              {numeros.map((r) => <span key={r} style={{ ...rotulo, textAlign: 'right' }}>{r}</span>)}
            </li>
            {b.jugadores.map((p) => <FilaDeInscrito key={p.id} p={p} c={c} />)}
          </Fragment>
        ))}
        {visibles.length === 0 && (
          <li role="row" style={{ gridColumn: '1 / -1', padding: '24px 16px', textAlign: 'center', color: 'var(--text-2)', fontSize: FONT_SIZE.body }}>
            <span role="cell">{vacio}</span>
          </li>
        )}
      </ul>
      {(n > 0 || confirmacion.error) && (
        // Pegado encima de la barra de abajo mientras se recorre la lista: es lo único que falta en esta pantalla. Con
        // fondo propio, así las filas que pasan por detrás no se leen a través del botón. Sin pendientes (el torneo ya
        // empezó) el botón se va, pero el aviso queda a la vista.
        <div style={{ position: 'sticky', bottom: c.altoBarra, zIndex: 5, marginTop: 16, padding: '12px 0', background: 'var(--bg)' }}>
          {confirmacion.error && !confirmacion.confirmando && (
            <p role="alert" style={{ margin: '0 0 8px', padding: '8px 12px', borderRadius: 10, background: 'var(--error-bg)', color: 'var(--error-fg)', fontSize: FONT_SIZE.body }}>
              {confirmacion.error}
            </p>
          )}
          {n > 0 && <button
            type="button"
            onClick={() => void confirmacion.confirmar()}
            disabled={confirmacion.confirmando || confirmacion.enPausa}
            aria-busy={confirmacion.confirmando}
            style={{
              width: '100%', minHeight: 52, borderRadius: 12, border: 'none', font: 'inherit', fontSize: FONT_SIZE.h2, fontWeight: 600,
              background: 'var(--brand)', color: '#1a1d24', boxShadow: 'var(--shadow-card)',
              cursor: confirmacion.confirmando ? 'wait' : confirmacion.enPausa ? 'not-allowed' : 'pointer',
              opacity: confirmacion.confirmando || confirmacion.enPausa ? 0.7 : 1,
            }}
          >
            {confirmacion.confirmando ? 'Confirmando…' : n === 1 ? 'Confirmar el tee sugerido' : `Confirmar los ${n} sugeridos`}
          </button>}
        </div>
      )}
    </div>
  )
}
