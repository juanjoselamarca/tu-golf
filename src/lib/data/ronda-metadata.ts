// ─── Capa de datos para el metadata/OG de la ronda (server-side) ────────────
// Usada por `ronda-libre/[codigo]/layout.tsx` (generateMetadata). Acepta el
// client de Supabase ya creado (server client en SSR) para no acoplar el layout
// a `supabase.from(...)` directo.
//
// Liviana a propósito: el metadata sólo necesita datos de cancha, jugadores y el
// CONTEO de equipos — no resuelve course handicap (a diferencia de loadRondaLibre),
// para no agregar queries en cada render de SSR.

import type { SupabaseClient } from '@supabase/supabase-js'
import { isTeamFormat } from '@/golf/formats'
import { nombreDeLaCanchaDeLaRonda, type FichaDeLaRonda } from '@/golf/courses/club-oficial'
import { unoODeLista } from './postgrest-embebido'
import { fetchHoyosDeLaRonda } from './course-holes'

export interface RondaMetadataJugador {
  nombre: string
  scores: Record<string, number> | null
}

export interface RondaMetadataLight {
  /** El club con su nombre oficial, el mismo de la imagen y el mensaje que acompañan al link. */
  course_name: string
  course_id: string | null
  estado: string
  holes: number
  hoyo_inicio: number | null
  formato_juego: string
  modo_juego: string
  recorridos: string[] | null
  ronda_libre_jugadores: RondaMetadataJugador[]
}

export interface RondaMetadataBundle {
  ronda: RondaMetadataLight
  parMap: Record<number, number>
  /** Cantidad de equipos (formatos por equipo). 0 en individuales. */
  teamCount: number
}

export async function loadRondaMetadata(
  codigo: string,
  supabase: SupabaseClient,
): Promise<RondaMetadataBundle | null> {
  const { data } = await supabase
    .from('rondas_libres')
    .select('id, course_name, course_id, estado, holes, hoyo_inicio, formato_juego, modo_juego, recorridos, ficha:courses!rondas_libres_course_id_fkey(nombre, fedegolf_club_id), ronda_libre_jugadores(nombre, scores)')
    .eq('codigo', codigo)
    .single()

  if (!data) return null
  const r = data as unknown as RondaMetadataLight & { id: string; ficha: FichaDeLaRonda | FichaDeLaRonda[] | null }

  // Par por hoyo (sólo si la ronda está ligada a una cancha). Sale de la fuente
  // única `fetchHoyosDeLaRonda`, que ya viene ordenada y renumerada: la query
  // inline que había acá miraba sólo `course_id` de la ronda y devolvía 0 filas
  // en los complejos de 27 hoyos, donde el par cuelga de los recorridos hijos.
  const parMap: Record<number, number> = {}
  if (r.course_id) {
    const hoyos = await fetchHoyosDeLaRonda(supabase, r.course_id, r.recorridos, 'numero, par, recorrido')
    for (const h of hoyos) parMap[h.numero] = h.par
  }

  // Conteo de equipos por la FK correcta (ronda_id = id de la ronda, NO el código).
  let teamCount = 0
  if (isTeamFormat(r.formato_juego)) {
    const { count } = await supabase
      .from('ronda_equipos')
      .select('id', { count: 'exact', head: true })
      .eq('ronda_id', r.id)
    teamCount = count ?? 0
  }

  return {
    ronda: {
      course_name: nombreDeLaCanchaDeLaRonda(r.course_name, unoODeLista(r.ficha)),
      course_id: r.course_id,
      estado: r.estado,
      holes: r.holes,
      hoyo_inicio: r.hoyo_inicio ?? null,
      formato_juego: r.formato_juego,
      modo_juego: r.modo_juego,
      recorridos: r.recorridos,
      ronda_libre_jugadores: r.ronda_libre_jugadores ?? [],
    },
    parMap,
    teamCount,
  }
}
