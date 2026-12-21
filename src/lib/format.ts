/**
 * Formatters de locale es-CL para Golfers+.
 *
 * Regla (CLAUDE.md § 6): español LatAm neutro, sin `MM/DD/YYYY` US-biased.
 * Usar `21 abr 2026` (short) o `21 de abril de 2026` (long).
 */

/** Los meses en tres letras («sep», no «sept»): FUENTE ÚNICA. */
export const MESES_SHORT = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
] as const

const MESES_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const

const DIAS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const

/**
 * `dia-mes`: «10 dic» · `dia-semana`: «jueves 10 dic» (cabeceras de un evento, donde el año sobra) ·
 * `semana-dia`: «domingo 6» (una fila bajo la cabecera de su mes) · `mes`: «diciembre» · `mes-anio`: «diciembre 2025».
 */
export type DateFormat = 'short' | 'long' | 'input' | 'dia-mes' | 'dia-semana' | 'semana-dia' | 'mes' | 'mes-anio'

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/

/**
 * Convierte a Date. Una fecha de calendario sin hora ('2026-10-18', como `played_at`)
 * se ancla al mediodía local: `new Date('2026-10-18')` es medianoche UTC y en Chile
 * se muestra como el 17.
 */
export function fechaDeCalendario(d: Date | string | number): Date {
  if (d instanceof Date) return d
  if (typeof d === 'string' && SOLO_FECHA.test(d)) return new Date(`${d}T12:00:00`)
  return new Date(d)
}

function asDate(d: Date | string | number): Date {
  return fechaDeCalendario(d)
}

export function formatDate(d: Date | string | number, format: DateFormat = 'short'): string {
  const date = asDate(d)
  if (isNaN(date.getTime())) return ''

  const day = date.getDate()
  const month = date.getMonth()
  const year = date.getFullYear()

  switch (format) {
    case 'short':
      return `${day} ${MESES_SHORT[month]} ${year}`
    case 'long':
      return `${day} de ${MESES_LONG[month]} de ${year}`
    case 'input':
      return `${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`
    case 'dia-mes':
      return `${day} ${MESES_SHORT[month]}`
    case 'dia-semana':
      return `${DIAS_LONG[date.getDay()]} ${day} ${MESES_SHORT[month]}`
    case 'semana-dia':
      return `${DIAS_LONG[date.getDay()]} ${day}`
    case 'mes':
      return MESES_LONG[month]
    case 'mes-anio':
      return `${MESES_LONG[month]} ${year}`
    default:
      return `${day} ${MESES_SHORT[month]} ${year}`
  }
}

export function parseInputDate(input: string): Date | null {
  if (!input) return null
  const m = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!m) return null
  const [, dd, mm, yyyy] = m
  const day = parseInt(dd, 10)
  const month = parseInt(mm, 10) - 1
  const year = parseInt(yyyy, 10)
  const d = new Date(year, month, day)
  if (d.getDate() !== day || d.getMonth() !== month || d.getFullYear() !== year) {
    return null
  }
  return d
}

export function formatRelativeTime(d: Date | string | number): string {
  const date = asDate(d)
  if (isNaN(date.getTime())) return ''
  const now = Date.now()
  const diff = now - date.getTime()
  const sec = Math.floor(diff / 1000)
  const min = Math.floor(sec / 60)
  const hr = Math.floor(min / 60)
  const days = Math.floor(hr / 24)

  if (sec < 30) return 'ahora'
  if (sec < 60) return `hace ${sec}s`
  if (min < 60) return `hace ${min} min`
  if (hr < 24) return `hace ${hr}h`
  if (days < 7) return `hace ${days} d`
  return formatDate(date, 'short')
}

/**
 * Pesos chilenos enteros para mostrar: `20000` → «$20.000». Agrupa a mano (punto de miles) para no depender de
 * los datos de ICU del runtime: el servidor y el navegador tienen que mostrar lo mismo.
 */
export function formatPesos(monto: number): string {
  const entero = Math.trunc(monto)
  const signo = entero < 0 ? '-' : ''
  return `${signo}$${String(Math.abs(entero)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

/**
 * Frescura de un marcador en vivo, al segundo (a diferencia de `formatRelativeTime`, que dice «ahora» hasta 30 s):
 * cuánto hace de un instante, corto («hace 8 s», «hace 3 min», «a las 10:42»): la frescura de un marcador en vivo.
 * Un instante futuro (relojes desfasados) cuenta como «hace 0 s». La hora, en la del dispositivo.
 */
export function haceCuanto(desdeMs: number, ahoraMs: number): string {
  const seg = Math.max(0, Math.floor((ahoraMs - desdeMs) / 1000))
  if (seg < 60) return `hace ${seg} s`
  const min = Math.floor(seg / 60)
  if (min < 60) return `hace ${min} min`
  const d = new Date(desdeMs)
  return `a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Desde cuántos segundos de antigüedad la cabecera del en vivo dice «hace …»: antes, el dato es fresco y no se dice. */
export const SEGUNDOS_PARA_MOSTRAR_LA_FRESCURA = 60

/**
 * La frescura que se muestra en la cabecera del en vivo: nada mientras el dato tenga menos de un minuto (un «hace 0 s»
 * que cambia cada segundo distrae y no informa: el polling lo renueva solo); pasado el minuto, `haceCuanto`.
 */
export function frescuraVisible(desdeMs: number, ahoraMs: number): string | null {
  if (ahoraMs - desdeMs < SEGUNDOS_PARA_MOSTRAR_LA_FRESCURA * 1000) return null
  return haceCuanto(desdeMs, ahoraMs)
}
