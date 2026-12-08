'use client'

// Pestaña Inscritos (diseño v26 · 2): «12 inscritos · 6 Junior · 6 Senior», los rótulos Índice / HCP sobre las
// casillas y una `FilaDeInscrito` por jugador. Con muchos inscritos aparece el buscador; con retirados o
// descalificados, el filtro por estado.

import { aclaracionDelHcpDelJugador } from '@/golf/torneo/hcp-visible-del-torneo'
import { useMemo, useState } from 'react'
import { Users } from '@/components/icons'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inscritoAprobado, contarInscritos } from '@/golf/tournament-status'
import { conteoPorLado } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { inputStyle } from '../styles'
import type { Player } from '../types'
import { FilaDeInscrito, type ContextoDeFila } from './FilaDeInscrito'

/** Desde cuántos inscritos conviene buscar por nombre (12 caben en dos pantallas). */
export const INSCRITOS_PARA_BUSCAR = 13

type FiltroDeEstado = 'all' | 'approved' | 'withdrawn' | 'disqualified'
const FILTROS: { value: FiltroDeEstado; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'approved', label: 'Aprobados' },
  { value: 'withdrawn', label: 'WD' },
  { value: 'disqualified', label: 'DQ' },
]

const rotuloColumna = { width: 56, textAlign: 'center', fontSize: 14, color: 'var(--text-2)', fontWeight: 500 } as const

export function ListaDeInscritos({ players, contexto }: { players: Player[]; contexto: ContextoDeFila }) {
  // «9 hoyos» solo en WHS: sin WHS el HCP del inscrito no está en ninguna escala de 9 (`aclaracionDelHcpDelJugador`).
  const escala9 = aclaracionDelHcpDelJugador(contexto.torneoHcp.escala.hoyos, contexto.hcpCalcMode)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroDeEstado>('all')
  const editor = contexto.editor
  // Filtrar puede desmontar la casilla abierta: se guarda como al salir de ella (en el iPhone el blur puede no llegar).
  const cerrarEdicion = () => { if (editor.editingId !== null) editor.salir(editor.editingId, editor.campo) }
  const hayRetirados = players.some((p) => !inscritoAprobado(p.status))
  const aprobados = players.filter((p) => inscritoAprobado(p.status))
  const conteo = contexto.lados ? conteoPorLado(aprobados, contexto.lados) : null
  const inscritos = contarInscritos(players)
  const whs = esModoHcpWhs(contexto.hcpCalcMode)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return players.filter((p) =>
      (!q || nombreDelInscrito(p, '').toLowerCase().includes(q)) &&
      (filtro === 'all' || p.status === filtro))
  }, [players, busqueda, filtro])

  return (
    <section aria-labelledby="titulo-inscritos" style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <h2 id="titulo-inscritos" style={{ margin: 0, fontSize: 22, fontWeight: 600, color: 'var(--text)' }}>
          {/* Los aprobados (fuente única `contarInscritos`): el mismo número que la hoja «Revisar e iniciar». */}
          {inscritos} {inscritos === 1 ? 'inscrito' : 'inscritos'}
        </h2>
        {conteo && <span style={{ fontSize: 15, color: 'var(--text-2)' }}>{conteo.map((l) => `${l.n} ${l.nombre}`).join(' · ')}</span>}
      </div>

      {(players.length >= INSCRITOS_PARA_BUSCAR || hayRetirados) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {players.length >= INSCRITOS_PARA_BUSCAR && (
            <input
              type="search"
              value={busqueda}
              onChange={(e) => { cerrarEdicion(); setBusqueda(e.target.value) }}
              placeholder="Buscar jugador"
              aria-label="Buscar jugador"
              style={{ ...inputStyle, flex: '1 1 200px', minHeight: 44, fontSize: 16 }}
            />
          )}
          {hayRetirados && FILTROS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filtro === f.value}
              onClick={() => { cerrarEdicion(); setFiltro(f.value) }}
              style={{
                minHeight: 44, padding: '0 14px', borderRadius: 999, fontSize: 14, fontWeight: 500, cursor: 'pointer',
                border: filtro === f.value ? '1px solid var(--brand)' : '1px solid var(--border)',
                background: filtro === f.value ? 'rgba(196,153,42,0.12)' : 'transparent',
                color: filtro === f.value ? 'var(--brand-on-bg)' : 'var(--text-2)',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {players.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-2)', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Users size={36} strokeWidth={1.5} /></div>
          <div style={{ fontSize: 16, color: 'var(--text)', marginBottom: 4 }}>Sin jugadores aún</div>
          <div style={{ fontSize: 14 }}>Toca «Agregar jugador» para sumar el primero.</div>
        </div>
      ) : (
        <>
          <div aria-hidden style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '0 17px 8px' }}>
            {(whs ? ['Índice', 'HCP'] : [presentacionHandicapInscrito(contexto.hcpCalcMode).rotulo]).map((r) => (
              <span key={r} style={rotuloColumna}>
                {r}
                {/* El HCP de una copa de 9 va en la escala de esos 9: se dice al lado del rótulo, no solo al lector. */}
                {whs && r === 'HCP' && escala9 && <span style={{ display: 'block', fontSize: 13 }}>{escala9}</span>}
              </span>
            ))}
          </div>
          {contexto.notaGruposFijos && contexto.groups.length > 0 && (
            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text-2)' }}>{contexto.notaGruposFijos}</p>
          )}
          <ul role="table" aria-labelledby="titulo-inscritos" style={{ listStyle: 'none', margin: 0, padding: 0, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, boxShadow: 'var(--shadow-card)', overflow: 'hidden' }}>
            {visibles.map((p) => <FilaDeInscrito key={p.id} p={p} c={contexto} />)}
            {visibles.length === 0 && (
              <li role="row" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-2)', fontSize: 15 }}>
                <span role="cell">No se encontraron jugadores{busqueda ? ` con «${busqueda}»` : ''}</span>
              </li>
            )}
          </ul>
        </>
      )}
    </section>
  )
}
