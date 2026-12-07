// src/lib/data/tournaments/anotador-antes-de-iniciar.ts — Quién puede anotar la tarjeta de cada grupo ANTES de
// iniciar (paso Grupos del panel) y a qué grupos se le pone el anotador elegido. Pura: el panel ya tiene los
// inscritos y los grupos. Después del inicio el anotador se cambia en la tarjeta (`cambiarAnotadorDeGrupo`).

import { inscritoAprobado } from '@/golf/tournament-status'
import { mismaSalida } from '@/golf/torneo/salidas'
import { cuentasPorSalida } from './tarjetas-de-grupo'

/** Cómo se nombra el organizador cuando anota él y no juega en la salida. */
export const COPY_ANOTA_EL_ORGANIZADOR = 'Yo (organizador)'
/** La opción de no tener anotador: cada jugador anota su fila (`ningunGrupoConAnotador`). Corta: a 360 px una opción
 *  larga se corta dentro del select («cada uno ar…»); la explicación va debajo (`COPY_SIN_ANOTADOR_DETALLE`). */
export const COPY_SIN_ANOTADOR = 'Sin anotador'
/** Qué significa «Sin anotador», fuera del select. */
export const COPY_SIN_ANOTADOR_DETALLE = 'Cada jugador anota lo suyo.'
/** El anotador guardado ya no sale con el grupo (cambió de grupo o de hora): el inicio lo frena (`motivoAnotadores`). */
export const COPY_NO_SALE_CON_EL_GRUPO = 'no sale con este grupo'

export interface CandidatoAAnotar {
  userId: string
  nombre: string
  /** El nombre del otro grupo cuando juega en otro grupo de la misma salida; null = juega en este (o es el organizador). */
  grupo: string | null
}

interface GrupoDelPanel {
  id: string
  name: string
  tee_time: string | null
  anotador_user_id?: string | null
  players: ReadonlyArray<{ player_id: string; playerName: string }>
}

interface InscritoDelPanel {
  id: string
  user_id?: string | null
  status: string
}

/**
 * A quiénes se les puede dar la tarjeta de cada grupo: los aprobados con cuenta de su salida (los del grupo primero,
 * `cuentasPorSalida`: en la copa salen dos matches juntos y los anota uno) y el organizador. Es el mismo conjunto que
 * acepta el inicio (`motivoAnotadores`: un aprobado con cuenta o el organizador), acotado a la salida.
 */
export function candidatosAAnotar(
  grupos: ReadonlyArray<GrupoDelPanel>,
  inscritos: ReadonlyArray<InscritoDelPanel>,
  organizerId: string | null | undefined,
): Map<string, CandidatoAAnotar[]> {
  const cuentaDe = new Map(
    inscritos.filter((p) => inscritoAprobado(p.status) && p.user_id).map((p) => [p.id, p.user_id as string]),
  )
  const porSalida = cuentasPorSalida(
    grupos.map((g) => ({
      grupoId: g.id,
      nombre: g.name,
      teeTime: g.tee_time,
      cuentas: g.players.flatMap((gp) => {
        const userId = cuentaDe.get(gp.player_id)
        return userId ? [{ userId, nombre: gp.playerName }] : []
      }),
    })),
  )
  const candidatos = new Map<string, CandidatoAAnotar[]>()
  for (const g of grupos) {
    const lista: CandidatoAAnotar[] = [...(porSalida.get(g.id) ?? [])]
    if (organizerId && !lista.some((c) => c.userId === organizerId)) {
      lista.push({ userId: organizerId, nombre: COPY_ANOTA_EL_ORGANIZADOR, grupo: null })
    }
    candidatos.set(g.id, lista)
  }
  return candidatos
}

/** El nombre de cada cuenta que juega en algún grupo (y el del organizador): para nombrar al anotador guardado. */
export function nombresPorCuenta(
  grupos: ReadonlyArray<GrupoDelPanel>,
  inscritos: ReadonlyArray<InscritoDelPanel>,
  organizerId: string | null | undefined,
): Map<string, string> {
  const cuentaDe = new Map(inscritos.filter((p) => p.user_id).map((p) => [p.id, p.user_id as string]))
  const nombres = new Map<string, string>()
  if (organizerId) nombres.set(organizerId, COPY_ANOTA_EL_ORGANIZADOR)
  for (const g of grupos) for (const gp of g.players) {
    const userId = cuentaDe.get(gp.player_id)
    if (userId) nombres.set(userId, gp.playerName)
  }
  return nombres
}

/**
 * Los grupos que reciben el anotador elegido para `grupoId`: él y los de su misma salida que todavía no tienen uno
 * (una salida la anota un solo celular; así el comité elige una vez por salida). Uno que ya tiene anotador no se pisa.
 * Quitar el anotador (`userId` null) toca solo ese grupo.
 */
export function gruposQueTomanElAnotador(
  grupos: ReadonlyArray<Pick<GrupoDelPanel, 'id' | 'tee_time' | 'anotador_user_id' | 'players'>>,
  grupoId: string,
  userId: string | null,
): string[] {
  const elegido = grupos.find((g) => g.id === grupoId)
  if (!elegido) return []
  if (userId == null) return [grupoId]
  const vecinos = grupos.filter(
    (g) => g.id !== grupoId && g.players.length > 0 && !g.anotador_user_id && mismaSalida(g.tee_time, elegido.tee_time),
  )
  return [grupoId, ...vecinos.map((g) => g.id)]
}
