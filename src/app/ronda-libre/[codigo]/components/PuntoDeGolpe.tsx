/**
 * La pelota dorada del golpe de ventaja: un punto relleno por golpe que el jugador recibe en el hoyo. FUENTE ÚNICA del
 * dibujo en la vista del match (la tira de hoyos `CasillaDeHoyo` y la tabla hoyo a hoyo `TablaDeEquipos`), para que se
 * lea como un solo concepto. Nunca un anillo alrededor del score: se confunde con el círculo del birdie (inbox de
 * Juanjo, 08-dic). Decorativo (aria-hidden): quien lo usa dice el golpe en su etiqueta.
 */
/** Qué es el punto dorado: UNA leyenda para el scorer y la tira del en vivo (revisión Fable 09-dic: decían distinto). */
export const LEYENDA_DEL_PUNTO_DE_GOLPE = 'Golpe de ventaja en el hoyo'

/**
 * `color`: el del lado que recibe el golpe en una copa (sin él no se sabe quién lo recibe; revisión LB Open, 10-dic).
 * Con color, el punto es de 8 px: ahí el dato ES el color (azul o teja) y a 6 px, bajo el sol, no se distinguía.
 */
export function PuntoDeGolpe({ color }: { color?: string } = {}) {
  const lado = color ? TAMANO_CON_COLOR : TAMANO
  return <span aria-hidden="true" style={{ width: lado, height: lado, borderRadius: '50%', background: color ?? 'var(--brand-on-bg)', flexShrink: 0 }} />
}

const TAMANO = '6px'
const TAMANO_CON_COLOR = '8px'

/**
 * La fila de las pelotas bajo un hoyo o un score: siempre del mismo alto (6 px; 8 en la copa), con o sin golpe, para que los números
 * de la fila queden alineados. `golpes`: cuántos recibe (0 = fila vacía).
 */
export function FilaDePuntosDeGolpe({ golpes, colores }: { golpes: number; /** Un color por punto (el del lado que lo recibe). */ colores?: readonly string[] }) {
  const puntos = colores ?? Array.from({ length: Math.max(0, golpes) }, () => undefined)
  return (
    <span aria-hidden="true" style={{ height: colores ? TAMANO_CON_COLOR : TAMANO, display: 'flex', justifyContent: 'center', gap: '3px' }}>
      {puntos.map((color, i) => <PuntoDeGolpe key={i} color={color} />)}
    </span>
  )
}
