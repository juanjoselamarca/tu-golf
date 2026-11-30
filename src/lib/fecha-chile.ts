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
