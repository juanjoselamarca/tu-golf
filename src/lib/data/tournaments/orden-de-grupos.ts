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

/** Un grupo con su ronda (la tarjeta donde viven sus equipos). */
export interface GrupoConRonda extends ConOrdenDeGrupo {
  ronda_libre_id?: string | null
}

/** Un equipo de una ronda (`ronda_equipos`): su ronda y cuándo se creó. */
export interface EquipoDeRonda {
  id: string
  ronda_id: string
  created_at?: string | null
}

/**
 * Los equipos en el orden de salida: el de su grupo (`compararComoElPanel`) y, dentro del grupo, el de creación (el id
 * desempata). La tabla de equipos deja al final, en este orden, a los que aún no salen (el motor los conserva en el
 * orden de llegada): sin él salían P5, P6, P7, P8, P3, P4 (el orden en que la base los devolvía). A los que juegan los
 * ordena su score; este orden solo decide entre empatados que el countback no separa. No muta la entrada.
 */
export function equiposEnOrdenDeSalida<E extends EquipoDeRonda>(equipos: readonly E[], grupos: readonly GrupoConRonda[]): E[] {
  const lugarDeLaRonda = new Map<string, number>()
  ;[...grupos].sort(compararComoElPanel).forEach((g, i) => {
    if (g.ronda_libre_id && !lugarDeLaRonda.has(g.ronda_libre_id)) lugarDeLaRonda.set(g.ronda_libre_id, i)
  })
  const lugar = (e: E) => lugarDeLaRonda.get(e.ronda_id) ?? Number.POSITIVE_INFINITY
  return [...equipos].sort((x, y) => {
    const lx = lugar(x)
    const ly = lugar(y)
    if (lx !== ly) return lx < ly ? -1 : 1
    const cx = x.created_at ?? ''
    const cy = y.created_at ?? ''
    if (cx !== cy) return cx < cy ? -1 : 1
    return x.id < y.id ? -1 : x.id > y.id ? 1 : 0
  })
}
