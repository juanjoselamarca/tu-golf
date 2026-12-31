// Tabla detallada hoyo-a-hoyo del match play. Con `equipos` (copa Ryder) va con los colores de cada equipo y a
// tamaño de cancha: lienzo 10c aprobado por Juanjo.
import { ganadorDelHoyo } from '@/golf/formats/match-play'
import type { DueloDeEquipos, HoyoDelDuelo } from './MatchStrip'
import { TablaDeEquipos } from './TablaDeEquipos'

export function MatchDetailTable({ mr, nombreA, nombreB, equipos }: {
  mr: { holes: readonly HoyoDelDuelo[] }
  nombreA: string
  nombreB: string
  equipos?: DueloDeEquipos
}) {
  if (equipos) return <TablaDeEquipos holes={mr.holes} nombreA={nombreA} nombreB={nombreB} equipos={equipos} />
  return (
    <div style={{ overflowX: 'auto', marginTop: '12px', paddingTop: '8px' }}>
      <div style={{ fontSize: '13px', color: 'var(--text-3)', marginBottom: '6px', fontWeight: 600 }}>
        Detalle
      </div>
      {/* tableLayout fixed + colgroup: anchos estables (no saltan con el contenido). Fix 124. */}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '48px' }} />
          <col />
          <col style={{ width: '64px' }} />
          <col />
        </colgroup>
        <thead>
          <tr style={{ background: 'var(--bg-deep)', color: 'var(--ivory)' }}>
            <th style={{ padding: '8px 6px', textAlign: 'left', fontWeight: 600, fontSize: '13px' }}>Hoyo</th>
            <th style={{ padding: '8px 6px', textAlign: 'center', fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreA.split(' ')[0]}</th>
            <th style={{ padding: '8px 4px', textAlign: 'center', fontWeight: 600, fontSize: '13px' }}>Estado</th>
            <th style={{ padding: '8px 6px', textAlign: 'center', fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreB.split(' ')[0]}</th>
          </tr>
        </thead>
        <tbody>
          {mr.holes.filter(h => !h.afterMatchEnd && h.result !== 'not_played').map(h => {
            const winA = ganadorDelHoyo(h) === 'a'
            const winB = ganadorDelHoyo(h) === 'b'
            const stateColor = h.matchState > 0 ? 'var(--status-live-fg)' : h.matchState < 0 ? 'var(--double)' : 'var(--text-3)'
            const stateLabel = h.matchState === 0 ? 'AS' : `${Math.abs(h.matchState)}UP`

            return (
              <tr key={h.numero} style={{
                borderBottom: '1px solid var(--border)',
              }}>
                <td style={{ padding: '7px 6px', fontWeight: 600, color: 'var(--text)', fontSize: '13px' }}>
                  {h.numero}
                </td>
                <td style={{
                  padding: '7px 6px', textAlign: 'center', fontWeight: 700, fontSize: '13px',
                  color: winA ? 'var(--status-live-fg)' : 'var(--text-2)',
                  background: winA ? 'rgba(22,163,74,0.06)' : 'transparent',
                  fontVariantNumeric: 'tabular-nums lining-nums',
                }}>
                  {h.grossA ?? '—'}
                  {h.strokesA > 0 && <span style={{ color: 'var(--brand-on-bg)', marginLeft: '2px', fontSize: '13px', lineHeight: 1 }}>{'●'.repeat(h.strokesA)}</span>}
                  {h.netoA != null && h.netoA !== h.grossA && (
                    <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', marginLeft: '2px' }}>({h.netoA})</span>
                  )}
                </td>
                <td style={{ padding: '4px 2px', textAlign: 'center' }}>
                  <span style={{
                    display: 'inline-block', padding: '2px 8px', borderRadius: '10px',
                    fontSize: '13px', fontWeight: 700, color: 'var(--bg)',
                    background: stateColor, letterSpacing: '0.02em',
                    minWidth: '32px',
                  }}>
                    {stateLabel}
                  </span>
                </td>
                <td style={{
                  padding: '7px 6px', textAlign: 'center', fontWeight: 700, fontSize: '13px',
                  color: winB ? 'var(--status-live-fg)' : 'var(--text-2)',
                  background: winB ? 'rgba(22,163,74,0.06)' : 'transparent',
                  fontVariantNumeric: 'tabular-nums lining-nums',
                }}>
                  {h.grossB ?? '—'}
                  {h.strokesB > 0 && <span style={{ color: 'var(--brand-on-bg)', marginLeft: '2px', fontSize: '13px', lineHeight: 1 }}>{'●'.repeat(h.strokesB)}</span>}
                  {h.netoB != null && h.netoB !== h.grossB && (
                    <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', marginLeft: '2px' }}>({h.netoB})</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
