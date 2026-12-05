// Los torneos de una lista del organizador (Mis Torneos, «Organizando» de Mi Golf) con los de un mismo evento de dos
// formatos juntos: el organizador ve UN evento, no dos torneos sueltos (Juanjo 5-dic, LB Open). Regla pura; los datos
// los trae `fetchEventosDelOrganizador`.

/** Un evento tal como lo necesita una lista: su nombre, su portada y qué torneos lo forman (arriba y abajo). */
export interface EventoDeLaLista {
  id: string
  slug: string
  nombre: string
  torneo_primero: string
  torneo_segundo: string
}

export type ItemDeLaLista<T> =
  | { tipo: 'torneo'; torneo: T }
  /** `torneos`: los de la lista, en el orden de la portada (arriba, abajo). Uno solo si el otro no está en la lista. */
  | { tipo: 'evento'; evento: EventoDeLaLista; torneos: T[] }

/**
 * Agrupa: el evento ocupa el lugar del primero de sus torneos que aparece en la lista (el orden de la lista manda) y
 * el otro ya no se repite suelto. Un evento sin ninguno de sus torneos en la lista no aparece.
 */
export function agruparEnEventos<T extends { id: string }>(
  torneos: readonly T[],
  eventos: readonly EventoDeLaLista[],
): ItemDeLaLista<T>[] {
  const eventoDe = new Map<string, EventoDeLaLista>()
  for (const e of eventos) {
    eventoDe.set(e.torneo_primero, e)
    eventoDe.set(e.torneo_segundo, e)
  }
  const porId = new Map(torneos.map(t => [t.id, t]))
  const yaPuestos = new Set<string>()
  const items: ItemDeLaLista<T>[] = []
  for (const t of torneos) {
    const e = eventoDe.get(t.id)
    if (!e) {
      items.push({ tipo: 'torneo', torneo: t })
      continue
    }
    if (yaPuestos.has(e.id)) continue
    yaPuestos.add(e.id)
    const delEvento = [porId.get(e.torneo_primero), porId.get(e.torneo_segundo)].filter((x): x is T => x !== undefined)
    items.push({ tipo: 'evento', evento: e, torneos: delEvento })
  }
  return items
}
