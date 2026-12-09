/**
 * Qué son los hoyos estimados (WHS: concedidos, ganados sin terminar o no jugados tras
 * decidirse el match), dicho igual en todas partes: en la ronda libre, al corregirlos antes de
 * guardar (`HoyosEstimados`), y en la última ronda de Mi Golf, que explica por qué el conteo
 * de la tarjeta no los suma. Módulo puro, hermano de `ajuste-whs.ts`.
 */
export function textosDeHoyosEstimados(cantidad: number): { titulo: string; explicacion: string } {
  return {
    titulo: cantidad === 1 ? 'Hoyo estimado' : `${cantidad} hoyos estimados`,
    explicacion: `${cantidad === 1 ? 'Un hoyo que no terminaste o no jugaste' : 'Hoyos que no terminaste o no jugaste'}. Para tu índice cuentan con la regla WHS.`,
  }
}
