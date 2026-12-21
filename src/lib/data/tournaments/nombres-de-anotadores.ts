// src/lib/data/tournaments/nombres-de-anotadores.ts — El nombre de los anotadores del torneo que no juegan (un padre,
// un caddie: elegidos con el buscador «Otro usuario de Golfers+…»). El navegador no puede leer `profiles` de otro: lo
// da `GET /api/torneos/[slug]/anotadores` (solo para quien administra el torneo). FUENTE ÚNICA del cliente para esa
// lectura (paso Grupos antes de iniciar y panel «En juego»).

/** userId → nombre de cada cuenta elegida para anotar algún grupo del torneo. Lanza si la lectura falla. */
export async function leerNombresDeAnotadores(slug: string): Promise<Map<string, string>> {
  const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/anotadores`)
  if (!res.ok) throw new Error(`anotadores ${res.status}`)
  const json = (await res.json()) as { nombres?: Record<string, string> }
  return new Map(Object.entries(json.nombres ?? {}))
}
