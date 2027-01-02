import { EVENTO_VISITA } from '@/lib/analytics'
import { EVENTOS_DEL_EMBUDO } from '@/app/ronda-libre/nueva/hooks/embudo-de-nueva-ronda'

/**
 * Lo que el feed del admin no muestra: cada visita a una página y los pasos intermedios de «Nueva ronda» (sirven para
 * contar abandono, no para mirar en vivo). Llenaban los 50 cupos y sacaban de la vista rondas, torneos y alertas. El
 * resto se sigue viendo, tenga o no texto propio en el feed.
 */
export const RUIDO_DEL_FEED: readonly string[] = [
  EVENTO_VISITA,
  EVENTOS_DEL_EMBUDO.abierta,
  EVENTOS_DEL_EMBUDO.canchaElegida,
  EVENTOS_DEL_EMBUDO.jugadorAgregado,
  EVENTOS_DEL_EMBUDO.paso2Abierto,
]
