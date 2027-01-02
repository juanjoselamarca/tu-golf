// «Organiza»: qué paso toca según el scroll y qué va pasando dentro del teléfono en cada uno. Puro.

/** Alto de la barra de arriba: el bloque fijo empieza debajo. */
export const BARRA_PX = 56
export type Paso = 0 | 1 | 2
/** Hasta qué parte del recorrido dura cada paso; el último, el resto. */
const HASTA = [0.3, 0.65] as const

/** `caja`: el rectángulo del bloque que se recorre. `visto`: ya entró lo suficiente para que el teléfono empiece a moverse. */
export function pasoDelScroll(caja: { top: number; height: number }, ventana: number): { paso: Paso; visto: boolean } {
  const recorrido = caja.height - ventana + BARRA_PX
  const x = recorrido > 0 ? (BARRA_PX - caja.top) / recorrido : 0
  return { paso: x < HASTA[0] ? 0 : x < HASTA[1] ? 1 : 2, visto: caja.top < ventana * 0.6 }
}

/** En cada paso, los ms desde que empieza en que el teléfono pasa al cuadro siguiente (cuadro 0 = al empezar). */
export const GUION: Record<Paso, readonly number[]> = {
  // Toca Match Play · la copa por dos equipos · toca Crear torneo · lo suelta.
  0: [800, 1000, 2400, 2650],
  // La inscripción: de 4 a 8.
  1: [700, 1300, 1900, 2500],
  // Se cierra un match · el que decide la copa (6 s de celebración).
  2: [1200, 5400],
}
