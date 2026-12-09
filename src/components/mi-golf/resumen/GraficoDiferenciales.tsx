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

/** Fondo del área bajo la curva (oro al 10 % sobre el fondo): el halo de un rótulo dentro del área. */
const FONDO_DEL_AREA = 'color-mix(in srgb, var(--brand-on-bg) 10%, var(--bg))'

/** Separación horizontal entre el último punto y el borde derecho de su rótulo. */
const SEPARACION_ROTULO = 10
/** Ancho estimado de un carácter del rótulo (14 px, peso 600) más el halo. */
const ANCHO_CARACTER_ROTULO = 8.5
/** Del baseline del rótulo: lo que sube la cifra (alto de la mayúscula) y lo que baja. */
const ALTO_ROTULO = 11
const BAJO_ROTULO = 3
/** Aire mínimo entre el rótulo y la línea que pasa cerca. */
const AIRE_ROTULO = 3
/** Hasta dónde puede bajar la cifra: el alto de las fechas del eje X (13 px, baseline H − 4) menos el aire. */
const PISO_ROTULO = H - 4 - 10 - AIRE_ROTULO

type Punto = { x: number; y: number }

/** ¿La línea (por tramos rectos) pasa por la franja [arriba, abajo] dentro de [x0, x1]? */
function lineaCruza(xy: readonly Punto[], x0: number, x1: number, arriba: number, abajo: number): boolean {
  const ys: number[] = []
  for (let i = 1; i < xy.length; i++) {
    const a = xy[i - 1], b = xy[i]
    if (b.x < x0 || a.x > x1) continue
    const en = (x: number) => a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)
    ys.push(en(Math.max(a.x, x0)), en(Math.min(b.x, x1)))
  }
  const dentro = ys.some((y) => y >= arriba - AIRE_ROTULO && y <= abajo + AIRE_ROTULO)
  const deLadoALado = ys.some((y) => y < arriba) && ys.some((y) => y > abajo)
  return dentro || deLadoALado
}

export type RotuloDelUltimo = { x: number; y: number; dentroDelArea: boolean }

/** Cuánto puede alejarse la cifra (en vertical) de su punto antes del último recurso. */
const ALCANCE_ROTULO = 36

/**
 * Dónde va la cifra del último punto (alineada al final en `x`). Dos anclas: a la izquierda del
 * punto (10 px) o sobre él (5 px a su derecha, antes del eje). Para cada una se prueban alturas
 * desde la del punto hacia afuera y gana la más cercana que no choca con la línea, con las fechas
 * ni con el borde. Si ninguna cabe a ≤ 36 px, sube a la izquierda hasta quedar sobre la línea.
 * `dentroDelArea`: la línea pasa por encima, así que su halo es el color del área sombreada.
 */
export function rotuloDelUltimo(xy: readonly Punto[], texto: string): RotuloDelUltimo {
  const u = xy[xy.length - 1]
  const ancho = texto.length * ANCHO_CARACTER_ROTULO
  const caja = (x: number, y: number) => ({ x0: x - ancho, arriba: y - ALTO_ROTULO, abajo: y + BAJO_ROTULO })
  const sirve = (x: number, y: number) => {
    const c = caja(x, y)
    return c.x0 >= 0 && c.arriba >= 2 && c.abajo <= PISO_ROTULO && !lineaCruza(xy, c.x0, x, c.arriba, c.abajo)
  }
  const conHalo = (x: number, y: number): RotuloDelUltimo => {
    const c = caja(x, y)
    const medio = Math.min((c.x0 + x) / 2, u.x)
    const i = Math.max(1, xy.findIndex((p) => p.x >= medio))
    const a = xy[i - 1], b = xy[i]
    const yLinea = a.y + ((b.y - a.y) * (medio - a.x)) / (b.x - a.x)
    return { x, y, dentroDelArea: yLinea < c.arriba }
  }
  const anclas = [u.x - SEPARACION_ROTULO, u.x + 5]
  // De la altura del punto hacia afuera: 4 (centrada), luego alternando abajo/arriba.
  for (let d = 0; d <= ALCANCE_ROTULO; d++) {
    for (const y of [u.y + 4 + d, u.y + 4 - d, u.y - d]) {
      if (Math.abs(y - u.y) > ALCANCE_ROTULO) continue
      for (const x of anclas) {
        // Sobre el punto (ancla derecha) solo por encima: de lo contrario tapa el punto.
        // (el punto mide 5 px de radio más 2.5 de borde).
        if (x > u.x && y + BAJO_ROTULO > u.y - 8) continue
        if (sirve(x, y)) return conHalo(x, y)
      }
    }
  }
  // Último recurso: a la izquierda, subiendo hasta quedar sobre la línea.
  const x1 = u.x - SEPARACION_ROTULO
  let y = u.y - 12
  while (y - ALTO_ROTULO > 2 && lineaCruza(xy, x1 - ancho, x1, y - ALTO_ROTULO, y + BAJO_ROTULO)) y -= 2
  return { x: x1, y, dentroDelArea: false }
}

/** Puntos de la serie en coordenadas del dibujo (de IZQ a W − DER, parejos). */
export function coordenadasDelGrafico(valores: readonly number[], rango: { min: number; max: number }): Punto[] {
  return valores.map((v, i) => ({ x: IZQ + (i * (W - IZQ - DER)) / (valores.length - 1), y: yDelValor(v, rango) }))
}

/** Posición vertical de un valor en el gráfico. */
export function yDelValor(v: number, rango: { min: number; max: number }): number {
  return ARRIBA + ((rango.max - v) / (rango.max - rango.min)) * (H - ARRIBA - ABAJO)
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
  const y = (v: number) => yDelValor(v, rangoY)
  const xy = coordenadasDelGrafico(puntos.map((p) => p.diferencial), rangoY)
  const linea = trazoMonotono(xy)
  const ultimo = xy[xy.length - 1]
  const valorUltimo = puntos[puntos.length - 1].diferencial
  const rotulo = rotuloDelUltimo(xy, formatearIndice(valorUltimo))
  const medio = Math.floor(puntos.length / 2)
  const fechas: [number, 'start' | 'middle' | 'end'][] = [[0, 'start'], [medio, 'middle'], [puntos.length - 1, 'end']]
  const texto = { fontFamily: 'inherit', fontSize: 13 }
  return (
    <>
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
      <circle cx={ultimo.x} cy={ultimo.y} r={5} fill="var(--brand-on-bg)" stroke="var(--bg)" strokeWidth={2.5} />
      <text
        x={rotulo.x} y={rotulo.y} textAnchor="end" fill="var(--text)" strokeWidth={4} paintOrder="stroke"
        style={{ fontSize: 14, fontWeight: 600, stroke: rotulo.dentroDelArea ? FONDO_DEL_AREA : 'var(--bg)' }}
      >{formatearIndice(valorUltimo)}</text>
      {fechas.map(([i, ancla]) => (
        <text key={i} x={x(i)} y={H - 4} textAnchor={ancla} fill="var(--text-3)" {...texto}>{formatDate(puntos[i].played_at, 'dia-mes')}</text>
      ))}
    </svg>
    {/* La línea del índice se explica fuera del dibujo: dentro, chocaba con la curva o las fechas. */}
    {referencia != null && (
      <p style={{ ...SECUNDARIO, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 0' }}>
        <svg aria-hidden width={20} height={2} style={{ display: 'block', flex: 'none', overflow: 'visible' }}>
          <line x1={0} x2={20} y1={1} y2={1} stroke="var(--text)" strokeDasharray="3 4" strokeOpacity={0.55} strokeWidth={1.5} />
        </svg>
        Índice Golfers+ {formatearIndice(referencia)}
      </p>
    )}
    </>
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
      {grafico.estado === 'error' && <BloqueError>No pudimos cargar tus rondas.</BloqueError>}
    </section>
  )
}
