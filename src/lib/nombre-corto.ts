// Dónde se puede partir de línea un nombre de persona: el apellido y su cola (Sr., Jr., «B.», la C del capitán) van
// en un bloque que nunca se separa. La FORMA CORTA del nombre («J. Lamarca») no vive acá: es `nombreConInicial` de
// `src/lib/iniciales.ts` (el mismo apellido paterno del titular de la copa).

import { finSinCola } from '@/lib/iniciales'

/**
 * Parte un nombre en lo de adelante y el bloque «apellido + cola» que nunca debe separarse al partir línea
 * («Cristián Ross Sr.» → «Cristián» + «Ross Sr.»; «Jorge Lamarca B.» → «Jorge» + «Lamarca B.»).
 */
export function apellidoConCola(nombre: string): { antes: string; apellidoYCola: string } {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return { antes: '', apellidoYCola: '' }
  const inicio = Math.max(0, finSinCola(partes) - 1)
  return { antes: partes.slice(0, inicio).join(' '), apellidoYCola: partes.slice(inicio).join(' ') }
}
