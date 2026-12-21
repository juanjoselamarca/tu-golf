// Dónde se puede partir de línea un nombre de persona: el apellido y su cola (Sr., Jr., «B.», la C del capitán) van
// en un bloque que nunca se separa. La FORMA CORTA del nombre («J. Lamarca») no vive acá: es `nombreConInicial` de
// `src/lib/iniciales.ts` (el mismo apellido paterno del titular de la copa).

import { finSinCola } from '@/lib/iniciales'
import { ANOTACION_DESEMPATE, ANOTACION_EMPATE } from '@/golf/core/countback'

/** La anotación del motor al final del nombre («Cristián Ross (empate)»): no es parte del apellido. */
const ANOTACION_AL_FINAL = new RegExp(`\\s+(${[ANOTACION_EMPATE, ANOTACION_DESEMPATE].map((a) => a.replace(/[()]/g, '\\$&')).join('|')})$`)

/**
 * Parte un nombre en lo de adelante y el bloque «apellido + cola» que nunca debe separarse al partir línea
 * («Cristián Ross Sr.» → «Cristián» + «Ross Sr.»; «Jorge Lamarca B.» → «Jorge» + «Lamarca B.»).
 */
export function apellidoConCola(nombre: string | null | undefined): { antes: string; apellidoYCola: string } {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return { antes: '', apellidoYCola: '' }
  const inicio = Math.max(0, finSinCola(partes) - 1)
  return { antes: partes.slice(0, inicio).join(' '), apellidoYCola: partes.slice(inicio).join(' ') }
}

/**
 * El nombre como texto, con el bloque «apellido + cola» unido por espacios duros: al partir línea nunca queda
 * «Chadwick / Sr.» ni «Jugador / 11». Lo de adelante parte como siempre. Para tablas (leaderboard individual y de
 * parejas, «A · B»: cada integrante por separado).
 */
export function nombreConApellidoSinPartir(nombre: string | null | undefined): string {
  // `tournament_groups.name` es NOT NULL, pero admite '' y el nombre de un equipo armado en el cliente puede faltar:
  // sin nombre, vacío (la tabla no se cae).
  return (nombre ?? '').split(' · ').map((uno) => {
    // «(empate)»/«(desempate)» del motor va aparte, con espacio normal: si no, sería la «cola» del apellido.
    const anotacion = uno.match(ANOTACION_AL_FINAL)
    const persona = anotacion ? uno.slice(0, anotacion.index) : uno
    const { antes, apellidoYCola } = apellidoConCola(persona)
    const bloque = apellidoYCola.replace(/ /g, '\u00a0')
    const nombreSinPartir = antes ? `${antes} ${bloque}` : bloque
    return anotacion ? `${nombreSinPartir} ${anotacion[1]}` : nombreSinPartir
  }).join(' · ')
}

