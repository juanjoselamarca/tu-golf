/**
 * Tendencia del diferencial — FUENTE ÚNICA (antes src/lib/mi-golf/tendencia.ts).
 * La consumen la línea de tAIger+ y Mi Golf; el gráfico de diferenciales usa el mismo
 * predicado (`isIndexEligible`, ver serie-diferenciales.ts).
 */
import { isIndexEligible } from '@/golf/core/index-window'

export type Tendencia = {
  /** `up` = MEJORA (los diferenciales recientes son más bajos). Ojo al dibujar: el diferencial baja. */
  direccion: 'up' | 'down' | 'flat'
  delta: number
  dias: number
} | null

/** Lo que la tendencia lee de una ronda: su fecha y los campos de `isIndexEligible`. */
export type RondaParaTendencia = Parameters<typeof isIndexEligible>[0] & { played_at: string | null }

export const VENTANA_DIAS_TENDENCIA = 30
export const MINIMO_RONDAS_POR_VENTANA = 3
// Con 3 rondas por ventana el ruido entre rondas es de varios golpes: menos de 1 golpe de
// diferencia en el promedio no es tendencia (y esta línea tiene prioridad en tAIger+).
export const UMBRAL_TENDENCIA_ESTABLE = 1
const VENTANA_DIAS = VENTANA_DIAS_TENDENCIA
const UMBRAL_FLAT = UMBRAL_TENDENCIA_ESTABLE
const DIA_MS = 86400000

/**
 * Edad (ms) de una ronda que CUENTA para la tendencia y el gráfico de diferenciales; null si
 * no cuenta. FUENTE ÚNICA del predicado de ambos: solo rondas con fecha y diferencial que
 * cuentan para el índice (isIndexEligible, misma regla que la RPC: fuera las excluidas a mano
 * y los scores imposibles; match play y best ball SÍ cuentan, WHS 2024 Regla 2.1a; la bola
 * compartida ya llega sin diferencial) y que no estén en el futuro.
 */
export function edadDeRondaQueCuenta(r: RondaParaTendencia, ahora: number): number | null {
  if (!r.played_at || r.diferencial == null || !isIndexEligible(r)) return null
  const edad = ahora - new Date(r.played_at + 'T12:00:00').getTime()
  // `played_at` es fecha sin hora y el servidor corre en UTC: la ronda de hoy puede caer
  // unas horas "en el futuro". Hasta un día adelante cuenta; más allá, es un dato malo.
  if (!Number.isFinite(edad) || edad < -DIA_MS) return null
  return edad
}

/**
 * Tendencia del juego: promedio de diferenciales de los últimos 30 días contra el de
 * los 30 anteriores. Compara rondas con rondas y NO recibe ningún índice: antes restaba
 * `índice − promedio de diferenciales`, y con el índice oficial (que las rondas no
 * mueven, o que el jugador cargó a mano hace meses) decía "tu diferencial bajó 4.2"
 * sin que nada hubiera bajado (revisión PR2 Ola 1, 16-nov-2026).
 *
 * `up` = mejora (los diferenciales recientes son más bajos).
 */
export function calcularTendencia(historico: readonly RondaParaTendencia[], ahora: number = Date.now()): Tendencia {
  const recientes: number[] = []
  const anteriores: number[] = []
  for (const r of historico) {
    const edad = edadDeRondaQueCuenta(r, ahora)
    if (edad == null || r.diferencial == null) continue
    if (edad < VENTANA_DIAS * DIA_MS) recientes.push(r.diferencial)
    else if (edad < 2 * VENTANA_DIAS * DIA_MS) anteriores.push(r.diferencial)
  }
  if (recientes.length < MINIMO_RONDAS_POR_VENTANA || anteriores.length < MINIMO_RONDAS_POR_VENTANA) return null

  const prom = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const delta = prom(anteriores) - prom(recientes)

  const direccion: 'up' | 'down' | 'flat' =
    Math.abs(delta) < UMBRAL_FLAT ? 'flat' : delta > 0 ? 'up' : 'down'
  return { direccion, delta: Math.abs(delta), dias: VENTANA_DIAS }
}

/**
 * Texto canónico de la tendencia (el mismo que dice tAIger+). null si no hay tendencia.
 * Estable: se dice con palabras, sin flecha.
 */
export function textoDeTendencia(t: Tendencia): string | null {
  if (!t) return null
  if (t.direccion === 'up') return `Tu diferencial promedio bajó ${t.delta.toFixed(1)} frente a los ${t.dias} días anteriores.`
  if (t.direccion === 'down') return `Tu diferencial promedio subió ${t.delta.toFixed(1)} frente a los ${t.dias} días anteriores.`
  return `Tu diferencial promedio se mantiene frente a los ${t.dias} días anteriores.`
}

/**
 * Hacia dónde se movió el DIFERENCIAL (lo que dibuja la flecha). `up` en Tendencia es
 * mejora, o sea el diferencial BAJA: no usar `direccion` directo para el ícono.
 */
export function sentidoDelDiferencial(t: Tendencia): 'sube' | 'baja' | 'estable' | null {
  if (!t) return null
  if (t.direccion === 'up') return 'baja'
  if (t.direccion === 'down') return 'sube'
  return 'estable'
}
