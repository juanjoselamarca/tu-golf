'use client'

// La tabla de inscritos (diseño v4 · pantalla 6): en una copa, un bloque por equipo con su cuadrado de color, su nombre
// y cuántos tiene; en cada bloque las columnas Tee · Índice · HCP alineadas (`subgrid` en cada fila). Fuera de una copa,
// un solo bloque sin cabeza de equipo. Abajo, «Confirmar los N sugeridos» guarda de un toque los tees que la app propuso.

import { Fragment } from 'react'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { teesPorConfirmar } from '@/golf/courses/tee-sugerido'
import { inscritoAprobado, torneoSinEmpezar } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { ladoDeLaCategoria } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { useConfirmarTeesSugeridos } from '../hooks/useConfirmarTeesSugeridos'
import type { Player } from '../types'
import { FilaDeInscrito, type ContextoDeFila } from './FilaDeInscrito'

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

const rotulo = { fontSize: 14, color: 'var(--text-2)', fontWeight: 400, padding: '12px 0 4px' } as const

function CabezaDelEquipo({ nombre, lado, cuantos }: { nombre: string; lado: LadoDeCopa | null; cuantos: number }) {
  const color = lado ? EQUIPO_DE_COPA[lado] : null
  return (
    <li role="row" style={{
      gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 8,
      borderBottom: `2px solid ${color?.relleno ?? 'var(--border-md)'}`,
    }}>
      <span role="rowheader" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, fontSize: 18, fontWeight: 600, color: color?.texto ?? 'var(--text)' }}>
        {color && <span aria-hidden style={{ width: 14, height: 14, borderRadius: 3, flex: 'none', background: color.relleno }} />}
        <span style={{ overflowWrap: 'anywhere' }}>{nombre}</span>
      </span>
      <span role="cell" aria-label={`${cuantos} ${cuantos === 1 ? 'jugador' : 'jugadores'}`} style={{ fontSize: 15, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{cuantos}</span>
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
  const pendientes = conTee && c.teeEditable && c.teesCargados && torneoSinEmpezar(c.tournamentStatus)
    ? teesPorConfirmar(players, { tournamentTeesGlobal: c.torneoHcp.tees, courseTees: c.courseTees })
    : []
  const confirmacion = useConfirmarTeesSugeridos(c.confirmarTee)
  const n = pendientes.length

  return (
    <>
      {conTee && c.teeEditable && (
        <p style={{ margin: '0 0 4px', fontSize: 15, lineHeight: 1.45, color: 'var(--text-2)' }}>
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
          <li role="row" style={{ gridColumn: '1 / -1', padding: '24px 16px', textAlign: 'center', color: 'var(--text-2)', fontSize: 15 }}>
            <span role="cell">{vacio}</span>
          </li>
        )}
      </ul>
      {(n > 0 || confirmacion.fallidos > 0) && (
        // Pegado encima de la barra de abajo mientras se recorre la lista: es lo único que falta en esta pantalla.
        <div style={{ position: 'sticky', bottom: c.altoBarra + 12, zIndex: 5, marginTop: 16 }}>
          {confirmacion.fallidos > 0 && !confirmacion.confirmando && (
            <p role="alert" style={{ margin: '0 0 8px', padding: '8px 12px', borderRadius: 10, background: 'var(--error-bg)', color: 'var(--error-fg)', fontSize: 14 }}>
              {confirmacion.fallidos === 1 ? 'No se guardó 1 tee.' : `No se guardaron ${confirmacion.fallidos} tees.`} Toca de nuevo para reintentar.
            </p>
          )}
          {n > 0 && (
            <button
              type="button"
              onClick={() => void confirmacion.confirmar(pendientes)}
              disabled={confirmacion.confirmando}
              aria-busy={confirmacion.confirmando}
              style={{
                width: '100%', minHeight: 52, borderRadius: 12, border: 'none', font: 'inherit', fontSize: 17, fontWeight: 600,
                background: 'var(--brand)', color: '#1a1d24', boxShadow: 'var(--shadow-card)',
                cursor: confirmacion.confirmando ? 'wait' : 'pointer', opacity: confirmacion.confirmando ? 0.7 : 1,
              }}
            >
              {confirmacion.confirmando ? 'Confirmando…' : n === 1 ? 'Confirmar el tee sugerido' : `Confirmar los ${n} sugeridos`}
            </button>
          )}
        </div>
      )}
    </>
  )
}
