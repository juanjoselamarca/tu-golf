/**
 * Iniciales de una persona para un avatar: la del primer nombre y la de la última palabra («Tomás Sim Lamarca» → «TL»);
 * una sola palabra, sus dos primeras letras; vacío, «?».
 *
 * Única fuente (revisión UX LB Open A7): el panel usaba esta regla y la tarjeta del anotador la de las dos primeras
 * palabras, y el mismo jugador salía «TL» en uno y «TS» en el otro.
 */
export function inicialesDelNombre(nombre: string): string {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}
