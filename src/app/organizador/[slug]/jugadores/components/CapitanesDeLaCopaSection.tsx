'use client'

// Capitán de cada equipo de la copa (inbox 10-dic-2026): uno por equipo, elegido de sus jugadores. Lógica en
// `useCapitanesDeLaCopa`; acá solo la vista. La fila no se sale de la tarjeta a 360 px: la columna es `minmax(0, 1fr)`
// y el select encoge (su ancho mínimo nativo es el de la opción más larga, «Rodrigo Ochagavia Sr.»).
// La C del tablero (`MarcaDeCapitan`) se repite junto al equipo.

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { MarcaDeCapitan } from '@/app/torneo/[slug]/en-vivo/formats/MarcaDeCapitan'
import { useCapitanesDeLaCopa, type CapitanesDeLaCopa } from '../hooks/useCapitanesDeLaCopa'
import { FONT_SIZE } from '@/lib/font-size'

export const COPY_CAPITANES = {
  titulo: 'Capitanes',
  ayuda: 'Uno por equipo. En el tablero lleva la C junto a su nombre; no cambia los puntos.',
  sinCapitan: 'Sin capitán',
  noDisponible: 'Los capitanes todavía no están disponibles.',
  reintentar: 'Reintentar',
} as const

const TARJETA = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '16px',
  boxShadow: 'var(--shadow-card)', padding: '20px', marginBottom: '32px',
} as const

/** `clave`: cambia cuando cambian los inscritos o su equipo (se releen los equipos). */
export function CapitanesDeLaCopaSection({ slug, clave }: { slug: string; clave: string }) {
  return <CapitanesDeLaCopaVista capitanes={useCapitanesDeLaCopa(slug, clave)} />
}

export function CapitanesDeLaCopaVista({ capitanes }: { capitanes: CapitanesDeLaCopa }) {
  const { equipos, disponible, guardando, error, cargando } = capitanes
  if (cargando) return null
  if (equipos.length === 0 && !error) return null
  const inactivo = !disponible || guardando
  return (
    <section aria-labelledby="capitanes-copa-titulo" style={TARJETA}>
      <h2 id="capitanes-copa-titulo" style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', margin: 0 }}>
        {COPY_CAPITANES.titulo}
      </h2>
      <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: '4px 0 0' }}>
        {disponible || equipos.length === 0 ? COPY_CAPITANES.ayuda : COPY_CAPITANES.noDisponible}
      </p>
      {equipos.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px' }}>
          {equipos.slice(0, 2).map((e, i) => {
            const lado: LadoDeCopa = i === 0 ? 'A' : 'B'
            const id = `capitan-${e.id}`
            return (
              <li key={e.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', minWidth: 0, gap: '8px', padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '12px' }}>
                <label htmlFor={id} style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, fontSize: FONT_SIZE.body, fontWeight: 600, color: EQUIPO_DE_COPA[lado].texto }}>
                  {e.capitanId && <MarcaDeCapitan lado={lado} />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.nombre}</span>
                </label>
                <select
                  id={id}
                  value={e.capitanId ?? ''}
                  disabled={inactivo}
                  onChange={(ev) => capitanes.designar(e.id, ev.target.value || null)}
                  style={{
                    minHeight: '44px', minWidth: 0, width: '100%', textOverflow: 'ellipsis', padding: '0 12px', borderRadius: '12px', fontSize: FONT_SIZE.body,
                    border: '1px solid var(--border-md)', background: 'var(--bg-surface)', color: 'var(--text)',
                    cursor: inactivo ? 'not-allowed' : 'pointer',
                  }}
                >
                  <option value="">{COPY_CAPITANES.sinCapitan}</option>
                  {e.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
                </select>
              </li>
            )
          })}
        </ul>
      )}
      {error && <p role="alert" style={{ fontSize: FONT_SIZE.caption, color: 'var(--error-fg)', margin: '8px 0 0' }}>{error}</p>}
      {error && equipos.length === 0 && (
        <button
          type="button"
          onClick={capitanes.reintentar}
          style={{ marginTop: '8px', minHeight: '44px', padding: '0 18px', borderRadius: '999px', fontSize: FONT_SIZE.small, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--brand-on-bg)', background: 'transparent', color: 'var(--brand-on-bg)' }}
        >
          {COPY_CAPITANES.reintentar}
        </button>
      )}
    </section>
  )
}
