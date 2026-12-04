// El orden de los grupos de un torneo: el del panel del organizador. Una fuente para las consultas
// (`.order('sort_order').order('id')`: Postgres deja los NULL al final en orden ascendente) y para lo que se ordena en
// memoria (`compararComoElPanel`). El desempate por id importa: `sort_order` puede repetirse (un grupo borrado y otro
// creado después), así el en vivo, la copa y el panel muestran los matches en el mismo orden.

export interface ConOrdenDeGrupo {
  id: string
  sort_order?: number | null
}

/** El mismo orden que `.order('sort_order').order('id')`: sin `sort_order` va al final; empate, por id. */
export function compararComoElPanel(x: ConOrdenDeGrupo, y: ConOrdenDeGrupo): number {
  const ox = x.sort_order ?? Number.POSITIVE_INFINITY
  const oy = y.sort_order ?? Number.POSITIVE_INFINITY
  if (ox !== oy) return ox < oy ? -1 : 1
  return x.id < y.id ? -1 : x.id > y.id ? 1 : 0
}
