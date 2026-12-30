import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'

export interface EstadoDelCta {
  /** Lo que dice el botón. */
  texto: string
  habilitado: boolean
  /** El problema que frena, para el aviso bajo el botón (su detalle) y su color. */
  problema: ProblemaDeLaRonda | null
}

/**
 * El botón de «Nueva ronda» dice lo que va a pasar («Ir al hoyo 10») o, si algo falta, qué falta: con una sola
 * pantalla no hay «Siguiente» que esconda el problema hasta el final.
 */
export function textoDelCta(args: {
  hayCancha: boolean
  creando: boolean
  /** El primer problema que impide crear la ronda (formulario, HCP a mano, juego, validador), o null. */
  problema: ProblemaDeLaRonda | null
  hoyoInicio: number
}): EstadoDelCta {
  if (!args.hayCancha) return { texto: 'Elige la cancha', habilitado: false, problema: null }
  if (args.creando) return { texto: 'Creando la ronda…', habilitado: false, problema: null }
  if (args.problema) return { texto: args.problema.titulo, habilitado: false, problema: args.problema }
  return { texto: `Ir al hoyo ${args.hoyoInicio}`, habilitado: true, problema: null }
}
