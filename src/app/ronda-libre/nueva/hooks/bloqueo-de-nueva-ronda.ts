import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'

/** En una cancha de recorridos, los nueves que falta elegir (`nuevesQueFaltan`). */
export function problemaDeNueves(faltan: number): ProblemaDeLaRonda | null {
  if (faltan === 0) return null
  return faltan === 1
    ? { titulo: 'Falta un nueve', detalle: 'Toca el otro nueve que juegan.' }
    : { titulo: 'Faltan los nueves', detalle: 'Tócalos en el orden en que los juegan.' }
}

/** Todo lo que puede impedir crear la ronda, cada uno con su problema o `null`. */
export interface BloqueosDeLaRonda {
  /** Un Skins repetido que espera el permiso (`useRepetirRonda`). */
  repetir: ProblemaDeLaRonda | null
  nueves: ProblemaDeLaRonda | null
  /** Nombres y tees que faltan (`useFormularioDeRonda`). */
  formulario: ProblemaDeLaRonda | null
  /** «HCP a mano» que no se puede derivar (`conHcpAMano`). */
  hcpAMano: ProblemaDeLaRonda | null
  timba: ProblemaDeLaRonda | null
  skins: ProblemaDeLaRonda | null
  /** El validador de la ronda, el mismo que corre la API (`useCrearRonda`). */
  validador: ProblemaDeLaRonda | null
}

/** El aviso que gana cuando faltan varias cosas: la pantalla muestra uno solo, y el orden es este. */
export function primerBloqueo(b: BloqueosDeLaRonda): ProblemaDeLaRonda | null {
  return b.repetir ?? b.nueves ?? b.formulario ?? b.hcpAMano ?? b.timba ?? b.skins ?? b.validador
}
