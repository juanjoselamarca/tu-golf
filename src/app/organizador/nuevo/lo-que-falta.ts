// src/app/organizador/nuevo/lo-que-falta.ts
//
// La línea «Falta: …» del pie del editor. Sale de la MISMA lista de bloqueos que deja o no apretar
// «Crear torneo» (DraftFooter): nunca una lista aparte que pueda decir otra cosa que el botón.
// - Lo que es un dato vacío se nombra con una palabra y una sola vez: «Falta la fecha de inicio» y
//   «Falta fecha en la ronda 1» son, para quien organiza, la misma fecha.
// - Lo que es una regla (Match Play sin bracket, una cancha sin rating) va con su frase completa.

import type { ValidationError } from '@/golf/tournament-config-validator'

/** Bloqueos que son un dato vacío, con la palabra con que se nombran en la línea. */
const PALABRA_DEL_DATO: Record<string, string> = {
  name_required: 'nombre',
  date_required: 'fecha',
  round_date_required: 'fecha',
  round_course_required: 'cancha',
  modo_required: 'Gross o Neto',
}

export interface LoQueFalta {
  /** «nombre, fecha y cancha»; null si no falta ningún dato. */
  datos: string | null
  /** Reglas por cumplir, una frase cada una, sin repetidas. */
  reglas: string[]
  /** El campo del primer bloqueo, para llevar ahí al tocar la línea. */
  primerCampo: string | null
}

export function loQueFalta(bloqueos: readonly ValidationError[]): LoQueFalta {
  const palabras: string[] = []
  const reglas: string[] = []
  for (const b of bloqueos) {
    const palabra = PALABRA_DEL_DATO[b.code]
    if (palabra) {
      if (!palabras.includes(palabra)) palabras.push(palabra)
    } else if (!reglas.includes(b.message)) {
      reglas.push(b.message)
    }
  }
  return {
    datos: palabras.length ? juntarConY(palabras) : null,
    reglas,
    primerCampo: bloqueos[0]?.field ?? null,
  }
}

/** «a», «a y b», «a, b y c». */
export function juntarConY(partes: readonly string[]): string {
  if (partes.length <= 1) return partes[0] ?? ''
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}

/**
 * El id del elemento donde se corrige un campo del config (`name`, `rounds[0].date`…). Los ids los
 * ponen las secciones: `t-name`, `t-date`, `t-modo`, `r-date-<i>`, `r-course-<i>`.
 */
export function idDelCampo(campo: string | null): string | null {
  if (!campo) return null
  if (campo === 'name') return 't-name'
  if (campo === 'date_start') return 't-date'
  if (campo === 'modo') return 't-modo'
  const ronda = /^rounds\[(\d+)\]\.(date|course_id)$/.exec(campo)
  if (ronda) return ronda[2] === 'date' ? `r-date-${ronda[1]}` : `r-course-${ronda[1]}`
  return null
}
