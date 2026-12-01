// src/lib/data/tournaments/tarjetas-de-grupo.ts — Las tarjetas compartidas de cada grupo de un torneo (una ronda libre
// por grupo, la arma el inicio) para el panel del organizador: dónde se anota cada grupo y quién la anota.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'

export interface TarjetaDeGrupo {
  grupoId: string
  nombre: string
  /** `tee_time` tal cual (ISO); se muestra con `horaDeSalidaEnChile`. */
  teeTime: string | null
  /** La ronda del grupo; null si el grupo todavía no tiene tarjeta. */
  rondaId: string | null
  /** Código de la URL del scorer (`/ronda-libre/<codigo>/score-grupo`). */
  codigo: string | null
  /** La tarjeta ya se cerró: se mira, no se anota. */
  cerrada: boolean
  jugadores: string[]
  /** La tarjeta es de demo: no cambia de anotador (`cambiar_anotador_de_grupo` la rechaza). */
  esDemo: boolean
  /**
   * Jugadores de la tarjeta con cuenta (una vez cada cuenta): en formato individual sin anotador, cada uno anota su fila
   * (`/score`); son también a quiénes el organizador puede pasarle la tarjeta.
   */
  cuentas: Array<{ userId: string; nombre: string }>
  /** Lo que el scorer mira para dejar entrar (`elScorerDelGrupoDejaAnotar`). */
  formatoJuego: string | null
  adminMode: boolean
  /** Quien anota la tarjeta (modo admin); su nombre si juega en el grupo. */
  anotador: { userId: string; nombre: string | null } | null
}

interface FilaGrupo {
  id: string
  name: string | null
  tee_time: string | null
  sort_order: number | null
  ronda_libre_id: string | null
  rondas_libres: {
    codigo: string | null
    estado: string | null
    es_demo: boolean | null
    formato_juego: string | null
    admin_mode: boolean | null
    admin_user_id: string | null
    ronda_libre_jugadores: Array<{ nombre: string | null; user_id: string | null }> | null
  } | null
}

function cuentasDe(jugadores: Array<{ nombre: string | null; user_id: string | null }>): TarjetaDeGrupo['cuentas'] {
  const vistas = new Set<string>()
  return jugadores.flatMap((j) => {
    if (!j.user_id || vistas.has(j.user_id)) return []
    vistas.add(j.user_id)
    return [{ userId: j.user_id, nombre: j.nombre?.trim() || 'Jugador' }]
  })
}

/**
 * ¿Se le ofrece al organizador cambiar quién anota esta tarjeta? Espejo de lo que `cambiar_anotador_de_grupo` acepta:
 * la tarjeta existe (torneo iniciado), sigue en curso y no es demo.
 */
export function admiteCambioDeAnotador(t: Pick<TarjetaDeGrupo, 'codigo' | 'cerrada' | 'esDemo'>): boolean {
  return t.codigo != null && !t.cerrada && !t.esDemo
}

/** Grupos del torneo en el orden de salida, con su tarjeta. Lanza si la lectura falla. */
export async function fetchTarjetasDeGrupo(supabase: SupabaseClient, tournamentId: string): Promise<TarjetaDeGrupo[]> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, name, tee_time, sort_order, ronda_libre_id, rondas_libres(codigo, estado, es_demo, formato_juego, admin_mode, admin_user_id, ronda_libre_jugadores(nombre, user_id))')
    .eq('tournament_id', tournamentId)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as FilaGrupo[]).map((g) => {
    const r = g.rondas_libres
    const jugadores = r?.ronda_libre_jugadores ?? []
    const anotadorId = r?.admin_mode ? r.admin_user_id : null
    return {
      grupoId: g.id,
      nombre: g.name?.trim() || 'Grupo',
      teeTime: g.tee_time,
      rondaId: g.ronda_libre_id,
      codigo: r?.codigo ?? null,
      cerrada: esRondaCerrada(r?.estado ?? null),
      jugadores: jugadores.map((j) => j.nombre?.trim() || 'Jugador'),
      esDemo: !!r?.es_demo,
      cuentas: cuentasDe(jugadores),
      formatoJuego: r?.formato_juego ?? null,
      adminMode: !!r?.admin_mode,
      anotador: anotadorId
        ? { userId: anotadorId, nombre: jugadores.find((j) => j.user_id === anotadorId)?.nombre?.trim() || null }
        : null,
    }
  })
}
