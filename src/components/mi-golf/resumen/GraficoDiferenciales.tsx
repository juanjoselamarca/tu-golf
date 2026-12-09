// «Diferenciales»: la tendencia en una línea y un punto por ronda que cuenta para el índice
// (`serieDeDiferenciales`, el mismo predicado que la tendencia), con la línea del índice
// Golfers+ de referencia. Curva monótona: entre dos rondas nunca dibuja un valor que no hubo.
import { TrendingDown, TrendingUp } from '@/components/icons'
import type { GraficoVM, TendenciaVM } from '@/lib/mi-golf/view-models'
import { trazoMonotono } from '@/lib/graficos/curva-monotona'
import { formatDate } from '@/lib/format'
import { formatearIndice } from '@/golf/handicap-index-range'
import { PASO_EJE_Y, MINIMO_PUNTOS_DEL_GRAFICO } from '@/golf/stats/serie-diferenciales'
import { BloqueError, H2, SECCION, SECUNDARIO } from './piezas'

const W = 358
const H = 168
const IZQ = 6
const DER = 34
const ARRIBA = 26
const ABAJO = 24

/**
 * La etiqueta de la línea del índice va bajo la línea; si ahí choca con las fechas del eje X,
 * va encima.
 */
function etiquetaReferencia(yLinea: number): number {
  return yLinea + 17 > H - ABAJO - 2 ? yLinea - 7 : yLinea + 17
}

/** Marcas del eje Y: múltiplos del paso; con más de tres, una sí y una no (siempre los extremos). */
export function marcasDelEje(min: number, max: number): number[] {
  const todas: number[] = []
  for (let v = min; v <= max; v += PASO_EJE_Y) todas.push(v)
  if (todas.length <= 3) return todas
  return todas.filter((_, i) => i % 2 === 0 || i === todas.length - 1)
}

function Tendencia({ t }: { t: TendenciaVM }) {
  if (t.estado !== 'ok') return null
  const icono =
    t.sentido === 'sube' ? <TrendingUp aria-hidden size={18} strokeWidth={1.75} style={{ color: 'var(--error-fg)', flex: 'none' }} />
      : t.sentido === 'baja' ? <TrendingDown aria-hidden size={18} strokeWidth={1.75} style={{ color: 'var(--status-live-fg)', flex: 'none' }} />
        : null
  return (
    <p style={{ ...SECUNDARIO, display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 0' }}>
      {icono}
      {t.texto}
    </p>
  )
}

function Grafico({ g }: { g: Extract<GraficoVM, { estado: 'ok' }> }) {
  const { puntos, referencia, rangoY } = g
  const x = (i: number) => IZQ + (i * (W - IZQ - DER)) / (puntos.length - 1)
  const y = (v: number) => ARRIBA + ((rangoY.max - v) / (rangoY.max - rangoY.min)) * (H - ARRIBA - ABAJO)
  const xy = puntos.map((p, i) => ({ x: x(i), y: y(p.diferencial) }))
  const linea = trazoMonotono(xy)
  const ultimo = xy[xy.length - 1]
  const valorUltimo = puntos[puntos.length - 1].diferencial
  // La etiqueta del último punto va del lado contrario a la línea que llega.
  const etiquetaY = puntos[puntos.length - 2].diferencial > valorUltimo ? ultimo.y + 22 : ultimo.y - 12
  const medio = Math.floor(puntos.length / 2)
  const fechas: [number, 'start' | 'middle' | 'end'][] = [[0, 'start'], [medio, 'middle'], [puntos.length - 1, 'end']]
  const texto = { fontFamily: 'inherit', fontSize: 13 }
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label={`Diferenciales de tus últimas ${puntos.length} rondas que cuentan para el índice; la última, ${formatearIndice(valorUltimo)}`}
      style={{ display: 'block', marginTop: 12, maxWidth: W }}
    >
      {marcasDelEje(rangoY.min, rangoY.max).map((v) => (
        <g key={v}>
          <line x1={IZQ} x2={W - DER} y1={y(v)} y2={y(v)} stroke="var(--surface-border)" />
          <text x={W - DER + 8} y={y(v) + 4} fill="var(--text-3)" {...texto}>{v}</text>
        </g>
      ))}
      <path d={`${linea} L${ultimo.x},${H - ABAJO} L${xy[0].x},${H - ABAJO} Z`} fill="var(--brand-on-bg)" fillOpacity={0.1} />
      {referencia != null && (
        <line x1={IZQ} x2={W - DER} y1={y(referencia)} y2={y(referencia)} stroke="var(--text)" strokeDasharray="3 4" strokeOpacity={0.55} />
      )}
      <path d={linea} fill="none" stroke="var(--brand-on-bg)" strokeWidth={2.25} strokeLinecap="round" />
      {xy.slice(0, -1).map((p, i) => <circle key={puntos[i].id} cx={p.x} cy={p.y} r={2.75} fill="var(--brand-on-bg)" />)}
      {/* Encima de la curva, con halo del fondo: se lee aunque la línea pase por debajo. */}
      {referencia != null && (
        <text x={IZQ} y={etiquetaReferencia(y(referencia))} fill="var(--text-2)" stroke="var(--bg)" strokeWidth={4} paintOrder="stroke" {...texto}>
          Índice Golfers+ {formatearIndice(referencia)}
        </text>
      )}
      <circle cx={ultimo.x} cy={ultimo.y} r={5} fill="var(--brand-on-bg)" stroke="var(--bg)" strokeWidth={2.5} />
      <text
        x={ultimo.x - 10} y={etiquetaY} textAnchor="end" fill="var(--text)" stroke="var(--bg)" strokeWidth={4} paintOrder="stroke"
        style={{ fontSize: 14, fontWeight: 600 }}
      >{formatearIndice(valorUltimo)}</text>
      {fechas.map(([i, ancla]) => (
        <text key={i} x={x(i)} y={H - 4} textAnchor={ancla} fill="var(--text-3)" {...texto}>{formatDate(puntos[i].played_at, 'dia-mes')}</text>
      ))}
    </svg>
  )
}

export function GraficoDiferenciales({ grafico, tendencia }: { grafico: GraficoVM; tendencia: TendenciaVM }) {
  return (
    <section aria-labelledby="mg-diferenciales" style={SECCION}>
      <h2 id="mg-diferenciales" style={H2}>Diferenciales</h2>
      <Tendencia t={tendencia} />
      {grafico.estado === 'ok' && <Grafico g={grafico} />}
      {grafico.estado === 'insuficiente' && (
        <p style={{ ...SECUNDARIO, margin: '8px 0 0' }}>
          Cuando tengas {MINIMO_PUNTOS_DEL_GRAFICO} rondas que cuenten para tu índice, aquí verás tus diferenciales.
        </p>
      )}
      {grafico.estado === 'error' && <BloqueError>No pudimos cargar tus rondas. Vuelve a intentarlo en un rato.</BloqueError>}
    </section>
  )
}
