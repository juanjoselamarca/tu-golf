'use client'

import { useState } from 'react'
import { Plus, Search, X } from '@/components/icons'
import { ConfirmModal } from '@/components/ConfirmModal'
import { MAX_TOURNAMENT_ADMINS } from '@/golf/torneo/permissions'
import type { TournamentMember } from '@/lib/data/tournaments/members'
import { useProfileSearch } from '../hooks/useProfileSearch'
import { useTournamentMembers } from '../hooks/useTournamentMembers'

export const TEXTO_EN_EVENTO = 'Aplica a los dos torneos del evento.'
export const TEXTO_TOPE = `Máximo ${MAX_TOURNAMENT_ADMINS} organizadores, contando al dueño.`

const nombreDe = (m: { name: string | null; email: string | null }) => m.name?.trim() || m.email || 'Sin nombre'

const fila = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '6px 6px 6px 16px' } as const
const botonIcono = {
  width: 44, height: 44, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: 'none', borderRadius: 12, background: 'transparent', color: 'var(--text-2)', cursor: 'pointer',
} as const

/**
 * «Organizadores» en Preparar: quién administra el torneo ya creado (dueño + co-organizadores) y, para quien tiene
 * `members.manage`, agregar a alguien con cuenta y quitarlo. Red de seguridad de «Admins» del borrador.
 */
export function TournamentMembersCard({ slug, enEvento }: { slug: string; enEvento: boolean }) {
  const m = useTournamentMembers(slug)
  const busqueda = useProfileSearch()
  const [buscando, setBuscando] = useState(false)
  const [porQuitar, setPorQuitar] = useState<TournamentMember | null>(null)

  if (m.estado === 'oculto') return null
  const enLista = new Set(m.members.map((x) => x.userId))
  const lleno = m.members.length >= MAX_TOURNAMENT_ADMINS

  return (
    <section aria-labelledby="organizadores-titulo" style={{ marginTop: 24 }}>
      <h2 id="organizadores-titulo" style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', margin: '0 0 4px' }}>Organizadores</h2>
      <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '0 0 12px', lineHeight: 1.4 }}>
        Pueden lo mismo que tú en este torneo.{enEvento ? ` ${TEXTO_EN_EVENTO}` : ''}
      </p>

      {m.estado === 'cargando' && <p role="status" style={{ fontSize: 15, color: 'var(--text-2)', margin: 0 }}>Cargando…</p>}
      {m.estado === 'error' && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 15, color: 'var(--error-fg)' }}>
          <span>No se pudieron cargar.</span>
          <button type="button" onClick={() => void m.reintentar()} style={{ minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: 15, cursor: 'pointer' }}>Reintentar</button>
        </div>
      )}

      {m.estado === 'listo' && (
        <>
          <ul aria-label="Organizadores del torneo" style={{ listStyle: 'none', margin: 0, padding: 0, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
            {m.members.map((x, k) => (
              <li key={x.userId} style={{ ...fila, borderTop: k ? '1px solid var(--border)' : 'none' }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreDe(x)}</span>
                <span style={{ fontSize: 14, color: 'var(--text-2)', flexShrink: 0, paddingRight: x.role === 'owner' || !m.canManage ? 10 : 0 }}>
                  {x.role === 'owner' ? 'Dueño' : 'Organizador'}
                </span>
                {m.canManage && x.role !== 'owner' && (
                  <button type="button" aria-label={`Quitar a ${nombreDe(x)}`} disabled={m.ocupado === x.userId} onClick={() => setPorQuitar(x)} style={botonIcono}>
                    <X size={20} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>

          {m.canManage && (lleno ? (
            <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '12px 0 0' }}>{TEXTO_TOPE}</p>
          ) : !buscando ? (
            <button type="button" onClick={() => setBuscando(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 4px', marginTop: 8, border: 'none', background: 'transparent', color: 'var(--brand-on-bg)', fontWeight: 600, fontSize: 16, cursor: 'pointer' }}>
              <Plus size={20} strokeWidth={1.75} aria-hidden="true" />Agregar organizador
            </button>
          ) : (
            <div style={{ marginTop: 12 }}>
              <label htmlFor="buscar-organizador" style={{ display: 'block', fontSize: 14, color: 'var(--text-2)', marginBottom: 6 }}>Busca a alguien con cuenta en Golfers+</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 12px', borderRadius: 12, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)' }}>
                  <Search size={20} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0 }} />
                  <input
                    id="buscar-organizador" type="text" enterKeyHint="search" autoFocus autoComplete="off" placeholder="Nombre o correo"
                    value={busqueda.search} onChange={(e) => busqueda.setSearch(e.target.value)}
                    style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', border: 'none', outline: 'none', background: 'transparent', color: 'var(--text)', fontSize: 16 }}
                  />
                </div>
                <button type="button" aria-label="Cerrar búsqueda" onClick={() => { setBuscando(false); busqueda.reset() }} style={botonIcono}>
                  <X size={20} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
              {busqueda.searching && <p role="status" style={{ fontSize: 14, color: 'var(--text-2)', margin: '8px 0 0' }}>Buscando…</p>}
              {!busqueda.searching && busqueda.search.trim().length >= 2 && busqueda.results.length === 0 && (
                <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '8px 0 0' }}>Nadie con ese nombre o correo.</p>
              )}
              {busqueda.results.length > 0 && (
                <ul aria-label="Resultados" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
                  {busqueda.results.map((r, k) => {
                    const ya = enLista.has(r.id)
                    return (
                      <li key={r.id} style={{ ...fila, borderTop: k ? '1px solid var(--border)' : 'none' }}>
                        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name || 'Sin nombre'}</span>
                          {r.email && <span style={{ fontSize: 14, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.email}</span>}
                        </span>
                        <button
                          type="button" disabled={ya || m.ocupado !== null}
                          aria-label={ya ? `${r.name || r.email} ya organiza` : `Agregar a ${r.name || r.email}`}
                          onClick={async () => { if (await m.agregar(r)) { setBuscando(false); busqueda.reset() } }}
                          style={{ minHeight: 44, minWidth: 88, padding: '0 14px', flexShrink: 0, borderRadius: 12, border: ya ? '1px solid var(--border)' : '1px solid var(--brand-on-bg)', background: 'transparent', color: ya ? 'var(--text-2)' : 'var(--brand-on-bg)', fontWeight: 600, fontSize: 15, cursor: ya ? 'default' : 'pointer' }}
                        >
                          {m.ocupado === r.id ? 'Agregando…' : ya ? 'Ya está' : 'Agregar'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ))}
        </>
      )}

      <ConfirmModal
        isOpen={porQuitar !== null}
        title={porQuitar ? `¿Quitar a ${nombreDe(porQuitar)}?` : ''}
        description={`Deja de organizar este torneo.${enEvento ? ` ${TEXTO_EN_EVENTO}` : ''} Puedes volver a agregarlo.`}
        confirmText="Quitar"
        cancelText="Cancelar"
        onCancel={() => setPorQuitar(null)}
        onConfirm={() => { const x = porQuitar; setPorQuitar(null); if (x) void m.quitar(x) }}
      />
    </section>
  )
}
