'use client'

// Pestaña Inscritos: «12 inscritos» y la tabla por equipo con Tee · Índice · HCP (`TablaDeInscritos`, diseño v4 · 6). Con muchos inscritos aparece el buscador; con retirados o
// descalificados, el filtro por estado.

import { useMemo, useState } from 'react'
import { Users } from '@/components/icons'
import { inscritoAprobado, contarInscritos, torneoSinEmpezar } from '@/golf/tournament-status'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { inputStyle } from '../styles'
import type { Player } from '../types'
import type { ContextoDeFila } from './FilaDeInscrito'
import { TablaDeInscritos } from './TablaDeInscritos'
import { ID_TITULO_INSCRITOS } from './ids'
import { ArmarGrupos } from './ArmarGrupos'
import { useContextoDelPanel } from '../hooks/contextoDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

/** Desde cuántos inscritos conviene buscar por nombre (12 caben en dos pantallas). */
export const INSCRITOS_PARA_BUSCAR = 13

type FiltroDeEstado = 'all' | 'approved' | 'withdrawn' | 'disqualified'
const FILTROS: { value: FiltroDeEstado; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'approved', label: 'Aprobados' },
  { value: 'withdrawn', label: 'WD' },
  { value: 'disqualified', label: 'DQ' },
]

export function ListaDeInscritos({ players, contexto }: { players: Player[]; contexto: ContextoDeFila }) {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroDeEstado>('all')
  const editor = contexto.editor
  const panel = useContextoDelPanel()
  // Sin nadie inscrito, lo primero es pegar la lista: va abierta ahí mismo, sin hoja ni pestañas.
  const pideLista = panel != null && torneoSinEmpezar(contexto.tournamentStatus) && (players.length === 0 || panel.listaPendiente)
  // Filtrar puede desmontar la casilla abierta: se guarda como al salir de ella (en el iPhone el blur puede no llegar).
  const cerrarEdicion = () => { if (editor.editingId !== null) editor.salir(editor.editingId, editor.campo) }
  const hayRetirados = players.some((p) => !inscritoAprobado(p.status))
  const inscritos = contarInscritos(players)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return players.filter((p) =>
      (!q || nombreDelInscrito(p, '').toLowerCase().includes(q)) &&
      (filtro === 'all' || p.status === filtro))
  }, [players, busqueda, filtro])

  return (
    <section aria-labelledby={ID_TITULO_INSCRITOS} style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <h2 id={ID_TITULO_INSCRITOS} tabIndex={-1} style={{ outline: 'none', margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>
          {/* Los aprobados (fuente única `contarInscritos`): el mismo número que la hoja «Revisar e iniciar». */}
          {inscritos} {inscritos === 1 ? 'inscrito' : 'inscritos'}
        </h2>
      </div>

      {pideLista && (
        <div ref={panel.setHuecoDeLaLista} style={{ padding: '4px 16px 16px', marginBottom: 16, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, boxShadow: 'var(--shadow-card)' }} />
      )}

      <ArmarGrupos players={players} groups={contexto.groups} categories={contexto.categories} editable={torneoSinEmpezar(contexto.tournamentStatus) && !contexto.notaGruposFijos}
        secundario={contexto.sugeridos.pendientes.length > 0} />

      {(players.length >= INSCRITOS_PARA_BUSCAR || hayRetirados) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {players.length >= INSCRITOS_PARA_BUSCAR && (
            <input
              type="search"
              value={busqueda}
              onChange={(e) => { cerrarEdicion(); setBusqueda(e.target.value) }}
              placeholder="Buscar jugador"
              aria-label="Buscar jugador"
              style={{ ...inputStyle, flex: '1 1 200px', minHeight: 44, fontSize: FONT_SIZE.body }}
            />
          )}
          {hayRetirados && FILTROS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filtro === f.value}
              onClick={() => { cerrarEdicion(); setFiltro(f.value) }}
              style={{
                minHeight: 44, padding: '0 14px', borderRadius: 999, fontSize: FONT_SIZE.small, fontWeight: 500, cursor: 'pointer',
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

      {players.length === 0 ? pideLista ? null : (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-2)', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Users size={36} strokeWidth={1.5} /></div>
          <div style={{ fontSize: FONT_SIZE.body, color: 'var(--text)', marginBottom: 4 }}>Sin jugadores aún</div>
          <div style={{ fontSize: FONT_SIZE.small }}>Toca «Agregar jugador» para sumar el primero.</div>
        </div>
      ) : (
        <>
          {contexto.notaGruposFijos && contexto.groups.length > 0 && (
            <p style={{ margin: '0 0 8px', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{contexto.notaGruposFijos}</p>
          )}
          <TablaDeInscritos
            visibles={visibles} players={players} contexto={contexto} etiqueta={ID_TITULO_INSCRITOS}
            vacio={`No se encontraron jugadores${busqueda ? ` con «${busqueda}»` : ''}`}
          />
        </>
      )}
    </section>
  )
}
