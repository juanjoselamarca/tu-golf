import { MESES_SHORT } from './format'

// src/lib/fecha-chile.ts — La fecha calendario de hoy en Chile, independiente de la zona del servidor (UTC en Vercel).

/** Hoy en Chile como AAAA-MM-DD. Entre las 21:00 y la medianoche UTC ya es "mañana": esto no. */
export function hoyEnChile(ahora: Date = new Date()): string {
  return ahora.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
}

/**
 * Hora de salida (`tournament_groups.tee_time`, TIMESTAMPTZ) como «HH:MM» en Chile, en el servidor (UTC en Vercel) y
 * en el teléfono. Sin la zona, el hub del torneo renderizado en Vercel mostraba 14:30 un grupo de las 11:30 (29-nov).
 */
export function horaDeSalidaEnChile(teeTime: string | null | undefined): string | null {
  if (!teeTime) return null
  const instante = new Date(teeTime)
  if (Number.isNaN(instante.getTime())) return null
  return instante.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' })
}

/**
 * Una fecha calendario (AAAA-MM-DD) en palabras, en español de Chile: «jueves 10 de diciembre». El selector de fecha
 * del teléfono la muestra en el formato del idioma del sistema (en inglés, «12/10/2026» = 10 de diciembre, que en
 * Chile se lee 12 de octubre): al lado del selector va esto (Juanjo 07-dic). null si no es una fecha válida.
 */
export function fechaEnPalabras(fecha: string | null | undefined, conAnio = false): string | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null
  const d = new Date(`${fecha}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) })
}

/**
 * La misma fecha en palabras sin la coma que pone `toLocaleDateString` tras el día de la semana: «sábado 19 de
 * diciembre» (a mitad de frase: «ahora es el sábado 19 de diciembre»; o en un resumen, con mayúscula inicial).
 */
export function fechaEnPalabrasEnLaFrase(fecha: string | null | undefined, conAnio = false): string | null {
  return fechaEnPalabras(fecha, conAnio)?.replace(/^(\p{L}+),\s/u, '$1 ') ?? null
}

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const

/**
 * Una fecha calendario (AAAA-MM-DD) corta, como la dicen el panel y su pie: «sáb 12 dic». Sin `toLocaleDateString`:
 * cada motor la escribe distinto («sáb, 12 dic.»). null si no es una fecha válida.
 */
export function fechaCorta(fecha: string | null | undefined): string | null {
  const m = fecha ? /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha) : null
  if (!m) return null
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(anio, mes - 1, dia))
  if (d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return `${DIAS_CORTOS[d.getUTCDay()]} ${dia} ${MESES_SHORT[mes - 1]}`
}
