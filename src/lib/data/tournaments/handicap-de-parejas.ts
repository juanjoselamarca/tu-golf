// src/lib/data/tournaments/handicap-de-parejas.ts
//
// Hándicap de pareja/equipo en el panel del organizador (LB Open, Padre-Hijo 10-dic-2026). Antes de iniciar el torneo
// el panel muestra, por cada pareja de scramble/foursome, el hándicap calculado (35/15, el mismo que armaría el inicio)
// y deja que el comité fije el de las parejas que quiera (`tournament_groups.handicap_comite`, en la escala del HCP
// visible del torneo: 18, o los 9 que se juegan en una copa de 9 hoyos del LB Open, `escalaDelHcpVisible`). Con el
// torneo en juego no se edita: el inicio ya lo llevó a la tarjeta (`ronda_equipos`, origen 'comite').

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { esHandicapDelComiteValido, handicapDelComiteMaximo } from '@/golf/ronda-libre/equipos-de-club'
import { escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { fetchRoundPlayConfig } from './rounds'
import { fetchContextoHcpDeEquipos } from './hcp-al-iniciar'
import { handicapsDeEquipoDelGrupo } from './teamRounds'
import type { StartGroup, StartPlayer } from './startTournament'
import type { LecturaParaIniciar } from './leer-para-iniciar'

/**
 * Lo que el panel muestra de una pareja: el calculado (null si no se puede), el del comité (null si no lo fijó) y la
 * escala de los dos (`hoyos`: 18, o 9 en una copa de 9 hoyos del LB Open, donde son los de los 9 que se juegan).
 */
export interface HandicapDePareja {
  grupoId: string
  calculado: number | null
  comite: number | null
  hoyos: 9 | 18
  /** Hoyo de salida del nueve que se juega (1 o 10) en la escala de 9; null a 18. Nombra el nueve: «Front 9». */
  hoyoInicio: 1 | 10 | null
}

/**
 * El inscrito como lo verá el inicio: en WHS, el aprobado sin índice inscrito juega con el de su perfil
 * (`completarIndicesInscritos` lo copia al iniciar). Acá solo se calcula: no se escribe nada.
 */
function comoAlIniciar(p: StartPlayer, hcpCalcMode: string | null | undefined): StartPlayer {
  if (!esModoHcpWhs(hcpCalcMode) || p.handicap_at_registration != null || p.profiles?.indice == null) return p
  return { ...p, handicap_at_registration: p.profiles.indice }
}

/**
 * La cuenta del motor para un torneo: dado quiénes integran un equipo, el HCP con que jugaría (`completo` de
 * `handicapsDeEquipoDelGrupo`, con `fetchContextoHcpDeEquipos`: las MISMAS funciones que el inicio). null = no se puede
 * (falta el contexto de la cancha o un integrante no es un aprobado). Vacía si el formato no tiene HCP de equipo.
 */
async function calculoDelTorneo(svc: SupabaseClient, lectura: Extract<LecturaParaIniciar, { ok: true }>) {
  const { torneo, aprobados } = lectura
  const formato = resolveFormatoJuego(torneo)
  if (!isSharedBallFormat(formato)) return null
  const ronda1 = await fetchRoundPlayConfig(svc, torneo, 1)
  const contexto = await fetchContextoHcpDeEquipos(svc, torneo, ronda1)
  const porId = new Map(aprobados.map((p) => [p.id, comoAlIniciar(p, torneo.hcp_calc_mode)]))
  const handicap = leerHandicapDeEquipo(torneo.team_config)
  const escala = escalaDelHcpVisible(torneo)
  return {
    hoyos: escala.hoyos,
    hoyoInicio: escala.hoyos === 9 ? escala.hoyoInicio : null,
    calcular: (ids: readonly string[]): number | null => {
      const members = ids.map((id) => porId.get(id)).filter((p): p is StartPlayer => p != null)
      // `completo` es el que se muestra: en una copa de 9 hoyos ya es el de esos 9 (`handicapsDeEquipoDelGrupo`).
      return contexto && ids.length > 0 && members.length === ids.length
        ? handicapsDeEquipoDelGrupo({ formato, members, handicap, contexto }).completo
        : null
    },
  }
}

/**
 * Hándicap calculado y del comité de cada pareja con jugadores, con las MISMAS funciones que el inicio
 * (`fetchContextoHcpDeEquipos` + `handicapsDeEquipoDelGrupo`): lo que ve el comité es lo que jugaría la pareja.
 * Vacío si el formato no tiene hándicap de equipo (best ball, individuales, match play).
 */
export async function handicapsDeLasParejas(
  svc: SupabaseClient,
  lectura: Extract<LecturaParaIniciar, { ok: true }>,
): Promise<HandicapDePareja[]> {
  const calculo = await calculoDelTorneo(svc, lectura)
  if (!calculo) return []
  const { hoyos, hoyoInicio } = calculo
  return lectura.grupos
    .filter((g) => g.players.length > 0)
    .map((g) => ({ grupoId: g.id, calculado: calculo.calcular(g.players.map((gp) => gp.player_id)), comite: g.handicap_comite ?? null, hoyos, hoyoInicio }))
}

/** El HCP de un equipo propuesto (pantalla 12): todavía no existe, así que no tiene HCP del comité. */
export interface HandicapDeEquipoPropuesto {
  calculado: number | null
  hoyos: 9 | 18
  hoyoInicio: 1 | 10 | null
}

/**
 * El HCP de los equipos que la app propone antes de crearlos (pantalla 12, «Equipos»): cada equipo es la lista de sus
 * inscritos. La misma cuenta que `handicapsDeLasParejas` (y que el inicio), en el mismo orden que llegaron. null si el
 * formato no tiene HCP de equipo (mejor bola: cada uno juega con el suyo).
 */
export async function handicapsDeEquiposPropuestos(
  svc: SupabaseClient,
  lectura: Extract<LecturaParaIniciar, { ok: true }>,
  equipos: ReadonlyArray<readonly string[]>,
): Promise<HandicapDeEquipoPropuesto[] | null> {
  const calculo = await calculoDelTorneo(svc, lectura)
  if (!calculo) return null
  return equipos.map((ids) => ({ calculado: calculo.calcular(ids), hoyos: calculo.hoyos, hoyoInicio: calculo.hoyoInicio }))
}

export type ResultadoGuardarComite =
  | { ok: true; comite: number | null }
  | { ok: false; status: number; error: string }

export const ERROR_COMITE_OTRO_CAMBIO =
  'Alguien cambió el hándicap de esta pareja recién. Revisa el número que quedó y vuelve a intentar.'
export const ERROR_COMITE_EN_JUEGO = 'Esta pareja ya está jugando: su hándicap se fija antes de iniciar el torneo.'

/**
 * Guarda (o borra, `valor` null = vuelve al calculado) el hándicap del comité de una pareja. Solo antes de iniciar y
 * solo si el número guardado sigue siendo `esperado` (el que vio el comité): si no, 409 y el panel recarga. Si el
 * inicio corre a la vez, su relectura (`gruposDelComiteCambiaron`) lo detecta y deshace.
 */
export async function guardarHandicapDelComite(
  svc: SupabaseClient,
  lectura: Extract<LecturaParaIniciar, { ok: true }>,
  args: { grupoId: string; valor: number | null; esperado: number | null },
): Promise<ResultadoGuardarComite> {
  const { torneo, grupos } = lectura
  if (!isSharedBallFormat(resolveFormatoJuego(torneo))) {
    return { ok: false, status: 409, error: 'Este formato no tiene hándicap de pareja: cada jugador juega con el suyo.' }
  }
  const { hoyos } = escalaDelHcpVisible(torneo)
  if (args.valor !== null && !esHandicapDelComiteValido(args.valor, hoyos)) {
    const tope = handicapDelComiteMaximo(hoyos)
    return { ok: false, status: 400, error: `El hándicap de la pareja va de 0 a ${tope}, sin decimales.` }
  }
  const grupo: StartGroup | undefined = grupos.find((g) => g.id === args.grupoId)
  if (!grupo) return { ok: false, status: 404, error: 'Pareja no encontrada en este torneo' }
  if (grupo.ronda_libre_id) return { ok: false, status: 409, error: ERROR_COMITE_EN_JUEGO }

  let q = svc
    .from('tournament_groups')
    .update({ handicap_comite: args.valor })
    .eq('id', grupo.id)
    .eq('tournament_id', torneo.id)
    .is('ronda_libre_id', null)
  q = args.esperado === null ? q.is('handicap_comite', null) : q.eq('handicap_comite', args.esperado)
  const { data, error } = await q.select('handicap_comite')
  if (error) {
    void captureError(error, { context: 'handicap-de-parejas.guardar', level: 'error', meta: { grupoId: grupo.id } })
    return { ok: false, status: 500, error: 'No se pudo guardar el hándicap. Intenta de nuevo.' }
  }
  if (!data || data.length === 0) {
    // Ninguna fila: o cambió el número, o el inicio le armó la tarjeta entre la lectura y la escritura.
    const { data: ahora } = await svc.from('tournament_groups').select('ronda_libre_id').eq('id', grupo.id).maybeSingle()
    const enJuego = (ahora as { ronda_libre_id: string | null } | null)?.ronda_libre_id != null
    return { ok: false, status: 409, error: enJuego ? ERROR_COMITE_EN_JUEGO : ERROR_COMITE_OTRO_CAMBIO }
  }
  return { ok: true, comite: (data[0] as { handicap_comite: number | null }).handicap_comite ?? null }
}
