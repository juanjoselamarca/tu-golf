/**
 * Serie del gráfico de diferenciales — FUENTE ÚNICA.
 *
 * Mismo predicado que la tendencia (`edadDeRondaQueCuenta`): el gráfico no puede mostrar una
 * ronda excluida, imposible o con fecha futura que la tendencia ignora (antes
 * /perfil/historial graficaba toda ronda con diferencial). Puros, sin I/O.
 */
import { edadDeRondaQueCuenta, type RondaParaTendencia } from './tendencia-diferencial'

/** Rondas que muestra el gráfico (las más recientes). Decisión de producto 9-dic: 12. */
export const PUNTOS_DEL_GRAFICO = 12
/** Con menos puntos no hay gráfico: se dice con texto. */
export const MINIMO_PUNTOS_DEL_GRAFICO = 3
/** El eje Y va en múltiplos de este paso. */
export const PASO_EJE_Y = 5

export type RondaParaSerie = RondaParaTendencia & { id: string }

export interface PuntoDiferencial {
  id: string
  played_at: string
  diferencial: number
}

/**
 * Las últimas `puntos` rondas que cuentan para el índice, en orden cronológico (la más
 * antigua primero). null si quedan menos de MINIMO_PUNTOS_DEL_GRAFICO (o si `puntos` <= 0).
 */
export function serieDeDiferenciales(
  rondas: readonly RondaParaSerie[],
  puntos: number = PUNTOS_DEL_GRAFICO,
  ahora: number = Date.now(),
): PuntoDiferencial[] | null {
  // slice(-0) devuelve TODO el arreglo: sin puntos pedidos (0, 0.5, negativo, NaN) no hay serie.
  const n = Math.floor(puntos)
  if (!(n > 0)) return null
  const serie = rondas
    .filter((r): r is RondaParaSerie & { played_at: string; diferencial: number } =>
      edadDeRondaQueCuenta(r, ahora) != null)
    .map(r => ({ id: r.id, played_at: r.played_at, diferencial: r.diferencial }))
    // Mismo día: desempate por id, así el corte es siempre el mismo.
    .sort((a, b) => a.played_at.localeCompare(b.played_at) || a.id.localeCompare(b.id))
    .slice(-n)
  return serie.length >= MINIMO_PUNTOS_DEL_GRAFICO ? serie : null
}

/**
 * Rango del eje Y: múltiplos de PASO_EJE_Y que contienen todos los diferenciales y la
 * línea de referencia (el índice mostrado arriba), para que la línea nunca quede fuera.
 * null si no hay nada que graficar.
 */
export function rangoYDelGrafico(
  valores: readonly number[],
  referencia: number | null = null,
): { min: number; max: number } | null {
  const todos = referencia != null ? [...valores, referencia] : [...valores]
  const finitos = todos.filter(v => Number.isFinite(v))
  if (finitos.length === 0) return null
  let min = Math.floor(Math.min(...finitos) / PASO_EJE_Y) * PASO_EJE_Y
  let max = Math.ceil(Math.max(...finitos) / PASO_EJE_Y) * PASO_EJE_Y
  if (min === max) max = min + PASO_EJE_Y
  // -0 → 0 (Math.floor(-0) deja un -0 que se dibuja "-0").
  min = min || 0
  max = max || 0
  return { min, max }
}
