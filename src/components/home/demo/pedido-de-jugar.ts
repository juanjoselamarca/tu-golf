// «Jugar el 18» (hero) y la demo son dos islas: el botón pide y la demo escucha. Antes de hidratar, el botón es un link a
// `#demo` y la demo parte al montar si la página quedó en ese ancla.

export const ANCLA_DE_LA_DEMO = 'demo'
type Jugar = () => void
const oyentes = new Set<Jugar>()

export function alPedirJugar(jugar: Jugar): () => void {
  oyentes.add(jugar)
  return () => { oyentes.delete(jugar) }
}

/** false: todavía no hay demo que escuche (el link sigue su curso). */
export function pedirJugar(): boolean {
  oyentes.forEach((jugar) => jugar())
  return oyentes.size > 0
}
