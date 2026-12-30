/** Una fecha local como «2026-12-30» (no `toISOString`: en Chile, de noche, ya es mañana en UTC). */
export function fechaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Días que se pueden elegir: una ronda se carga hasta una semana después de jugada, o se arma para mañana. */
export const DIAS_ATRAS = 7
export const DIAS_ADELANTE = 1

/** Las fechas elegibles, de mañana hacia atrás. */
export function fechasElegibles(hoy: Date): string[] {
  const fechas: string[] = []
  for (let i = DIAS_ADELANTE; i >= -DIAS_ATRAS; i--) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i)
    fechas.push(fechaLocal(d))
  }
  return fechas
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

function diasDesdeHoy(fecha: string, hoy: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  return Math.round((d.getTime() - h.getTime()) / 86_400_000)
}

/** «Hoy», «Ayer», «Mañana» o «lun 28 dic». */
export function nombreDelDia(fecha: string, hoy: Date): string {
  const dias = diasDesdeHoy(fecha, hoy)
  if (dias === 0) return 'Hoy'
  if (dias === -1) return 'Ayer'
  if (dias === 1) return 'Mañana'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  if (!m) return fecha
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`
}

/** La línea de la fecha: «Se juega hoy», «Se juega mañana», «Se jugó ayer», «Se jugó el lun 28 dic». */
export function textoDeLaFecha(fecha: string, hoy: Date): string {
  const dias = diasDesdeHoy(fecha, hoy)
  if (dias === 0) return 'Se juega hoy'
  if (dias === 1) return 'Se juega mañana'
  if (dias === -1) return 'Se jugó ayer'
  return dias != null && dias > 0 ? `Se juega el ${nombreDelDia(fecha, hoy)}` : `Se jugó el ${nombreDelDia(fecha, hoy)}`
}
