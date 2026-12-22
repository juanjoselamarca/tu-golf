// src/golf/courses/tee-sugerido.ts
//
// FUENTE ÚNICA de «¿el tee de este inscrito lo eligió el organizador o lo propuso la app?» (crear torneo v4,
// pantalla 6). No resuelve tees: eso es `resolvePlayerTee` (tee propio → tee de su categoría → tee del torneo, con
// el género del jugador para elegir la fila VARONES o DAMAS de la misma cancha). Acá solo se lee de qué eslabón salió:
//
//   - `confirmado`: el organizador le eligió un tee (`players.tee_id`) que existe en la cancha.
//   - `sugerido`:   sale de su categoría o del tee del torneo; se muestra con borde punteado y se confirma en un toque.
//   - `sin_tee`:    ningún eslabón calza (torneo con tees manuales, o el tee del torneo no existe en la cancha), o el
//                   que calza no tiene rating o slope: el mismo criterio que frena el inicio (`faltaElTeeDelHcp`,
//                   src/golf/courses/jugadores-sin-tee.ts), así la lista pide «Elegir tee» justo a los que frenan.
//
// Confirmar guarda `teeIdAConfirmar` en `players.tee_id`: es el id de la FILA que el motor ya está usando (rojo/F de
// la carta DAMAS para una jugadora, no el rojo/M de la del torneo), así que el tee, el rating, el slope y el HCP no
// cambian al confirmar. Siempre por id, nunca por nombre: «Rojo» y «Rojo Damas» no se confunden.

import { inscritoAprobado } from '@/golf/tournament-status'
import { playerGenderOf, resolvePlayerTee, teeConRatings, type CourseTeeRow, type PlayerGenderSources } from './resolve-player-tee'

export interface InscritoParaTee extends PlayerGenderSources {
  id: string
  status: string | null
  tee_id?: string | null
  categories?: { default_tee_color?: string | null; gender?: string | null } | null
}

export interface TorneoParaTee {
  /** `tournaments.tees`: el tee del torneo ('manual' o null = no hay). */
  tournamentTeesGlobal: string | null
  /** Tees de la cancha del torneo primero, después los de su variante de género (`getTeesElegiblesDelTorneo`). */
  courseTees: CourseTeeRow[]
}

export type TeeDelInscrito =
  | { estado: 'confirmado'; tee: CourseTeeRow }
  | { estado: 'sugerido'; tee: CourseTeeRow; origen: 'category' | 'global'; teeIdAConfirmar: string }
  | { estado: 'sin_tee' }

export function teeDelInscrito(p: InscritoParaTee, t: TorneoParaTee): TeeDelInscrito {
  const { tee, source } = resolvePlayerTee({
    playerTeeId: p.tee_id ?? null,
    categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
    tournamentTeesGlobal: t.tournamentTeesGlobal,
    courseTees: t.courseTees,
    playerGender: playerGenderOf(p),
  })
  if (!teeConRatings(tee)) return { estado: 'sin_tee' }
  if (source === 'manual') return { estado: 'confirmado', tee }
  if (source === 'category' || source === 'global') return { estado: 'sugerido', tee, origen: source, teeIdAConfirmar: tee.id }
  return { estado: 'sin_tee' }
}

export interface TeeAConfirmar {
  playerId: string
  teeId: string
}

/** Los aprobados con tee sugerido y el id a guardar para confirmarlo (en el orden de la lista). */
export function teesPorConfirmar(players: ReadonlyArray<InscritoParaTee>, t: TorneoParaTee): TeeAConfirmar[] {
  const out: TeeAConfirmar[] = []
  for (const p of players) {
    if (!inscritoAprobado(p.status)) continue
    const r = teeDelInscrito(p, t)
    if (r.estado === 'sugerido') out.push({ playerId: p.id, teeId: r.teeIdAConfirmar })
  }
  return out
}

/** El tee que la app le sugeriría hoy sin su tee propio (de su categoría o del torneo); null si ninguno calza. */
function teeSugeridoSinPropio(p: InscritoParaTee, t: TorneoParaTee): string | null {
  const r = teeDelInscrito({ ...p, tee_id: null }, t)
  return r.estado === 'sugerido' ? r.teeIdAConfirmar : null
}

/**
 * Al cambiar algo que decide la sugerencia (el equipo/categoría del inscrito), ¿hay que soltar su tee propio?
 * Solo si el tee que tiene guardado es justo el que le sugería la app antes (lo confirmó tal cual, en un toque): uno
 * elegido a mano (distinto de la sugerencia) se respeta siempre. Se compara por id de fila: el rojo de DAMAS de una
 * jugadora es su sugerencia, no el rojo de VARONES.
 * - Si ahora le sugeriría OTRO tee: se suelta y vuelve a «sugerido» con el nuevo.
 * - Si ahora no hay sugerencia («Sin equipo» en un torneo sin tee): antes de iniciar se suelta igual y queda «Elegir
 *   tee» (lo frena la hoja de inicio); si no, el tee del equipo anterior queda congelado y la próxima vez que cambie de
 *   equipo ya no se reconoce como sugerido. Con el torneo en juego se conserva: su tarjeta ya se juega con ese tee.
 * La asimetría en juego es DELIBERADA: con sugerencia nueva el tee cambia igual (el organizador movió al jugador de
 * equipo y el tee del equipo nuevo es el que corresponde; el panel ya le pidió confirmar el cambio en juego, LB-24),
 * pero sin sugerencia no hay tee al que pasarlo y soltarlo dejaría una tarjeta en juego sin tee: se conserva.
 */
export function teePropioVuelveASugerido(
  antes: InscritoParaTee, despues: InscritoParaTee, t: TorneoParaTee, antesDeIniciar: boolean,
): boolean {
  const propio = antes.tee_id ?? null
  if (!propio) return false
  if (teeSugeridoSinPropio(antes, t) !== propio) return false
  const nuevo = teeSugeridoSinPropio(despues, t)
  if (nuevo === null) return antesDeIniciar
  return nuevo !== propio
}

/**
 * Con el torneo EN JUEGO y sin tee propio, el inscrito juega el tee que le sugiere su categoría (o el del torneo). Si el
 * organizador lo cambia a una categoría con la que ya no le calza ningún tee válido (su `default_tee_color` no existe
 * en la cancha, o pasa a «Sin equipo» en un torneo sin tee), quedaría sin tee a mitad de ronda: su tarjeta sigue con el
 * tee de antes, pero el HCP neto WHS se calcularía con el rating general de la cancha (`faltaElTeeDelHcp`). Se le fija
 * el tee que venía jugando (devuelve su id para guardarlo en `players.tee_id`): es el tee físico de su tarjeta, y el
 * Course Handicap sale del tee que se juega (WHS 6.1). Misma regla que `teePropioVuelveASugerido` en juego: sin tee al
 * que pasarlo, se conserva. null = no hace falta fijar nada.
 */
export function teeAFijarAlCambiarDeCategoria(antes: InscritoParaTee, despues: InscritoParaTee, t: TorneoParaTee): string | null {
  if (antes.tee_id) return null
  const previo = teeDelInscrito(antes, t)
  if (previo.estado !== 'sugerido') return null
  return teeDelInscrito(despues, t).estado === 'sin_tee' ? previo.teeIdAConfirmar : null
}
