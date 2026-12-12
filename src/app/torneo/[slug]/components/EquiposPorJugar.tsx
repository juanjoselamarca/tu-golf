// src/app/torneo/[slug]/components/EquiposPorJugar.tsx
//
// Ficha de un torneo por equipos (scramble, mejor bola, foursome…) ANTES de iniciarse: cada equipo con su nombre y
// sus jugadores. Los equipos con score (`ronda_equipos`) recién se crean al iniciar (`startTournament`, con el nombre
// del grupo); sin esta pieza la ficha caía a la tabla individual y el espectador veía jugadores sueltos con su HCP
// propio en vez de las parejas (LB Open, Padre e Hijo, 11-dic-2026). Sin HCP: el que juega es el del equipo.

import type { Player } from '@/lib/golf-data'
import type { GroupData } from '@/components/TournamentTabs'
import { useId } from 'react'
import { T } from '@/components/torneo/tablero-torneo'
import { isTeamFormat } from '@/golf/formats'
import { torneoAceptaScores } from '@/golf/tournament-live-status'

/**
 * ¿La ficha muestra los equipos armados en vez de la tabla? Solo en un formato por equipos que todavía no se inicia
 * (`torneoAceptaScores`: el estado real, no la fecha; un torneo iniciado la víspera sigue «por jugar» por fecha), sin
 * equipos con score y con al menos un grupo con jugadores. Si no, la tabla de siempre.
 */
export function muestraEquiposSinIniciar(t: {
  formato: string; status: string | null | undefined; antesDeJugarse: boolean; hayEquipos: boolean; groups: GroupData[]
}): boolean {
  return isTeamFormat(t.formato) && !t.hayEquipos && t.antesDeJugarse && !torneoAceptaScores(t.status ?? '')
    && t.groups.some((g) => g.playerIds.length > 0)
}

export interface EquipoPorJugar {
  id: string
  nombre: string
  salida: string | null
  jugadores: string[]
}

/**
 * Los equipos armados (grupos con al menos un jugador), en el orden de salida, y los inscritos que todavía no están en
 * ninguno. `playerIdToIndex` es el mismo mapa de la tabla: id de inscripción → fila de `players`.
 */
export function equiposPorJugar(
  groups: GroupData[], players: Player[], playerIdToIndex: Record<string, number>,
): { equipos: EquipoPorJugar[]; sinEquipo: string[] } {
  const nombreDe = (id: string): string | null => {
    const idx = playerIdToIndex[id]
    return idx === undefined ? null : players[idx]?.name ?? null
  }
  const equipos = [...groups]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((g) => ({
      id: g.id,
      nombre: g.name,
      salida: g.teeTime,
      jugadores: g.playerIds.map(nombreDe).filter((n): n is string => !!n),
    }))
    .filter((e) => e.jugadores.length > 0)
  const asignados = new Set(groups.flatMap((g) => g.playerIds))
  const sinEquipo = Object.keys(playerIdToIndex)
    .filter((id) => !asignados.has(id))
    .map(nombreDe)
    .filter((n): n is string => !!n)
  return { equipos, sinEquipo }
}

export function EquiposPorJugar({ groups, players, playerIdToIndex }: {
  groups: GroupData[]
  players: Player[]
  playerIdToIndex: Record<string, number>
}) {
  const tituloId = useId()
  const { equipos, sinEquipo } = equiposPorJugar(groups, players, playerIdToIndex)
  if (equipos.length === 0 && sinEquipo.length === 0) return null
  return (
    <section aria-labelledby={tituloId} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 id={tituloId} style={{
        margin: 0, paddingLeft: '4px', fontFamily: '"DM Mono", monospace', fontSize: '11px', fontWeight: 600,
        color: T.muted, textTransform: 'uppercase', letterSpacing: '0.08em',
      }}>
        Equipos
      </h2>
      {equipos.map((e) => (
        <div key={e.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: '12px', overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px', borderBottom: `1px solid ${T.border}` }}>
            {e.salida && (
              <span style={{ fontFamily: '"DM Mono", monospace', fontSize: '13px', fontWeight: 600, color: T.gold }}>{e.salida}</span>
            )}
            <h3 style={{ margin: 0, fontFamily: '"DM Sans", system-ui, sans-serif', fontSize: '15px', fontWeight: 600, color: T.ivory, flex: 1, minWidth: 0 }}>
              {e.nombre}
            </h3>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {e.jugadores.map((nombre, i) => (
              <li
                key={`${nombre}-${i}`}
                style={{
                  padding: '10px 16px', fontFamily: '"DM Sans", system-ui, sans-serif', fontSize: '14px', fontWeight: 500,
                  color: T.ivory, background: i % 2 === 1 ? T.rowAlt : 'transparent', overflowWrap: 'anywhere',
                }}
              >
                {nombre}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {sinEquipo.length > 0 && (
        <div style={{ marginTop: '4px' }}>
          <h3 style={{
            margin: '0 0 8px', paddingLeft: '4px', fontFamily: '"DM Mono", monospace', fontSize: '11px', fontWeight: 400,
            color: T.muted, textTransform: 'uppercase', letterSpacing: '0.08em',
          }}>
            Sin equipo asignado
          </h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sinEquipo.map((nombre, i) => (
              <li key={`${nombre}-${i}`} style={{ padding: '6px 4px', fontFamily: '"DM Sans", system-ui, sans-serif', fontSize: '14px', color: T.muted }}>
                {nombre}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
