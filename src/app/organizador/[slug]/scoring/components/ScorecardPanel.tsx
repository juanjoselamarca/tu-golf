// Tarjeta del jugador seleccionado: totales en vivo, grilla de scores por hoyo,
// stats opcionales (colapsable) y finalización de la ronda.

import { useState } from 'react'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { isStablefordFormat, resolveFormatoJuego } from '@/golf/formats'
import type { CourseHole } from '@/golf/leaderboard/types'
import { resolveLegacyPlayerName } from '@/golf/leaderboard/board-rules'
import type { ScoringTournament } from '@/lib/data/tournaments/scoring'
import { isClosedRoundStatus } from '../hooks/useScoringData'
import type { UseScoreEntryReturn } from '../hooks/useScoreEntry'
import { scoreChipStyle } from '@/lib/score-tokens'
import { FONT_SIZE } from '@/lib/font-size'
import { ChevronRight } from '@/components/icons'
import { HoleStatsTable } from './HoleStatsTable'
import { AvisoJugadorSinTarjeta, casoSinTarjeta } from './AvisoJugadorSinTarjeta'
import { rotuloEstado, textoAvisoGrupo, textoBotonCierre, textoSalidaRechazo } from './texto-guardado'
import { esRechazoPermanente } from '@/lib/api/respuesta-score'
import { MARCA_ESTADO, TEXTO_SOBRE_SOLIDO } from './marca-estado'
import type { useCrearTarjeta } from '../hooks/useCrearTarjeta'

/**
 * Grilla de hoyos: las columnas que quepan con casillas de 44 px o más, nunca más de 9 (en ancho, una fila por
 * vuelta). A 390 px son 6 por fila: antes eran siempre 9 y los hoyos 7-9 y 16-18 quedaban fuera de la pantalla.
 * El píxel de más evita que un redondeo del navegador deje 8 columnas en vez de 9.
 */
const SEPARACION_GRILLA = 6
const COLUMNAS_GRILLA = `repeat(auto-fill, minmax(max(44px, (100% - ${8 * SEPARACION_GRILLA + 1}px) / 9), 1fr))`

const rotuloTotal = { fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginBottom: '2px' } as const
/** Los totales van en --text (DESIGN.md §13): el color de resultado vive solo en la casilla del hoyo. */
const valorTotal = { fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)' } as const

interface ScorecardPanelProps {
  tournament: ScoringTournament
  courseHoles: CourseHole[]
  holeCount: number
  entry: UseScoreEntryReturn
  /** Torneo cerrado o publicado: la tarjeta se lee pero no se edita (el servidor rechazaría cada golpe). */
  soloLectura?: boolean
  /** "Crear su tarjeta" para el jugador sin tarjeta en la ronda en juego. */
  crearTarjeta?: ReturnType<typeof useCrearTarjeta>
  /** Ronda que se está viendo y si es la vigente: en una ronda pasada no se ofrece crear tarjeta. */
  ronda?: { numero: number; vigente: boolean }
}

export function ScorecardPanel({ tournament, courseHoles, holeCount, entry, soloLectura: torneoSoloLectura = false, crearTarjeta, ronda = { numero: 1, vigente: true } }: ScorecardPanelProps) {
  // Mismo rótulo y formato que el panel de jugadores: Índice en WHS, HCP en el resto.
  const presentacionHcp = presentacionHandicapInscrito(tournament.hcp_calc_mode)
  const [showStats, setShowStats] = useState(false)
  const {
    selectedPlayer, selectedRound, holes, currentScores, vista, cierre,
    allFilled, parJugado, grossTotal, outGross, inGross, netTotal,
    stablefordPtsAt, saveScore, finalizeRound, selectedId, reintentarGuardado, descartarRechazados,
  } = entry

  if (!selectedPlayer) return null

  // Hoyos de esta tarjeta que no están en la base tal como se ven (con texto, no sólo color: se lee al sol).
  // Hoyos sin guardar agrupados por estado (y motivo, si fue rechazado): un aviso por grupo, no uno por hoyo.
  const grupos: Array<{ clave: string; estado: 'sin_confirmar' | 'rechazado'; motivo: string | null; holes: number[] }> = []
  for (const h of holes) {
    const v = vista[h]
    if (!v || (v.estado !== 'sin_confirmar' && v.estado !== 'rechazado')) continue
    const clave = `${v.estado}:${v.motivo ?? ''}`
    const g = grupos.find((x) => x.clave === clave)
    if (g) g.holes.push(h)
    else grupos.push({ clave, estado: v.estado, motivo: v.motivo, holes: [h] })
  }
  const cierreEsta = cierre != null && cierre.roundId === selectedRound?.id

  const roundClosed = isClosedRoundStatus(selectedRound?.status)
  // Sin tarjeta en la ronda en juego no hay dónde guardar: la grilla no se edita y el aviso ofrece crearla.
  const sinTarjeta = !selectedRound
  const soloLectura = torneoSoloLectura || sinTarjeta
  // Mientras la tarjeta carga (o se cierra) la grilla no se edita: "lo que había" todavía no se sabe.
  const bloqueada = soloLectura || !entry.editable
  // Quien no juega esta ronda (WD/DQ/pendiente, o no jugó una ronda pasada) no tiene tarjeta por llenar: sin grilla.
  // Con el torneo cerrado o publicado no se crea tarjeta: el aprobado sin ella "no jugó la ronda N" (antes
  // quedaba una grilla vacía sin explicación, Fable #829).
  const sinGrilla = sinTarjeta && casoSinTarjeta(selectedPlayer.status, ronda.vigente, !torneoSoloLectura) !== 'crear'

  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '14px', overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--surface-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <span style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>{resolveLegacyPlayerName(selectedPlayer)}</span>
          <span style={{ color: 'var(--text-2)', fontSize: '13px', marginLeft: '10px' }}>{presentacionHcp.rotulo} {selectedPlayer.handicap_at_registration != null ? presentacionHcp.formatear(selectedPlayer.handicap_at_registration) : '—'}</span>
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end' }}>
          {holeCount === 18 && grossTotal > 0 && (
            <div className="num" style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', alignSelf: 'center' }}>
              {outGross}+{inGross}
            </div>
          )}
          <div style={{ textAlign: 'center' }}>
            <div style={rotuloTotal}>GROSS</div>
            <div className="num" style={valorTotal}>{grossTotal || '—'}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={rotuloTotal}>NET</div>
            {/* netTotal son GOLPES netos (gross − golpes recibidos), igual que GROSS:
                se muestra como golpes. Antes se formateaba como vs par ("+30" para
                38 gross con 8 golpes recibidos). */}
            <div className="num" style={valorTotal}>
              {grossTotal ? netTotal : '—'}
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={rotuloTotal}>vs PAR</div>
            <div className="num" style={valorTotal}>
              {grossTotal ? (() => {
                const vp = grossTotal - parJugado
                return vp <= 0 ? String(vp) : `+${vp}`
              })() : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* "No juega"/"no jugó" se dice siempre; "Crear su tarjeta" solo con el torneo recibiendo golpes. */}
      {sinTarjeta && (sinGrilla || crearTarjeta) && (
        <AvisoJugadorSinTarjeta
          nombre={resolveLegacyPlayerName(selectedPlayer)} status={selectedPlayer.status} ronda={ronda} admiteTarjetas={!torneoSoloLectura}
          creando={crearTarjeta?.creando ?? false} resultado={crearTarjeta?.resultado ?? null}
          crear={() => { void crearTarjeta?.crear() }}
        />
      )}

      {!sinGrilla && (<>
      {/* Grilla de scores — todos los hoyos a la vista, sin scroll lateral, con casillas >= 44px (dedo con guante). */}
      <div style={{ padding: '16px' }}>
        <div data-testid="grilla-hoyos" style={{ display: 'grid', gridTemplateColumns: COLUMNAS_GRILLA, gap: SEPARACION_GRILLA }}>
        {holes.map((holeNum) => {
          const hole = courseHoles.find((h) => h.numero === holeNum)
          const par = hole?.par ?? 4
          const gross = currentScores[holeNum]
          const haScore = gross != null
          const estadoHoyo = vista[holeNum]?.estado ?? 'limpio'
          const marca = MARCA_ESTADO[estadoHoyo]
          // Tokens que siguen el tema: con la paleta oscura fija, la casilla de un par no se veía en claro.
          const resultado = haScore ? scoreChipStyle(gross, par) : null

          return (
            <div
              key={holeNum}
              className="casilla-hoyo"
              style={{
                background: marca?.bg ?? resultado?.background ?? 'var(--surface-soft)',
                color: resultado?.color,
                border: marca?.border ?? resultado?.border ?? '1px solid var(--surface-border)',
                borderRadius: '8px',
                padding: '6px 2px',
                textAlign: 'center',
                minWidth: '44px',
                minHeight: '44px',
              }}
            >
              <div style={{ fontSize: FONT_SIZE.caption, fontWeight: 600, lineHeight: 1.3, color: 'var(--text)' }}>H{holeNum}</div>
              <div style={{ fontSize: FONT_SIZE.caption, lineHeight: 1.3, color: 'var(--text)' }}>P{par}</div>
              <input
                className="num"
                type="number"
                min={1}
                max={19}
                inputMode="numeric"
                defaultValue={gross ?? ''}
                key={`${selectedId}-${holeNum}-${gross}`}
                readOnly={bloqueada}
                aria-label={`Golpes del hoyo ${holeNum}${marca ? ` (${rotuloEstado(estadoHoyo)?.toLowerCase()})` : ''}`}
                onBlur={(e) => { if (!bloqueada) saveScore(holeNum, e.target.value) }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--text)',
                  textAlign: 'center',
                  fontSize: FONT_SIZE.h2,
                  fontWeight: 700,
                  padding: 0,
                  minHeight: '44px',
                  cursor: bloqueada ? 'default' : 'text',
                  appearance: 'textfield',
                }}
                placeholder="—"
              />
              {marca && (marca.solido ? (
                <div aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: '22px', height: '22px', borderRadius: '11px', background: marca.solido, color: TEXTO_SOBRE_SOLIDO, fontSize: '16px', fontWeight: 800, lineHeight: 1 }}>{marca.glifo}</div>
              ) : (
                <div aria-hidden="true" style={{ fontSize: '16px', fontWeight: 700, color: marca.fg, lineHeight: 1 }}>{marca.glifo}</div>
              ))}
              {haScore && isStablefordFormat(resolveFormatoJuego(tournament)) && (() => {
                const pts = stablefordPtsAt(holeNum, gross)
                return (
                  <div className="num" style={{ fontSize: FONT_SIZE.caption, color: 'var(--text)', whiteSpace: 'nowrap' }}>
                    {pts} pt{pts !== 1 ? 's' : ''}
                  </div>
                )
              })()}
            </div>
          )
        })}
        </div>
      </div>

      {grupos.length > 0 && (
        <div role="status" style={{ padding: '0 20px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {grupos.map((g) => {
            const marca = MARCA_ESTADO[g.estado]!
            const texto = textoAvisoGrupo(g.holes, g.estado, g.motivo)
            const boton = { minHeight: '44px', borderRadius: '8px', border: marca.border, background: marca.bg, color: marca.fg, fontSize: '14px', fontWeight: 600, padding: '8px 12px', cursor: 'pointer' } as const
            // Un aviso por grupo. Sin confirmar: el toque reintenta. Rechazado: reintentar (si el organizador lo
            // arregló, p. ej. reabrió la tarjeta) y, sólo con motivo permanente, descartar ESTE grupo (vuelve a lo
            // guardado). Sesión vencida o sin permiso no se descartan: se dice cómo salir.
            const salida = g.estado === 'rechazado' ? textoSalidaRechazo(g.motivo) : null
            return g.estado === 'sin_confirmar' ? (
              <button key={g.clave} type="button" onClick={() => reintentarGuardado(selectedRound?.id)} style={{ ...boton, textAlign: 'left' }}>
                {texto} · Reintentar
              </button>
            ) : (
              <div key={g.clave} style={{ border: marca.border, background: marca.bg, borderRadius: '8px', padding: '8px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span style={{ color: marca.fg, fontSize: '14px', fontWeight: 600, flex: '1 1 160px' }}>
                  {texto}
                  {salida && <span style={{ display: 'block', fontWeight: 400, marginTop: '4px' }}>{salida}</span>}
                </span>
                <button type="button" onClick={() => reintentarGuardado(selectedRound?.id)} style={{ ...boton, background: 'transparent' }}>Reintentar</button>
                {esRechazoPermanente(g.motivo) && (
                  <button type="button" onClick={() => { if (selectedRound) void descartarRechazados(selectedRound.id, g.holes) }} style={{ ...boton, background: 'transparent' }}>Descartar</button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Estadísticas adicionales (colapsable) */}
      <div style={{ borderTop: '1px solid var(--surface-soft)' }}>
        <button
          type="button"
          onClick={() => setShowStats(!showStats)}
          style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', padding: '12px 16px', minHeight: '44px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-2)', fontSize: FONT_SIZE.small, textAlign: 'left' }}
          aria-expanded={showStats}
        >
          <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, transition: 'transform 200ms', transform: showStats ? 'rotate(90deg)' : 'none' }} />
          Estadísticas adicionales — Putts · Fairway · GIR (opcional)
        </button>
        {showStats && (
          <fieldset disabled={bloqueada} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            {/* Remonta por ronda: lo tecleado en putts (borrador sin salir del campo) no pasa a otra tarjeta. */}
            <HoleStatsTable key={selectedRound?.id ?? 'sin-ronda'} courseHoles={courseHoles} entry={entry} />
          </fieldset>
        )}
      </div>

      </>)}
      {sinGrilla && <div style={{ height: 16 }} />}

      {/* Finalizar */}
      {allFilled && !roundClosed && !soloLectura && (
        <div style={{ padding: '16px 20px', borderTop: '1px solid var(--surface-border)', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={() => { void finalizeRound() }}
            disabled={cierre != null}
            style={{
              background: 'var(--brand)',
              color: 'var(--brand-dark)',
              fontWeight: 700,
              fontSize: FONT_SIZE.body,
              padding: '12px 28px',
              minHeight: '44px',
              borderRadius: '8px',
              border: 'none',
              cursor: cierre ? 'not-allowed' : 'pointer',
              opacity: cierre ? 0.8 : 1,
            }}
          >
            {textoBotonCierre(cierre, cierreEsta)}
          </button>
        </div>
      )}
      {roundClosed && (
        <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(22,163,74,0.2)', background: 'var(--status-live-bg)', textAlign: 'center', color: 'var(--status-live-fg)', fontSize: '14px' }}>
          ✓ Ronda finalizada
        </div>
      )}
    </div>
  )
}
