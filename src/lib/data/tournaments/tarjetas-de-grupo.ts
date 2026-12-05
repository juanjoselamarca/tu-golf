// src/lib/data/tournaments/tarjetas-de-grupo.ts — Las tarjetas compartidas de cada grupo de un torneo (una ronda libre
// por grupo, la arma el inicio) para el panel del organizador: dónde se anota cada grupo y quién la anota.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { mismaSalida } from '@/golf/torneo/salidas'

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
  /**
   * A quiénes el organizador puede pasarle la tarjeta: las cuentas de las tarjetas de la MISMA SALIDA (mismo `tee_time`;
   * en el Ryder salen 2 matches juntos), primero las del grupo. Sin `tee_time`, solo las del grupo. `grupo`: el nombre
   * del otro grupo cuando la cuenta juega en otro match de la salida (null = juega en este).
   */
  cuentasDeLaSalida: Array<{ userId: string; nombre: string; grupo: string | null }>
  /** Lo que el scorer mira para dejar entrar (`elScorerDelGrupoDejaAnotar`). */
  formatoJuego: string | null
  adminMode: boolean
  /** Quien anota la tarjeta (modo admin); su nombre si juega en la salida (`cuentasDeLaSalida`). */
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

/** La tarjeta del grupo existe (torneo iniciado) y sigue en curso: se anota y se muestra quién la anota. */
export function tarjetaEnCurso(t: Pick<TarjetaDeGrupo, 'codigo' | 'cerrada'>): boolean {
  return t.codigo != null && !t.cerrada
}

/**
 * ¿Se le ofrece al organizador cambiar quién anota esta tarjeta? Tarjeta en curso (`tarjetaEnCurso`) y no demo.
 * `cambiar_anotador_de_grupo` rechaza la cerrada y la demo, pero ACEPTA un grupo sin tarjeta (fija el anotador que la
 * tarjeta heredará al iniciar); el panel lo excluye a propósito: antes de iniciar, el anotador se elige en el grupo.
 */
export function admiteCambioDeAnotador(t: Pick<TarjetaDeGrupo, 'codigo' | 'cerrada' | 'esDemo'>): boolean {
  return tarjetaEnCurso(t) && !t.esDemo
}

/**
 * ¿Se le ofrece al organizador reabrir esta tarjeta (con el torneo en juego, para corregirla)? Cerrada y no demo: la
 * demo no cambia de anotador (`admiteCambioDeAnotador`), así que reabierta nadie podría tomarla para corregir.
 */
export function admiteReabrir(t: Pick<TarjetaDeGrupo, 'codigo' | 'cerrada' | 'esDemo'>): boolean {
  return t.codigo != null && t.cerrada && !t.esDemo
}

/**
 * Las cuentas de la salida de cada tarjeta (`cuentasDeLaSalida`): las del grupo primero, después las de los otros
 * grupos de la misma salida (`mismaSalida`), una vez cada cuenta. Exportada para los tests.
 */
export function cuentasPorSalida(
  tarjetas: Array<Pick<TarjetaDeGrupo, 'grupoId' | 'nombre' | 'teeTime' | 'cuentas'>>,
): Map<string, TarjetaDeGrupo['cuentasDeLaSalida']> {
  const porGrupo = new Map<string, TarjetaDeGrupo['cuentasDeLaSalida']>()
  for (const t of tarjetas) {
    const otras = tarjetas.filter((o) => o.grupoId !== t.grupoId && mismaSalida(o.teeTime, t.teeTime))
    const vistas = new Set<string>()
    const lista: TarjetaDeGrupo['cuentasDeLaSalida'] = []
    for (const g of [t, ...otras]) {
      for (const c of g.cuentas) {
        if (vistas.has(c.userId)) continue
        vistas.add(c.userId)
        lista.push({ userId: c.userId, nombre: c.nombre, grupo: g === t ? null : g.nombre })
      }
    }
    porGrupo.set(t.grupoId, lista)
  }
  return porGrupo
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
  const base = ((data ?? []) as unknown as FilaGrupo[]).map((g) => {
    const r = g.rondas_libres
    const jugadores = r?.ronda_libre_jugadores ?? []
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
      anotadorId: r?.admin_mode ? r.admin_user_id : null,
    }
  })
  const salidas = cuentasPorSalida(base)
  return base.map(({ anotadorId, ...t }) => {
    const cuentasDeLaSalida = salidas.get(t.grupoId) ?? []
    return { ...t, cuentasDeLaSalida, anotador: anotadorDe(anotadorId, cuentasDeLaSalida) }
  })
}

/** El anotador de la tarjeta con su nombre si juega en la salida (si no, null: «Anota otra persona»). */
export function anotadorDe(
  anotadorId: string | null,
  cuentasDeLaSalida: TarjetaDeGrupo['cuentasDeLaSalida'],
): TarjetaDeGrupo['anotador'] {
  if (!anotadorId) return null
  return { userId: anotadorId, nombre: cuentasDeLaSalida.find((c) => c.userId === anotadorId)?.nombre ?? null }
}
