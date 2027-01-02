'use client'

// src/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard.tsx
// Tabla individual para stroke_play y stableford.
// Al tocar a un jugador se abre su tarjeta (Juanjo, 1-ene-2027), con las mismas cuentas de la ficha del torneo.

import { Fragment, useState } from 'react'
import Scorecard from '@/components/Scorecard'
import { MasMenos } from '@/components/scorecard/MasMenos'
import { tarjetaDelEnVivo, type TarjetasDelEnVivo } from './tarjeta-en-vivo'
import { nombreConApellidoSinPartir } from '@/lib/nombre-corto'
import type { LivePlayer } from '../types'
import { hasPlayData } from '@/golf/leaderboard/board-rules'
import { formatVsPar, formatThru, vsParColor } from './golf-format'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { posicionesDeJugadores, type PosicionesPorId } from '../posiciones-en-vivo'
import { notaDelTablero } from '@/golf/torneo/desempate-del-torneo'
import { NotaDelDesempate } from '@/components/torneo/NotaDelDesempate'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { GuionSinIndice } from '@/components/GuionSinIndice'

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
  /** Con qué se arma la tarjeta de cada jugador. Ausente (hoja «Ver ejemplo», respuesta vieja): las filas no se abren. */
  tarjetas?: TarjetasDelEnVivo
}

/** El nombre como botón: la misma letra de la celda. El «+» corre como texto: si no cabe baja de línea, no ensancha. */
const BOTON_DEL_NOMBRE: React.CSSProperties = {
  display: 'block', padding: 0, border: 'none', background: 'none',
  font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer', overflowWrap: 'inherit',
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
  tarjetas,
}: IndividualLeaderboardProps) {
  const [abierta, setAbierta] = useState<string | null>(null)
  // Sin hándicap se compite solo en gross: en una tabla neta su fila lleva el gross y guiones; en una gross, nada en el
  // lugar del HCP.
  const esNeta = modo === 'neto' && !soloBruto
  const conHcp = (p: LivePlayer) => !soloBruto && (esNeta || !p.sin_indice)
  const mostrarHcp = players.some(conHcp)
  const hcpDe = (p: LivePlayer) => (p.sin_indice ? <GuionSinIndice enLinea /> : p.handicap_index != null ? formatearHandicap(p.handicap_index) : EMPTY)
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

  // Columnas que compiten por el ancho de un teléfono (Cat no cuenta: es la primera que sale, bajo 420 px de caja).
  // Con 7 (neto con sesión: Gross, HCP, Neto y ±) el HCP baja antes a la línea del nombre.
  const columnas = 3 + (mostrarHcp ? 1 : 0) + (isStableford ? 1 : (sinNeto ? 0 : 1) + 1) + 1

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
    // La caja es un container: columnas, paddings y encabezados se ajustan a SU ancho (ver `<style>` al final).
    // En reposo todo cabe; el overflow queda solo como red.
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
          fontSize: '13px', color: 'var(--text-3)',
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
            {!allCatsEmpty && <th style={thStyle} className="lb-col-cat">Cat</th>}
            <th style={thNumStyle}>Gross</th>
            {mostrarHcp && (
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
          {sorted.map((p) => {
            // Sin hoyos jugados no hay score: se muestra "—", nunca un número
            // derivado de totales en cero (así aparecía un líder a −60).
            const played = hasPlayData({ holesPlayed: p.thru })
            const compite = played && !(esNeta && p.sin_indice)
            const posicion = positions.get(p.id) ?? null
            const isLeader = played && esPrimerLugar(posicion)
            const isFinished = p.thru >= holeCount
            const notStarted = p.thru <= 0

            const rowStyle: React.CSSProperties = {
              background: isLeader ? 'var(--leader-row-bg)' : undefined,
              // Sin empezar: atenuada por COLOR (--text-3), no por opacity, que bajaba todo texto de la fila (también el
              // HCP de la segunda línea) de AA. Las celdas que fijan color propio ya lo hacen tenue o AA por su cuenta.
              color: notStarted ? 'var(--text-3)' : undefined,
            }
            const categoria = (p.category_name ?? '').trim()
            const conCategoria = !allCatsEmpty && !EMPTY_CAT.has(categoria)

            const shortName = stripGenderMarker(p.name)
            const tarjeta = tarjetas ? tarjetaDelEnVivo(p, tarjetas) : null
            const estaAbierta = tarjeta != null && abierta === p.id
            const nombre = (
              <>
                {/* Caja ancha: nombre completo con marcador. Angosta: sin "(M)"/"(F)" */}
                <span className="leaderboard-name-full">{p.name}</span>
                {/* El apellido y su cola van con espacio duro (`nombreConApellidoSinPartir`): ni «Chadwick / Sr.» ni
                    «Jugador / 12». `break-word` no achica la columna, así que una palabra solo se partiría si sola no
                    cupiera en la caja. */}
                <span className="leaderboard-name-short">{nombreConApellidoSinPartir(shortName)}</span>
              </>
            )

            return (
              <Fragment key={p.id}>
              <tr className={tarjeta ? 'lb-se-abre' : undefined} style={rowStyle} onClick={tarjeta ? () => setAbierta(estaAbierta ? null : p.id) : undefined}>
                <td style={tdNumStyle}>{posicion ?? EMPTY}</td>
                <td style={{ ...tdStyle, fontWeight: isLeader ? 700 : isFinished ? 600 : 400, overflowWrap: 'break-word' }}>
                  {/* Sin `onClick`: el toque (y el Enter del teclado) sube a la fila, que se abre entera. */}
                  {tarjeta ? (
                    <button type="button" aria-expanded={estaAbierta} style={BOTON_DEL_NOMBRE}>
                      {nombre}<span className="sr-only">: ver tarjeta</span>{' '}<MasMenos abierta={estaAbierta} />
                    </button>
                  ) : nombre}
                  {/* Segunda línea: lo que en esta caja no tiene columna («Primera · HCP 12.4»). Vacía, no ocupa alto. */}
                  {(conCategoria || conHcp(p)) && (
                    <span className="lb-linea" style={{ display: 'block', fontSize: '13px', fontWeight: 400, color: 'var(--text-2)' }}>
                      {conCategoria && <span className="lb-cat-inline">{categoria}</span>}
                      {conCategoria && conHcp(p) && <span className="lb-sep"> · </span>}
                      {conHcp(p) && (
                        <span className="lb-hcp-inline" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                          HCP {hcpDe(p)}
                        </span>
                      )}
                    </span>
                  )}
                </td>
                {!allCatsEmpty && (
                  <td style={{ ...tdStyle, color: 'var(--text-2)' }} className="lb-col-cat">{p.category_name ?? EMPTY}</td>
                )}
                <td style={tdNumStyle}>{played ? p.gross_total : EMPTY}</td>
                {mostrarHcp && <td style={tdNumStyle} className="lb-col-hcp">{conHcp(p) ? hcpDe(p) : null}</td>}
                {isStableford ? (
                  <td style={{ ...tdNumStyle, fontWeight: 600, fontSize: isLeader ? '16px' : undefined }}>
                    {compite ? (p.points_total ?? 0) : EMPTY}
                  </td>
                ) : (
                  <>
                    {!sinNeto && <td style={tdNumStyle}>{played && p.net_total != null ? p.net_total : EMPTY}</td>}
                    <td style={{
                      ...tdNumStyle,
                      fontWeight: isLeader ? 700 : 600,
                      fontSize: isLeader ? '16px' : undefined,
                      color: compite ? vsParColor(p.vs_par) : undefined,
                    }}>
                      {compite ? formatVsPar(p.vs_par) : EMPTY}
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
              {estaAbierta && tarjetas && (
                <tr data-testid="tarjeta-abierta">
                  <td colSpan={columnas + (allCatsEmpty ? 0 : 1)} style={{ padding: 0, borderBottom: '1px solid var(--border)' }}>
                    {/* `contain`: la tarjeta toma el ancho de la tabla y no mueve sus columnas al abrirse. */}
                    <div style={{ contain: 'inline-size', background: 'var(--surface-soft)', padding: '8px 12px 16px' }}>
                      {tarjetas.totalRondas > 1 && <p style={{ margin: '4px 0 8px', fontSize: '13px', fontWeight: 600, color: 'var(--text-2)' }}>Ronda {p.tarjeta?.ronda}</p>}
                      <div style={{ maxWidth: '640px' }}><Scorecard {...tarjeta} rotulos tablaStableford={tarjetas.tablaStableford} /></div>
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            )
          })}
        </tbody>
      </table>

      <NotaDelDesempate texto={notaDelTablero({
        filas: sorted.map((p) => ({ claveEmpate: p.clave_empate })), formato: format, modo: sinNeto ? 'gross' : modo, holeCount,
      })} />

      {/* Mobile-first, por ancho de la CAJA (no del viewport; la hoja «Ver ejemplo» la pinta más angosta): por defecto
          compacto (padding 4 px, encabezados en tipo oración, nombre sin "(M)"/"(F)"), y desde 640 px de caja se
          restaura lo ancho. Lo que no cabe se reacomoda, nunca se pierde, y sale exactamente una vez:
          - Cat: columna desde 420 px de caja; más angosto va en la segunda línea bajo el nombre («Primera»).
          - HCP: columna, salvo con 7 columnas bajo 360 px (todo teléfono: igual en el en vivo a 390 que en la hoja
            «Ver ejemplo») o con cualquier tabla bajo 320 px; ahí va en la segunda línea («Primera · HCP 12.4»), y
            bajo 320 px en su propia línea, sin el «·» (no cabe al lado de una categoría larga).
          Un navegador sin container queries queda en compacto: Cat en la línea y HCP en columna. */}
      <style>{`
        .lb-individual table { --lb-pad-x: 4px; }
        .lb-se-abre { cursor: pointer; }
        .lb-se-abre:active > td { background: var(--surface-soft); }
        @media (hover: hover) { .lb-se-abre:hover > td { background: var(--surface-soft); } }
        .leaderboard-hcp-full, .leaderboard-name-full, .leaderboard-apar-full { display: none; }
        .lb-col-cat { display: none; }
        .lb-hcp-inline, .lb-sep { display: none; }
        @container lb-individual (min-width: 420px) {
          .lb-col-cat { display: table-cell; }
          .lb-cat-inline { display: none; }
        }
        @container lb-individual (min-width: 640px) {
          .lb-individual table { --lb-pad-x: 8px; }
          .lb-individual thead { text-transform: uppercase; letter-spacing: 0.04em; }
          .leaderboard-hcp-full, .leaderboard-name-full, .leaderboard-apar-full { display: inline; }
          .leaderboard-hcp-short, .leaderboard-name-short, .leaderboard-apar-short { display: none; }
        }
        @container lb-individual (max-width: 359.98px) {
          .lb-muchas-columnas .lb-col-hcp { display: none; }
          .lb-muchas-columnas .lb-hcp-inline, .lb-muchas-columnas .lb-sep { display: inline; }
        }
        @container lb-individual (max-width: 319.98px) {
          .lb-col-hcp { display: none; }
          /* Dos clases, como la regla de 360 (con 7 columnas), y después: gana en cualquier tabla. */
          .lb-individual .lb-hcp-inline { display: block; }
          .lb-individual .lb-sep { display: none; }
        }
      `}</style>
    </div>
  )
}
