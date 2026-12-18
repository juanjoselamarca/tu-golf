'use client'

// src/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard.tsx
// Tabla individual para stroke_play y stableford.
// Sin click-expandir (eso es follow-up de Wave 3 tanda 2).

import { nombreConApellidoSinPartir } from '@/lib/nombre-corto'
import type { LivePlayer } from '../types'
import { hasPlayData } from '@/golf/leaderboard/board-rules'
import { formatVsPar, formatThru, vsParColor } from './golf-format'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { posicionesDeJugadores, type PosicionesPorId } from '../posiciones-en-vivo'
import { formatearHandicap } from '@/golf/handicap-index-range'

/** Celda sin dato. Em dash, el mismo que usa `formatThru`. */
const EMPTY = '—'
/** Marcadores vacios de categoría que significan "sin categoría". */
const EMPTY_CAT = new Set(['---', '—', '-', ''])

/** Quitar marcadores de género "(M)" / "(F)" del nombre para mobile. */
function stripGenderMarker(name: string): string {
  return name.replace(/\s*\((M|F)\)\s*$/i, '').trim()
}

export interface IndividualLeaderboardProps {
  players: LivePlayer[]
  format: 'stroke_play' | 'stableford'
  modo: 'gross' | 'neto'
  /** Mostrar nota "recién actualizado" con punto verde pulsante. */
  recentlyUpdated?: boolean
  /** Total de hoyos del torneo (para detectar THRU = "F"). Default 18. */
  holeCount?: number
  /** Vista sólo bruta (torneo neto sin sesión, `vistaPublica`): sin columna HCP. */
  soloBruto?: boolean
  /** Visor sin el neto (`vistaPublica.sinNeto`): sin columna Neto. */
  sinNeto?: boolean
  /** Posiciones dentro de la competencia (field o categoría), por id. Un filtro de vista
   *  (grupo de salida) no las cambia: LiveView las calcula antes de filtrar. Sin esto, sobre `players`. */
  posiciones?: PosicionesPorId
}

export default function IndividualLeaderboard({
  players,
  format,
  modo,
  recentlyUpdated,
  holeCount = 18,
  soloBruto = false,
  sinNeto = soloBruto,
  posiciones,
}: IndividualLeaderboardProps) {
  // El orden lo decide el motor (`buildLeaderboardFromLegacy` → `rankEntries`),
  // que ya aplicó countback y dejó a los que no scorearon al final. Re-ordenar
  // acá por golpes crudos era el bug que ponía primero al que menos hoyos
  // llevaba, y en modo neto dejaba la tabla sin orden.
  const sorted = players
  const isStableford = format === 'stableford'

  // Empates estilo golf ("T2") con la clave que emitió el motor: mismo score y,
  // si el countback ya los separó (tarjetas terminadas), ya no empatan. Quien no
  // jugó no tiene posición.
  const positions = posiciones ?? posicionesDeJugadores(sorted, isStableford)

  // Si TODAS las filas tienen categoría vacía, ocultar la columna CAT para no
  // desperdiciar espacio horizontal (frecuente en torneos sin categorías).
  const allCatsEmpty = sorted.every((p) => {
    const cat = p.category_name ?? ''
    return EMPTY_CAT.has(cat.trim())
  })

  // Columnas visibles: con 7 o más (neto con sesión: Gross, HCP, Neto y ±) HCP sale antes, a menos ancho de caja.
  const columnas = 3 + (allCatsEmpty ? 0 : 1) + (soloBruto ? 0 : 1) + (isStableford ? 1 : (sinNeto ? 0 : 1) + 1) + 1

  // Estilos inline para tokens con fallback hex (sin tocar Tailwind config).
  const tableStyle: React.CSSProperties = {
    width: '100%',
    borderCollapse: 'collapse',
    fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
    fontSize: '14px',
    color: 'var(--text)',
  }
  const theadStyle: React.CSSProperties = {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-surface)',
    borderBottom: '1px solid var(--border-md)',
    fontWeight: 600,
    fontSize: '13px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--text-2)',
  }
  // El padding horizontal lo decide el ancho de la caja (ver `<style>` abajo), no el inline.
  const thStyle: React.CSSProperties = {
    padding: '12px var(--lb-pad-x, 8px)',
    textAlign: 'left',
  }
  const thNumStyle: React.CSSProperties = { ...thStyle, textAlign: 'right' }
  const tdStyle: React.CSSProperties = {
    padding: '14px var(--lb-pad-x, 8px)',
    borderBottom: '1px solid var(--border)',
  }
  const tdNumStyle: React.CSSProperties = {
    ...tdStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    fontFamily: "var(--font-dm-mono, 'DM Mono', monospace)",
  }

  if (sorted.length === 0) {
    return (
      <div
        style={{
          padding: '32px 16px',
          textAlign: 'center',
          color: 'var(--text-3)',
          fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
          fontSize: '14px',
        }}
      >
        Aún no hay jugadores con scores.
      </div>
    )
  }

  return (
    // La caja es un container: columnas, paddings y encabezados se ajustan a SU ancho (la hoja «Ver ejemplo» la
    // pinta más angosta que el viewport). En reposo todo cabe; el overflow queda solo como red.
    <div className="lb-individual" style={{ overflowX: 'auto', containerType: 'inline-size', containerName: 'lb-individual' }}>
      {/* Keyframes para punto pulsante */}
      <style>{`
        @keyframes leaderboardPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>

      {recentlyUpdated && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          padding: '8px 12px', marginBottom: '4px',
          fontSize: '12px', color: 'var(--text-3)',
        }}>
          <span style={{
            display: 'inline-block', width: '7px', height: '7px',
            borderRadius: '50%', background: 'var(--status-live-fg)',
            animation: 'leaderboardPulse 2s ease-in-out infinite',
          }} />
          Recién actualizado
        </div>
      )}

      <table style={tableStyle} className={columnas >= 7 ? 'lb-muchas-columnas' : undefined}>
        <thead style={theadStyle}>
          <tr>
            <th style={thNumStyle}>Pos</th>
            <th style={thStyle}>Jugador</th>
            {!allCatsEmpty && <th style={thStyle}>Cat</th>}
            <th style={thNumStyle}>Gross</th>
            {!soloBruto && (
              <th style={{ ...thNumStyle }} className="leaderboard-hcp-header lb-col-hcp">
                <span className="leaderboard-hcp-full">HCP Cancha</span>
                <span className="leaderboard-hcp-short">HCP</span>
              </th>
            )}
            {isStableford ? (
              <th style={thNumStyle}>Puntos</th>
            ) : (
              <>
                {!sinNeto && <th style={thNumStyle}>Neto</th>}
                <th style={{ ...thNumStyle, whiteSpace: 'nowrap' }}>
                  <span className="leaderboard-apar-full">A par</span>
                  <span className="leaderboard-apar-short">&#177;</span>
                </th>
              </>
            )}
            <th style={thNumStyle}>THRU</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((p, idx) => {
            // Sin hoyos jugados no hay score: se muestra "—", nunca un número
            // derivado de totales en cero (así aparecía un líder a −60).
            const played = hasPlayData({ holesPlayed: p.thru })
            const posicion = positions.get(p.id) ?? null
            const isLeader = played && esPrimerLugar(posicion)
            const isEvenRow = idx % 2 === 1
            const isFinished = p.thru >= holeCount
            const notStarted = p.thru <= 0

            const rowStyle: React.CSSProperties = {
              background: isLeader
                ? 'var(--leader-row-bg)'
                : isEvenRow
                  ? 'var(--zebra-row-bg)'
                  : undefined,
              // Jugadores que no empezaron: texto mas tenue
              opacity: notStarted ? 0.5 : undefined,
            }

            const shortName = stripGenderMarker(p.name)

            return (
              <tr key={p.id} style={rowStyle}>
                <td style={tdNumStyle}>{posicion ?? EMPTY}</td>
                <td style={{ ...tdStyle, fontWeight: isLeader ? 700 : isFinished ? 600 : 400, overflowWrap: 'anywhere' }}>
                  {/* Desktop: nombre completo con marcador. Mobile: sin "(M)"/"(F)" */}
                  <span className="leaderboard-name-full">{p.name}</span>
                  {/* El apellido y su cola no se parten (`nombreConApellidoSinPartir`): ni «Chadwick / Sr.» ni «Jugador / 12». */}
                  <span className="leaderboard-name-short">{nombreConApellidoSinPartir(shortName)}</span>
                </td>
                {!allCatsEmpty && (
                  <td style={{ ...tdStyle, color: 'var(--text-2)' }}>{p.category_name ?? EMPTY}</td>
                )}
                <td style={tdNumStyle}>{played ? p.gross_total : EMPTY}</td>
                {!soloBruto && <td style={tdNumStyle} className="lb-col-hcp">{p.handicap_index != null ? formatearHandicap(p.handicap_index) : EMPTY}</td>}
                {isStableford ? (
                  <td style={{ ...tdNumStyle, fontWeight: 600, fontSize: isLeader ? '16px' : undefined }}>
                    {played ? (p.points_total ?? 0) : EMPTY}
                  </td>
                ) : (
                  <>
                    {!sinNeto && <td style={tdNumStyle}>{played && p.net_total != null ? p.net_total : EMPTY}</td>}
                    <td style={{
                      ...tdNumStyle,
                      fontWeight: isLeader ? 700 : 600,
                      fontSize: isLeader ? '16px' : undefined,
                      color: played ? vsParColor(p.vs_par) : undefined,
                    }}>
                      {played ? formatVsPar(p.vs_par) : EMPTY}
                    </td>
                  </>
                )}
                <td style={{
                  ...tdNumStyle,
                  color: isFinished
                    ? 'var(--brand-on-bg)'
                    : notStarted
                      ? 'var(--text-3)'
                      : 'var(--text-2)',
                  fontWeight: isFinished ? 600 : undefined,
                }}>
                  {formatThru(p.thru, holeCount)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* Por ancho de la caja (no del viewport): bajo 640 px, nombre sin "(M)"/"(F)", encabezados cortos y padding
          compacto; HCP, la columna que menos falta hace (Neto = Gross − HCP), se esconde bajo 350 px con 7+ columnas (neto
          con sesión, en teléfonos de 360 y 320) y bajo 320 px siempre (Stableford a 320).
          El nombre puede partir una palabra solo como último recurso (overflowWrap 'anywhere'): THRU nunca queda afuera. */}
      <style>{`
        .lb-individual table { --lb-pad-x: 8px; }
        .leaderboard-hcp-short { display: none; }
        .leaderboard-hcp-full { display: inline; }
        .leaderboard-name-short { display: none; }
        .leaderboard-name-full { display: inline; }
        .leaderboard-apar-short { display: none; }
        .leaderboard-apar-full { display: inline; }
        @container lb-individual (max-width: 639.98px) {
          .lb-individual table { --lb-pad-x: 4px; }
          .leaderboard-hcp-short { display: inline; }
          .leaderboard-hcp-full { display: none; }
          .leaderboard-name-short { display: inline; }
          .leaderboard-name-full { display: none; }
          .leaderboard-apar-short { display: inline; }
          .leaderboard-apar-full { display: none; }
        }
        @container lb-individual (max-width: 349.98px) {
          .lb-muchas-columnas .lb-col-hcp { display: none; }
        }
        @container lb-individual (max-width: 319.98px) {
          .lb-col-hcp { display: none; }
        }
      `}</style>
    </div>
  )
}
