// src/app/organizador/nuevo/pasos/pasos.ts
//
// Los tres pasos de «Nuevo torneo» (diseño v4, pantallas 1 a 3): Lo básico, Cancha y Cómo se juega. Lógica pura:
// - qué paso corrige cada bloqueo de «Crear torneo» (el pie «Falta: …» se reparte por paso, con la MISMA lista de
//   bloqueos que habilita el botón: `useBloqueosDelBorrador`);
// - qué dice el botón principal del pie en cada paso.

import type { ValidationError } from '@/golf/tournament-config-validator'
import type { RoundConfig } from '@/lib/draft/types'
import { aplicarCambioDeRonda } from '@/lib/draft/rounds-defaults'

export type ClaveDePaso = 'basico' | 'cancha' | 'como'

export interface Paso {
  clave: ClaveDePaso
  /** 1, 2 o 3: «Paso 1 de 3». */
  numero: 1 | 2 | 3
  titulo: string
}

export const PASOS: readonly Paso[] = [
  { clave: 'basico', numero: 1, titulo: 'Lo básico' },
  { clave: 'cancha', numero: 2, titulo: 'Cancha' },
  { clave: 'como', numero: 3, titulo: 'Cómo se juega' },
]

export function pasoPorClave(clave: ClaveDePaso): Paso {
  return PASOS.find((p) => p.clave === clave) ?? PASOS[0]
}

/** El paso que sigue; el último no tiene siguiente. */
export function pasoSiguiente(clave: ClaveDePaso): ClaveDePaso | null {
  const i = PASOS.findIndex((p) => p.clave === clave)
  return PASOS[i + 1]?.clave ?? null
}

/**
 * La cancha de siempre se propone al LLEGAR al paso «Cancha» (desde cualquier paso: 1→2, o 1→3→2 por la barra), donde
 * se ve y se puede cambiar; nunca al ir a otro paso. Solo con una ronda y sin cancha: devuelve las rondas con la cancha
 * puesta, o null si no se propone nada.
 */
export function rondasConCanchaPropuesta(
  destino: ClaveDePaso,
  rounds: readonly RoundConfig[] | undefined,
  canchaHabitualId: string | null | undefined,
): RoundConfig[] | null {
  if (destino !== 'cancha' || !canchaHabitualId || !rounds || rounds.length !== 1 || rounds[0].course_id) return null
  return aplicarCambioDeRonda(rounds, 0, { course_id: canchaHabitualId })
}

/** El paso anterior; el primero no tiene (su flecha sale a Mis torneos). */
export function pasoAnterior(clave: ClaveDePaso): ClaveDePaso | null {
  const i = PASOS.findIndex((p) => p.clave === clave)
  return i > 0 ? PASOS[i - 1].clave : null
}

/**
 * El paso donde se corrige un campo del config (`name`, `rounds[1].course_id`, `categories.0.name`…). La fecha de la
 * ronda 1 es la fecha de inicio (paso 1); las demás rondas y toda cancha, el paso 2; el resto (formato, modo, equipos y
 * lo plegado en «Más opciones»: descripción, portada, categorías, premios…), el paso 3.
 */
export function pasoDelCampo(campo: string | null | undefined): ClaveDePaso {
  if (!campo) return 'como'
  if (campo === 'name' || campo === 'date_start' || campo === 'first_tee_time') return 'basico'
  const ronda = /^rounds[[.](\d+)\]?\.?(\w+)?/.exec(campo)
  if (ronda) return ronda[1] === '0' && ronda[2] === 'date' ? 'basico' : 'cancha'
  if (campo === 'rounds') return 'cancha'
  return 'como'
}

/** Los bloqueos de cada paso, en el orden en que llegan. */
export function bloqueosPorPaso(bloqueos: readonly ValidationError[]): Record<ClaveDePaso, ValidationError[]> {
  const out: Record<ClaveDePaso, ValidationError[]> = { basico: [], cancha: [], como: [] }
  for (const b of bloqueos) out[pasoDelCampo(b.field)].push(b)
  return out
}

/** El primer paso (en orden) que tiene algo por completar, o null si no falta nada. */
export function primerPasoConFalta(porPaso: Record<ClaveDePaso, readonly ValidationError[]>): ClaveDePaso | null {
  return PASOS.find((p) => porPaso[p.clave].length > 0)?.clave ?? null
}

/**
 * El botón de oro del pie: «Siguiente» mientras quede un paso por delante y falte algo; «Crear torneo» en el último
 * paso o en cualquiera si ya no falta nada (repetir un torneo: solo se pone la fecha y se crea, sin recorrer pantallas
 * que ya vienen completas).
 */
export function botonPrincipal(paso: ClaveDePaso, listoParaCrear: boolean): 'siguiente' | 'crear' {
  if (listoParaCrear || pasoSiguiente(paso) === null) return 'crear'
  return 'siguiente'
}
