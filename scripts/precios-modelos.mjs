/**
 * Precio API por modelo (USD por millón de tokens). Fuente ÚNICA para medir consumo.
 * Verificado el 22-dic-2026 en https://platform.claude.com/docs/en/about-claude/pricing
 *
 * Por qué va por versión y no por familia: la relectura de caché es casi todo el gasto y su descuento cambió
 * (Opus 5: 0,1×; Opus 5.5/5.6: 0,05×; Fable 5.1/5.2: 0,025×). Con un 0,1× parejo, Fable se veía mucho más caro.
 * El orden importa: gana el primer patrón que calza.
 */
const TABLA = [
  [/(fable|mythos)-5-2/, { entrada: 8, salida: 40, relectura: 0.2 }],
  [/(fable|mythos)-5-1/, { entrada: 10, salida: 50, relectura: 0.25 }],
  [/fable|mythos/, { entrada: 10, salida: 50, relectura: 1 }],
  [/opus-5-[56]/, { entrada: 4, salida: 20, relectura: 0.2 }],
  [/opus-4-1|opus-4-2|opus-4$/, { entrada: 15, salida: 75, relectura: 1.5 }],
  [/opus/, { entrada: 5, salida: 25, relectura: 0.5 }],
  [/sonnet-5-[56]/, { entrada: 2, salida: 10, relectura: 0.1 }],
  [/sonnet-5/, { entrada: 2, salida: 10, relectura: 0.2 }],
  [/sonnet/, { entrada: 3, salida: 15, relectura: 0.3 }],
  [/haiku-5-5/, { entrada: 0.1, salida: 0.5, relectura: 0.01, sobre100k: { entrada: 0.5, salida: 2.5, relectura: 0.05 } }],
  [/haiku/, { entrada: 1, salida: 5, relectura: 0.1 }],
]

/** Versiones revisadas a mano. Una nueva se cobra con el precio genérico de su familia: el medidor lo avisa.
 * Agregar acá solo después de confirmar su fila en TABLA: si no, el aviso se apaga y el precio queda mal. */
const REVISADOS = /(fable|mythos)-5(-[12])?(-\d{8})?$|opus-(5(-[56])?|4-[5-8])(-\d{8})?$|sonnet-(5(-[56])?|4-[56])(-\d{8})?$|haiku-(5-5|4-5)(-\d{8})?$/
export const precioConocido = modelo => REVISADOS.test(String(modelo).toLowerCase().replace(/\[.*$/, ''))

export const familia = m => (/fable|mythos/i.test(m) ? 'fable' : /opus/i.test(m) ? 'opus' : /sonnet/i.test(m) ? 'sonnet' : /haiku/i.test(m) ? 'haiku' : null)

export const contexto = u => (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)

/** Costo de UNA respuesta. La caché de 1 h se escribe a 2× la entrada; la de 5 min, a 1,25×. */
export function costoDe(modelo, u) {
  const fila = TABLA.find(([re]) => re.test(String(modelo).toLowerCase()))
  if (!fila) return 0
  const p = fila[1].sobre100k && contexto(u) > 100_000 ? fila[1].sobre100k : fila[1]
  const escrito = u.cache_creation_input_tokens ?? 0
  const una = Math.min(escrito, u.cache_creation?.ephemeral_1h_input_tokens ?? 0)
  return ((u.input_tokens ?? 0) * p.entrada + una * p.entrada * 2 + (escrito - una) * p.entrada * 1.25
    + (u.cache_read_input_tokens ?? 0) * p.relectura + (u.output_tokens ?? 0) * p.salida) / 1e6
}
