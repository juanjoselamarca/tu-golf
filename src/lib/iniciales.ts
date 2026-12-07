/**
 * Iniciales de una persona para un avatar, a la chilena: nombre + apellido paterno. Con 2 o 3 palabras, la primera y
 * la última («Tomás Sim Lamarca» → «TL»); con 4 o más (dos nombres y dos apellidos), la primera y la tercera
 * («Juan Pablo Pérez González» → «JP»: el paterno, no el materno). Una sola palabra, sus dos primeras letras; vacío, «?».
 *
 * Única fuente (revisión UX LB Open A7): el panel usaba esta regla y la tarjeta del anotador la de las dos primeras
 * palabras, y el mismo jugador salía «TL» en uno y «TS» en el otro.
 */
export function inicialesDelNombre(nombre: string): string {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  const apellido = partes.length >= 4 ? partes[2] : partes[partes.length - 1]
  return (partes[0][0] + apellido[0]).toUpperCase()
}
