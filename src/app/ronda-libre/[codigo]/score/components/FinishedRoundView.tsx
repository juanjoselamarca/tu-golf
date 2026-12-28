'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { publishRound } from '@/lib/data/rounds'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { hoyosDeLaRonda, hoyosPorNumero, etiquetaDeMitad } from '@/golf/core/hoyos-jugados'
import { generarShareCard } from '@/lib/share-card'
import { vsParEnPalabras } from '@/constants/golf'
import type { ShareCardData } from '@/lib/share-card'
import type { MatchResult } from '@/golf/formats/match-play'
import { golpesDelMatchEnHoyo } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RondaLibre, Jugador, HoleData } from '@/types/ronda'
import { ShareSheet } from '@/components/share/ShareSheet'
import { ShareToast } from '@/components/share/ShareToast'
import { buildRoundShare } from '@/golf/share/payload'
import type { SharePayload } from '@/golf/share/types'
import { SITE_URL, SITE_DOMAIN } from '@/lib/site-url'
import { BRAND } from '@/golf/share/copy'

interface FinishedRoundViewProps {
  ronda: RondaLibre
  finalScore: { gross: number; totalPar: number }
  historicalRoundId: string | null
  activeJugadorId: string | null
  jugadores: Jugador[]
  scores: Record<string, Record<number, number>>
  parMap: Record<number, number>
  playerHcp: Record<string, number>
  holeDataMap: Record<number, HoleData>
  codigo: string
  showStableford: boolean
  /** Neto y sin índice (`useScoreboardCalc`): compite solo en gross, así que sus birdies son los gross. */
  soloGross: boolean
  totalStableford: number
  isMatchPlay: boolean
  matchResult: MatchResult | null
  onContinueScoring: () => void
}

export function FinishedRoundView(props: FinishedRoundViewProps) {
  const {
    ronda, finalScore, historicalRoundId, activeJugadorId,
    scores, parMap, playerHcp, holeDataMap, codigo,
    showStableford, soloGross, totalStableford,
    isMatchPlay, matchResult,
    onContinueScoring,
  } = props

  const [shareOpen, setShareOpen] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [shareLoading, setShareLoading] = useState(false)
  const [pendingPayload, setPendingPayload] = useState<SharePayload | null>(null)

  const diff = finalScore.gross - finalScore.totalPar
  const diffLabel = vsParEnPalabras(diff)
  const diffColor = diff < 0 ? 'var(--birdie)' : diff === 0 ? 'var(--par)' : 'var(--double)'

  // Count birdies/eagles — usa scores netos cuando el modo es neto
  const playerScores = activeJugadorId ? (scores[activeJugadorId] ?? {}) : {}
  // En neto y sin índice el scorer cuenta golpes (`useScoreboardCalc`): la tarjeta final también.
  const isStableford = showStableford
  const isNeto = ronda?.modo_juego === 'neto'
  const shareHcp = activeJugadorId ? (playerHcp[activeJugadorId] ?? 0) : 0
  // SI normalizado (permutación 1..N) para alocar golpes al contar birdies netos:
  // el SI de catálogo puede ser 18h-impar en una ronda de 9h y perder golpes. No-op
  // si ya es permutación válida. No cambia el SI que se muestra.
  // Rankea SÓLO los hoyos jugados (un 9h desde el 10 son los 10-18, no los 1-9).
  const totalHoles = ronda?.holes ?? 18
  const hoyosJugados = hoyosDeLaRonda(ronda?.hoyo_inicio, totalHoles)
  const siAllocMap = normalizedStrokeIndexByHole(
    Object.entries(holeDataMap).map(([num, hd]) => ({ numero: Number(num), stroke_index: hd.stroke_index })),
    totalHoles,
    hoyosJugados,
  )
  let birdieCount = 0, eagleCount = 0
  Object.entries(playerScores).forEach(([h, s]) => {
    const p = parMap[parseInt(h)] ?? 4
    let scoreForStats = s
    if (isMatchPlay) {
      // Match play: el neto es el del MATCH (diferencia de CH, tabla de SI del match), el mismo que pinta el
      // scorer (LB-2, Fable #950 P2-g); nunca el CH completo de cada uno. Sin match calculable, bruto.
      const golpes = matchResult && activeJugadorId
        ? golpesDelMatchEnHoyo(matchResult, ronda?.ronda_libre_jugadores ?? [], activeJugadorId, parseInt(h)) ?? 0
        : 0
      scoreForStats = s - golpes
    } else if (isNeto && !soloGross) {
      const si = siAllocMap[parseInt(h)] ?? holeDataMap[parseInt(h)]?.stroke_index ?? parseInt(h)
      scoreForStats = s - strokesRecibidosEnHoyo(shareHcp, si, ronda?.holes ?? 18)
    }
    if (scoreForStats === p - 1) birdieCount++
    if (scoreForStats <= p - 2) eagleCount++
  })

  // Mini scorecard: hoyos jugados por número (OUT = primera mitad, IN = segunda).
  const holeNums = hoyosPorNumero(hoyosJugados)
  const etiquetaPrimera = etiquetaDeMitad(holeNums.slice(0, 9))

  const handleShareCard = async () => {
    if (!ronda || !activeJugadorId) return
    const jugador = (ronda.ronda_libre_jugadores ?? []).find(j => j.id === activeJugadorId)
    const playerName = jugador?.nombre ?? 'Jugador'
    const vsParStr = diff === 0 ? 'Par' : diff > 0 ? `+${diff}` : String(diff)

    setShareLoading(true)
    try {
      // Compartir = publicar la tarjeta. RLS `own_rounds` es el portón real. Si no
      // se publicó (sin señal, RLS), el link abriría "Tarjeta no encontrada": se
      // cae a la imagen, que se comparte igual sin depender de la tarjeta pública.
      if (historicalRoundId && await publishRound(createClient(), historicalRoundId)) {
        const tarjetaUrl = `${SITE_URL}/tarjeta/${historicalRoundId}`
        const payload: SharePayload = isStableford
          ? { title: `Mi ronda — ${BRAND}`, text: `Jugué ${totalStableford} pts en ${ronda.course_name}. ${BRAND} — ${SITE_DOMAIN}`, url: tarjetaUrl }
          : buildRoundShare({ gross: finalScore.gross, vsParLabel: vsParStr, courseName: ronda.course_name, url: tarjetaUrl })
        setPendingPayload(payload)
        setShareOpen(true)
        return
      }

      // Fallback: sin tarjeta publicada, generamos imagen canvas y compartimos desde SITE_URL.
      const shareData: ShareCardData = {
        tipo: 'ronda_libre',
        ganador: playerName,
        esEmpate: false,
        scoreGross: isStableford ? totalStableford : finalScore.gross,
        scoreDiff: isStableford ? 0 : diff,
        courseName: ronda.course_name,
        fecha: new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }),
        birdies: birdieCount,
        eagles: eagleCount,
        scoresByHole: playerScores,
        parsByHole: parMap,
        holesPlayed: totalHoles,
        hoyos: hoyosJugados,
        // Sin índice compitió solo en gross: la imagen no dice «puntos» ni «Neto» sobre sus golpes.
        formato_juego: soloGross ? 'stroke_play' : ronda.formato_juego,
        modo_juego: soloGross ? 'gross' : ronda.modo_juego,
        matchResult: isMatchPlay && matchResult ? matchResult.display : undefined,
        stablefordPoints: isStableford ? totalStableford : undefined,
      }
      const blob = await generarShareCard(shareData)
      const image = { blob, filename: 'golfers-tarjeta.png' }
      const payload: SharePayload = isStableford
        ? { title: `Mi ronda — ${BRAND}`, text: `Jugué ${totalStableford} pts en ${ronda.course_name}. ${BRAND} — ${SITE_DOMAIN}`, url: SITE_URL, image }
        : buildRoundShare({ gross: finalScore.gross, vsParLabel: vsParStr, courseName: ronda.course_name, url: SITE_URL, image })
      setPendingPayload(payload)
      setShareOpen(true)
    } finally {
      setShareLoading(false)
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 200, overflow: 'auto',
      background: 'radial-gradient(ellipse at 50% 20%, rgba(10,31,18,0.97) 0%, rgba(8,12,16,0.99) 100%)',
    }}>
      {/* Confetti particles */}
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        {Array.from({ length: 30 }, (_, i) => (
          <div key={i} style={{
            position: 'absolute',
            left: `${Math.random() * 100}%`,
            top: '-20px',
            width: Math.random() > 0.5 ? `${6 + Math.random() * 6}px` : `${4 + Math.random() * 4}px`,
            height: `${6 + Math.random() * 8}px`,
            borderRadius: Math.random() > 0.5 ? '50%' : '2px',
            backgroundColor: ['#c9a84c', '#14B3D9', '#ffffff', '#d4a843', '#0B6BA6'][Math.floor(Math.random() * 5)],
            animation: `confettiFall ${2 + Math.random() * 2}s ${Math.random() * 2.5}s ease-in forwards`,
          }} />
        ))}
      </div>

      <div style={{ position: 'relative', maxWidth: '400px', margin: '0 auto', padding: '32px 20px', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        {/* Trophy */}
        <div style={{ fontSize: '72px', marginBottom: '8px', animation: 'trophyBounce 0.8s cubic-bezier(0.34,1.56,0.64,1) forwards' }}>{'🏆'}</div>

        {/* Title */}
        <div style={{ fontSize: '12px', color: 'var(--brand-on-bg)', textTransform: 'uppercase', letterSpacing: '3px', marginBottom: '4px' }}>Ronda completada</div>

        {/* Score big */}
        <div style={{ fontSize: '72px', fontWeight: 900, color: diffColor, lineHeight: 1, marginBottom: '4px', textShadow: `0 0 40px ${diffColor}40` }}>
          {finalScore.gross}
        </div>
        <div style={{ fontSize: '16px', fontWeight: 600, color: diffColor, marginBottom: '4px' }}>{diffLabel}</div>
        <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.4)', marginBottom: '20px' }}>{ronda?.course_name}</div>

        {/* Stats pills */}
        {(eagleCount > 0 || birdieCount > 0) && (
          <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', fontSize: '14px' }}>
            {eagleCount > 0 && <span style={{ color: 'var(--eagle)' }}>{eagleCount} eagle{eagleCount > 1 ? 's' : ''}</span>}
            {birdieCount > 0 && <span style={{ color: 'var(--birdie)' }}>{birdieCount} birdie{birdieCount > 1 ? 's' : ''}</span>}
          </div>
        )}

        {/* Mini-análisis inteligente post-ronda */}
        {(() => {
          const par3s: number[] = [], par4s: number[] = [], par5s: number[] = []
          holeNums.forEach(h => {
            const s = playerScores[h]; const p = parMap[h] ?? 4
            if (s == null) return
            const d = s - p
            if (p === 3) par3s.push(d)
            else if (p === 4) par4s.push(d)
            else if (p >= 5) par5s.push(d)
          })
          const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0
          const best = [
            { label: 'Par 3', avg: avg(par3s), count: par3s.length },
            { label: 'Par 4', avg: avg(par4s), count: par4s.length },
            { label: 'Par 5', avg: avg(par5s), count: par5s.length },
          ].filter(x => x.count > 0).sort((a, b) => a.avg - b.avg)

          const front9Diff = holeNums.slice(0, 9).reduce((sum, h) => sum + ((playerScores[h] ?? parMap[h] ?? 4) - (parMap[h] ?? 4)), 0)
          const back9Diff = totalHoles > 9 ? holeNums.slice(9, 18).reduce((sum, h) => sum + ((playerScores[h] ?? parMap[h] ?? 4) - (parMap[h] ?? 4)), 0) : null

          if (best.length === 0) return null
          return (
            <div style={{ width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', padding: '14px 16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '10px' }}>Análisis rápido</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {best[0] && (
                  <div style={{ fontSize: '13px', color: 'var(--birdie)' }}>
                    Tu fortaleza: {best[0].label} ({best[0].avg <= 0 ? `${best[0].avg.toFixed(1)} vs par` : `+${best[0].avg.toFixed(1)} vs par`})
                  </div>
                )}
                {best.length > 1 && best[best.length - 1].avg > 0.5 && (
                  <div style={{ fontSize: '13px', color: 'var(--bogey)' }}>
                    A mejorar: {best[best.length - 1].label} (+{best[best.length - 1].avg.toFixed(1)} vs par)
                  </div>
                )}
                {back9Diff !== null && Math.abs(front9Diff - back9Diff) >= 3 && (
                  <div style={{ fontSize: '13px', color: front9Diff < back9Diff ? 'var(--birdie)' : 'var(--double)' }}>
                    {front9Diff < back9Diff ? `Ida más fuerte que vuelta (${front9Diff >= 0 ? '+' : ''}${front9Diff} vs ${back9Diff >= 0 ? '+' : ''}${back9Diff})` : `Vuelta más fuerte que ida (${back9Diff >= 0 ? '+' : ''}${back9Diff} vs ${front9Diff >= 0 ? '+' : ''}${front9Diff})`}
                  </div>
                )}
              </div>
            </div>
          )
        })()}

        {/* Scorecard table with OUT/IN/TOTAL */}
        {(() => {
          const front9 = holeNums.slice(0, 9).reduce((sum, h) => sum + (playerScores[h] ?? 0), 0)
          const back9 = holeNums.slice(9, 18).reduce((sum, h) => sum + (playerScores[h] ?? 0), 0)
          const cColor = (h: number) => {
            const s = playerScores[h]; const p = parMap[h] ?? 4
            if (s == null) return 'var(--text-3)'
            const d = s - p
            if (d <= -2) return 'var(--brand-on-bg)'
            if (d === -1) return 'var(--birdie)'
            if (d === 0) return 'var(--par)'
            if (d === 1) return 'var(--bogey)'
            return 'var(--double)'
          }
          return (
            <div style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px', marginBottom: '20px', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', minWidth: '300px', borderCollapse: 'collapse' }}>
                <tbody>
                  {/* Front 9 */}
                  <tr>
                    {holeNums.slice(0, 9).map(h => (
                      <td key={h} style={{ padding: '2px 1px', textAlign: 'center', fontSize: '8px', color: 'var(--text-3)' }}>{h}</td>
                    ))}
                    <td style={{ padding: '2px 3px', textAlign: 'center', fontSize: '8px', color: 'var(--text-2)', fontWeight: 700, borderLeft: '1px solid var(--border)' }}>{etiquetaPrimera}</td>
                  </tr>
                  <tr>
                    {holeNums.slice(0, 9).map(h => (
                      <td key={h} style={{ padding: '2px 1px', textAlign: 'center' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: cColor(h) }}>{playerScores[h] ?? '·'}</span>
                      </td>
                    ))}
                    <td style={{ padding: '2px 3px', textAlign: 'center', fontSize: '13px', fontWeight: 800, color: 'var(--text)', borderLeft: '1px solid var(--border)' }}>{front9}</td>
                  </tr>
                  {/* Back 9 */}
                  {totalHoles > 9 && (
                    <>
                      <tr><td colSpan={10} style={{ padding: '3px' }} /></tr>
                      <tr>
                        {holeNums.slice(9, 18).map(h => (
                          <td key={h} style={{ padding: '2px 1px', textAlign: 'center', fontSize: '8px', color: 'var(--text-3)' }}>{h}</td>
                        ))}
                        <td style={{ padding: '2px 3px', textAlign: 'center', fontSize: '8px', color: 'var(--text-2)', fontWeight: 700, borderLeft: '1px solid var(--border)' }}>IN</td>
                      </tr>
                      <tr>
                        {holeNums.slice(9, 18).map(h => (
                          <td key={h} style={{ padding: '2px 1px', textAlign: 'center' }}>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: cColor(h) }}>{playerScores[h] ?? '·'}</span>
                          </td>
                        ))}
                        <td style={{ padding: '2px 3px', textAlign: 'center', fontSize: '13px', fontWeight: 800, color: 'var(--text)', borderLeft: '1px solid var(--border)' }}>{back9}</td>
                      </tr>
                      {/* Total */}
                      <tr>
                        <td colSpan={9} style={{ borderTop: '1px solid var(--border)', padding: '4px 0 0' }} />
                        <td style={{ borderTop: '1px solid var(--border)', padding: '4px 3px 0', textAlign: 'center', fontSize: '15px', fontWeight: 900, color: 'var(--text)' }}>{finalScore.gross}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          )
        })()}

        {/* CTAs — different for solo vs multi-player */}
        {(() => {
          const isMultiPlayer = (ronda?.ronda_libre_jugadores ?? []).length > 1
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
              {isMultiPlayer ? (
                <>
                  <Link href={`/ronda-libre/${codigo}?finished=true`} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    width: '100%', padding: '16px', background: 'linear-gradient(135deg, #c9a84c 0%, #d4a843 50%, #b8972f 100%)',
                    color: 'var(--brand-dark)', fontWeight: 700, fontSize: '16px', borderRadius: '14px', textDecoration: 'none',
                    boxShadow: '0 4px 20px rgba(201,168,76,0.4)',
                  }}>
                    Ver leaderboard en vivo
                  </Link>
                  <button onClick={() => void handleShareCard()} disabled={shareLoading} style={{
                    width: '100%', padding: '14px', background: 'var(--bg-surface)',
                    border: '1px solid var(--border)', color: 'var(--text)',
                    fontWeight: 600, fontSize: '14px', borderRadius: '12px',
                    cursor: shareLoading ? 'wait' : 'pointer', opacity: shareLoading ? 0.7 : 1,
                  }}>
                    {shareLoading ? 'Preparando...' : 'Compartir mi score'}
                  </button>
                </>
              ) : (
                <button onClick={() => void handleShareCard()} disabled={shareLoading} style={{
                  width: '100%', padding: '16px', background: 'linear-gradient(135deg, #c9a84c 0%, #d4a843 50%, #b8972f 100%)',
                  color: 'var(--brand-dark)', fontWeight: 700, fontSize: '16px', border: 'none', borderRadius: '14px',
                  cursor: shareLoading ? 'wait' : 'pointer', opacity: shareLoading ? 0.7 : 1,
                  boxShadow: '0 4px 20px rgba(201,168,76,0.4)',
                }}>
                  {shareLoading ? 'Preparando...' : 'Compartir resultado'}
                </button>
              )}
              <Link href="/coach" style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)',
                color: 'var(--brand-on-bg)', fontWeight: 600, fontSize: '14px',
                height: '52px', borderRadius: '12px', textDecoration: 'none',
              }}>
                Analizar con tAIger+
              </Link>
              <button
                onClick={onContinueScoring}
                style={{
                  width: '100%', padding: '12px',
                  background: 'none', border: 'none',
                  color: 'var(--text-3)', fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                Editar scores
              </button>
            </div>
          )
        })()}

        <p style={{ color: 'var(--text-3)', fontSize: '11px', marginTop: '16px' }}>Golfers+ · El golf amateur en español</p>
      </div>

      {/* Confetti + trophy animations */}
      <style>{`
        @keyframes confettiFall {
          0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          80% { opacity: 1; }
          100% { transform: translateY(110vh) rotate(720deg); opacity: 0; }
        }
        @keyframes trophyBounce {
          0% { transform: scale(0) rotate(-10deg); opacity: 0; }
          60% { transform: scale(1.2) rotate(5deg); opacity: 1; }
          80% { transform: scale(0.95) rotate(-2deg); }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
      `}</style>

      {pendingPayload && (
        <ShareSheet
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          payload={pendingPayload}
          onCopied={() => { setShareOpen(false); setShareCopied(true) }}
        />
      )}
      <ShareToast show={shareCopied} onDismiss={() => setShareCopied(false)} />
    </div>
  )
}
