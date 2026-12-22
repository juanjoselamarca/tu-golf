// src/lib/data/tournaments/anotador-antes-de-iniciar.ts — Quién puede anotar la tarjeta de cada grupo ANTES de
// iniciar (paso Grupos del panel) y a qué grupos se le pone el anotador elegido. Pura: el panel ya tiene los
// inscritos y los grupos. Después del inicio el anotador se cambia en la tarjeta (`cambiarAnotadorDeGrupo`).

import { inscritoAprobado } from '@/golf/tournament-status'
import { agruparPorSalida, cuentaQueNoJuega, mismaSalida, puedeAnotarElGrupo, type JugadorSinCuenta } from '@/golf/torneo/salidas'
import { cuentasPorSalida } from './tarjetas-de-grupo'

/** Cómo se nombra el organizador cuando anota él y no juega en la salida. */
export const COPY_ANOTA_EL_ORGANIZADOR = 'Yo (organizador)'
/** La opción de no tener anotador: cada jugador anota su fila (`ningunGrupoConAnotador`). Corta: a 360 px una opción
 *  larga se corta dentro del select («cada uno ar…»); la explicación va debajo (`COPY_SIN_ANOTADOR_DETALLE`). */
export const COPY_SIN_ANOTADOR = 'Sin anotador'
/** Qué significa «Sin anotador», fuera del select. */
export const COPY_SIN_ANOTADOR_DETALLE = 'Cada jugador anota lo suyo.'
/** Una salida donde ningún jugador tiene cuenta: nadie de ella puede anotar en la app (sin punto final: se compone). */
export const COPY_SALIDA_SIN_CUENTAS = 'Nadie tiene cuenta: anota el organizador, otro usuario o se anota en papel'
/**
 * La opción del selector que abre el buscador de cuentas: anota alguien que no juega (un padre, un caddie) o un jugador
 * inscrito sin su cuenta (inbox Juanjo 09-dic: «se tiene que poder asignar a un usuario con cuenta»).
 */
export const COPY_OTRO_USUARIO = 'Otro usuario de Golfers+…'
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

/** Inscrito aprobado → su cuenta (null sin cuenta): el `cuentaDe` de `puedeAnotarElGrupo` / `cuentaQueNoJuega`. */
export function cuentasDeLosAprobados(inscritos: ReadonlyArray<InscritoDelPanel>): Map<string, string | null> {
  return new Map(inscritos.filter((p) => inscritoAprobado(p.status)).map((p) => [p.id, p.user_id ?? null]))
}

/**
 * Los inscritos aprobados SIN cuenta (nombre escrito a mano) con su grupo (null = sin grupo todavía): el buscador de
 * anotador los compara por nombre con la cuenta encontrada (`homonimoDeOtraSalida`).
 */
export function jugadoresSinCuenta<G extends Pick<GrupoDelPanel, 'players'>>(
  grupos: ReadonlyArray<G>,
  inscritos: ReadonlyArray<InscritoDelPanel & { player_name?: string | null }>,
): JugadorSinCuenta<G>[] {
  return inscritos.flatMap((p) => {
    if (!inscritoAprobado(p.status) || p.user_id) return []
    const grupo = grupos.find((g) => g.players.some((gp) => gp.player_id === p.id)) ?? null
    const nombre = p.player_name?.trim() || grupo?.players.find((gp) => gp.player_id === p.id)?.playerName?.trim() || ''
    return nombre ? [{ nombre, grupo }] : []
  })
}

/**
 * ¿El anotador guardado es alguien que no juega el torneo (`cuentaQueNoJuega`) y no es el organizador? No sale en la
 * lista de candidatos de la salida, pero el inicio lo acepta en cualquiera: el selector lo muestra con su nombre.
 */
export function anotadorQueNoJuega(
  inscritos: ReadonlyArray<InscritoDelPanel>,
  organizerId: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  return userId != null && userId !== organizerId && cuentaQueNoJuega(cuentasDeLosAprobados(inscritos), userId)
}

/**
 * A quiénes se les puede dar la tarjeta de cada grupo: los aprobados con cuenta de su salida (los del grupo primero,
 * `cuentasPorSalida`: en la copa salen dos matches juntos y los anota uno) y el organizador. Es el mismo conjunto que
 * acepta el inicio para un jugador (`puedeAnotarElGrupo`), acotado a la salida. Alguien que no juega se elige aparte
 * (`COPY_OTRO_USUARIO`, buscador de cuentas).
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
 * Los grupos que reciben el anotador elegido para `grupoId`: él y TODOS los de su misma salida con jugadores. Una salida
 * la anota un solo celular y el comité la elige una vez (decisión de Juanjo, 08-dic: «uno por salida que lleva los dos
 * match»): elegir o quitar el anotador escribe lo mismo en toda la salida, sin dejarla mezclada. Sin hora no hay
 * salida compartida: solo ese grupo. Solo copa y bola compartida (`porSalida` de `useAnotadorDeGrupos`).
 */
export function gruposQueTomanElAnotador(
  grupos: ReadonlyArray<Pick<GrupoDelPanel, 'id' | 'tee_time' | 'players'>>,
  grupoId: string,
): string[] {
  const elegido = grupos.find((g) => g.id === grupoId)
  if (!elegido) return []
  const vecinos = grupos.filter((g) => g.id !== grupoId && g.players.length > 0 && mismaSalida(g.tee_time, elegido.tee_time))
  return [grupoId, ...vecinos.map((g) => g.id)]
}

/** Los grupos con jugadores agrupados por salida (`agruparPorSalida`), en orden. */
export function salidasConJugadores<G extends { tee_time: string | null; players: ReadonlyArray<unknown> }>(grupos: ReadonlyArray<G>): G[][] {
  return agruparPorSalida(grupos, (g) => g.players.length > 0)
}

/** Una salida cuyo anotador hay que emparejar (quedó mezclada o con alguien que ya no juega en ella). */
export interface AjusteDeAnotador {
  grupos: string[]
  nombres: string[]
  /** El que queda para toda la salida; null = sin anotador (hay que elegir). */
  userId: string | null
}

/**
 * Las salidas que, tras un cambio de hora a mano, quedaron con anotadores distintos entre sus grupos o con uno que ya
 * no juega en ella. Válido = `puedeAnotarElGrupo` (la regla del inicio y del selector: un jugador de la salida, el
 * organizador o una cuenta que no juega el torneo). A cada una le toca UN anotador: el primero válido
 * de sus grupos, en orden; si ninguno sirve, ninguno (y se avisa que hay que elegir). Las salidas parejas no se tocan.
 * Solo los grupos con jugadores, como el inicio.
 */
export function ajustesDeAnotadorPorSalida(
  grupos: ReadonlyArray<Pick<GrupoDelPanel, 'id' | 'name' | 'tee_time' | 'anotador_user_id' | 'players'>>,
  /** `cuentasDeLosAprobados`: quién juega en cada salida y quién no juega el torneo (vale en cualquier salida). */
  cuentaDe: ReadonlyMap<string, string | null>,
  organizerId: string | null | undefined,
): AjusteDeAnotador[] {
  const salidas = salidasConJugadores(grupos)
  const ajustes: AjusteDeAnotador[] = []
  for (const s of salidas) {
    const valido = (u: string | null | undefined): u is string =>
      u != null && puedeAnotarElGrupo(s[0], grupos, cuentaDe, u, organizerId)
    const queda = s.find((g) => valido(g.anotador_user_id))?.anotador_user_id ?? null
    if (s.every((g) => (g.anotador_user_id ?? null) === queda)) continue
    ajustes.push({ grupos: s.map((g) => g.id), nombres: s.map((g) => g.name), userId: queda })
  }
  return ajustes
}

/**
 * La salida de cada grupo para el selector «Anota»: UNO por salida (decisión de Juanjo, 08-dic). El primer grupo con
 * jugadores de la salida lleva el selector; los demás dicen quién la anota. `otros` = los otros grupos de la salida.
 * `primero.anotadorUserId`: el anotador del primero. Un grupo que no lo comparte (un match que llegó después a la
 * salida y no lo heredó) lleva su propio selector: decir «igual que Match 1» sería falso (LB Ryder, 11-dic).
 */
export function salidaDelAnotador(
  grupos: ReadonlyArray<Pick<GrupoDelPanel, 'id' | 'name' | 'tee_time' | 'players' | 'anotador_user_id'>>,
): Map<string, { primero: { id: string; nombre: string; anotadorUserId: string | null }; otros: string[] }> {
  const salidas = salidasConJugadores(grupos)
  const de = new Map<string, { primero: { id: string; nombre: string; anotadorUserId: string | null }; otros: string[] }>()
  for (const s of salidas) for (const g of s) {
    de.set(g.id, {
      primero: { id: s[0].id, nombre: s[0].name, anotadorUserId: s[0].anotador_user_id ?? null },
      otros: s.filter((x) => x.id !== g.id).map((x) => x.name),
    })
  }
  return de
}
