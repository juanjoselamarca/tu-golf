// src/lib/data/tournaments/llave-decidir.ts
//
// Lo que decide el comité en un cruce de la llave de match play (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md
// §5, «Decidir»): el desempate de un match AS al último hoyo (D1: nunca el anotador), el walkover y el retiro (la
// adjudicación manda sobre los golpes), el match que no terminó sin nadie retirado ('comite', D1), confirmar el ganador que da la tarjeta cuando la llave no avanzó sola (p. ej. la
// tarjeta se jugó sin la tabla de SI del match), y deshacer una decisión suya. Todo va por RPC bajo `bloquear_llave`
// (`adjudicar_con_la_tarjeta`, `avanzar_llave`, `deshacer_decision_del_cruce`) con reintento en deadlock, y después la
// llave se pone al día (`reconciliarLaLlave`). Un cruce desierto (los dos retirados) se resuelve con dos adjudicaciones,
// nunca con un lado vacío: aquí no se adjudica un cruce al que le falta un jugador.
//
// Desempate, confirmar y 'comite' se deciden sobre lo que el motor leyó de la tarjeta cerrada ('comite' exige que cerrara
// sin terminar: con ganador se confirma, con AS se desempata). Control optimista: antes de correr
// el motor se lee la huella de la tarjeta (`huella_de_la_tarjeta`) y la RPC la compara bajo candado; si alguien la
// reabrió y corrigió entretanto, P0003 y se vuelve a leer todo una vez (después, 409 «la llave cambió»).

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { FINALIZADO_STATUSES, torneoAceptaScores } from '@/golf/tournament-live-status'
import { inscritoAprobado, jugadorFueraDelTorneo } from '@/golf/tournament-status'
import { adjudicacionAutomaticaEnContra, decisionAtadaALaTarjeta, decisionCalzaConElCruce, decisionPorRetiro, decisionSobreLaTarjeta, decisionTrabaReabrirLaTarjeta, type AdjudicacionDelCruce, type DecisionDelComite } from '@/golf/torneo/llave'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { leerCrucesDeLaLlave, MENSAJE_TORNEO_SIN_LLAVE, type CruceGuardado } from './llave'
import { reconciliarLaLlave, resultadoDeLaTarjeta, rpcDeLaLlave } from './llave-reconciliar'
import { leerTarjetasDeLosGrupos } from './match-del-grupo'

export type PedidoDeDecidir =
  | { accion: 'adjudicar'; cruceId: string; decision: DecisionDelComite; ganador: string }
  /** El comité confirma el ganador que da la tarjeta cerrada: avanza como 'jugado', con el resultado del motor. */
  | { accion: 'confirmar'; cruceId: string; ganador: string }
  | { accion: 'deshacer'; cruceId: string }

export type ResultadoDeDecidir =
  | { ok: true; cambio: boolean; llaveAlDia: boolean }
  | { ok: false; status: number; error: string }

export const MENSAJES_DECIDIR = {
  torneoSinJugar: 'La llave se decide con el torneo en juego.',
  cruceNoEncontrado: 'Ese match no es de esta llave.',
  sinRival: 'Este match todavía no tiene rival: se decide cuando lo tenga.',
  ganadorAjeno: 'El ganador tiene que ser uno de los dos jugadores del match.',
  otroGanador: 'Este match ya tiene ganador. Deshaz la decisión para cambiarla.',
  sinTarjeta: 'Este match no tiene tarjeta: se decide sobre un match jugado.',
  tarjetaAbierta: 'La tarjeta del match sigue abierta: ciérrala antes de decidir.',
  sinEmpate: 'El match no terminó empatado al último hoyo: no hay desempate que decidir.',
  retirosCambiaron: 'Cambió quién está retirado en este match. Recarga e intenta de nuevo.',
  tarjetaConResultado: 'La tarjeta ya da un resultado. Recarga.',
  tarjetaSinJuego: 'La tarjeta no tiene juego: revísala antes de decidir.',
  sinGanadorEnLaTarjeta: 'La tarjeta no da un ganador: el match terminó empatado o sin terminar.',
  otroGanadorEnLaTarjeta: 'La tarjeta da otro ganador. Revísala antes de confirmar.',
  deshacerJugado: 'Este resultado salió de la tarjeta: se corrige reabriendo su tarjeta.',
  deshacerBye: 'Un bye no se deshace: es parte del cuadro.',
  sigueRetirado: 'Sigue retirado: reincorpóralo primero.',
  sigueDescalificado: 'Está descalificado: este match no se puede deshacer.',
  siguienteJugado: 'El match siguiente ya se empezó a jugar o está decidido: deshaz primero ese.',
  conDatos: 'La tarjeta del match siguiente tiene datos asociados y no se puede descartar.',
  llaveCambio: 'La llave cambió mientras decidías. Recarga e intenta de nuevo.',
  error: 'No se pudo guardar la decisión. Intenta de nuevo.',
} as const

const no = (status: number, error: string): ResultadoDeDecidir => ({ ok: false, status, error })

/** Veces que se lee y decide de nuevo cuando la RPC responde P0003 (la llave o la tarjeta cambiaron entre lectura y candado). */
export const INTENTOS_DE_DECIDIR = 2

/**
 * Aplica la decisión del comité. `torneo` ya pasó el permiso de la ruta; `porUserId` queda en el cruce como quien
 * decidió. Lanza solo si una lectura falla (la ruta responde 500).
 */
export async function decidirCruce(
  svc: SupabaseClient,
  torneo: { id: string; status: string | null; bracket_mode?: string | null },
  pedido: PedidoDeDecidir,
  porUserId: string,
): Promise<ResultadoDeDecidir> {
  if (!juegaConLlave(torneo.bracket_mode)) return no(409, MENSAJE_TORNEO_SIN_LLAVE)
  if (!torneoAceptaScores(torneo.status) && !FINALIZADO_STATUSES.has(torneo.status ?? '')) return no(409, MENSAJES_DECIDIR.torneoSinJugar)

  for (let intento = 1; ; intento++) {
    const cruce = (await leerCrucesDeLaLlave(svc, torneo.id)).find((c) => c.id === pedido.cruceId)
    if (!cruce) return no(404, MENSAJES_DECIDIR.cruceNoEncontrado)
    const res = pedido.accion === 'deshacer' ? await deshacer(svc, cruce) : await adjudicar(svc, cruce, pedido, porUserId)
    if (res === 'P0003') {
      // Entre la lectura y el candado otro decidió el cruce o la tarjeta cambió: se lee todo de nuevo (una vez).
      if (intento < INTENTOS_DE_DECIDIR) continue
      return no(409, MENSAJES_DECIDIR.llaveCambio)
    }
    if (!res.ok || !res.cambio) return res
    // La decisión ya quedó; si poner al día la llave falla, la próxima pasada lo hace (idempotente).
    const alDia = await reconciliarLaLlave(svc, torneo.id)
    return { ok: true, cambio: true, llaveAlDia: alDia.ok }
  }
}

async function deshacer(svc: SupabaseClient, cruce: CruceGuardado): Promise<ResultadoDeDecidir> {
  if (!cruce.ganador) return { ok: true, cambio: false, llaveAlDia: true }
  if (cruce.decision === 'jugado') return no(409, MENSAJES_DECIDIR.deshacerJugado)
  if (cruce.decision === 'bye') return no(409, MENSAJES_DECIDIR.deshacerBye)
  // Walkover o retiro con el perdedor todavía fuera y el ganador compitiendo: es el único caso que `adjudicar_por_retiro`
  // rehace solo, así que deshacerlo no serviría. Con los dos fuera (cruce desierto: «los-dos», lo decide el comité) o
  // con el ganador fuera, sí se deshace. Un DQ no tiene deshacer: su copy no pide reincorporarlo.
  if (decisionPorRetiro(cruce.decision)) {
    const perdedor = (cruce.ganador === cruce.a ? cruce.b : cruce.a) as string
    const { data, error } = await svc.from('players').select('id, status').in('id', [cruce.ganador, perdedor])
    if (error) throw new Error(error.message ?? 'no se pudo leer a los jugadores del match')
    const estado = new Map(((data ?? []) as Array<{ id: string; status: string | null }>).map((p) => [p.id, p.status]))
    const delPerdedor = estado.get(perdedor)
    if (!inscritoAprobado(delPerdedor) && inscritoAprobado(estado.get(cruce.ganador))) {
      return no(409, delPerdedor === 'disqualified' ? MENSAJES_DECIDIR.sigueDescalificado : MENSAJES_DECIDIR.sigueRetirado)
    }
  }
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('deshacer_decision_del_cruce', { p_match_id: cruce.id }))
  if (error?.code === 'P0003') return no(409, MENSAJES_DECIDIR.siguienteJugado)
  if (error) throw new Error(error.message ?? 'deshacer_decision_del_cruce falló')
  const res = (data ?? {}) as { cambio?: boolean; motivo?: string | null }
  if (res.motivo === 'con-datos') return no(409, MENSAJES_DECIDIR.conDatos)
  return { ok: true, cambio: !!res.cambio, llaveAlDia: true }
}

async function adjudicar(
  svc: SupabaseClient,
  cruce: CruceGuardado,
  pedido: Exclude<PedidoDeDecidir, { accion: 'deshacer' }>,
  porUserId: string,
): Promise<ResultadoDeDecidir | 'P0003'> {
  const decision = pedido.accion === 'confirmar' ? 'jugado' : pedido.decision
  if (!cruce.a || !cruce.b) return no(409, MENSAJES_DECIDIR.sinRival)
  if (pedido.ganador !== cruce.a && pedido.ganador !== cruce.b) return no(400, MENSAJES_DECIDIR.ganadorAjeno)
  if (cruce.ganador) {
    // El mismo ganador con la misma decisión es un reintento (doble toque, red): nada que hacer.
    if (cruce.ganador === pedido.ganador && cruce.decision === decision) return { ok: true, cambio: false, llaveAlDia: true }
    return no(409, MENSAJES_DECIDIR.otroGanador)
  }

  // Walkover, retiro y 'comite' dicen algo de los retiros del cruce: se leen aquí (el panel pudo quedar viejo: alguien
  // reincorporado o retirado entretanto). Sin las dos filas no se sabe: nunca se deja pasar una decisión a ciegas.
  let conRetirado = false
  if (pedido.accion === 'adjudicar' && pedido.decision !== 'desempate') {
    const { data: jugadores, error: jErr } = await svc.from('players').select('id, status').in('id', [cruce.a, cruce.b])
    if (jErr) throw new Error(jErr.message ?? 'no se pudo leer a los jugadores del match')
    const filas = (jugadores ?? []) as Array<{ id: string; status: string | null }>
    if (new Set(filas.map((p) => p.id)).size !== 2) throw new Error('no se leyó a los dos jugadores del match')
    conRetirado = filas.some((p) => jugadorFueraDelTorneo(p.status))
    // Con alguien fuera, 'comite' no calza mire lo que mire la tarjeta: se avisa eso primero.
    if (pedido.decision === 'comite' && conRetirado) return no(409, MENSAJES_DECIDIR.retirosCambiaron)
  }

  let rpc: { nombre: string; args: Record<string, unknown> }
  if (decisionSobreLaTarjeta(decision)) {
    // Desempate, confirmar y 'comite': sobre la tarjeta cerrada, con lo que dice el motor (la misma cadena que avanza
    // la llave). La huella se lee ANTES del motor: si la tarjeta cambia después (reabierta y seguida), la RPC no calza
    // y se vuelve a leer.
    const tarjeta = cruce.groupId ? (await leerTarjetasDeLosGrupos(svc, [cruce.groupId])).get(cruce.groupId) : undefined
    if (!tarjeta) return no(409, MENSAJES_DECIDIR.sinTarjeta)
    if (!esRondaCerrada(tarjeta.estado)) return no(409, MENSAJES_DECIDIR.tarjetaAbierta)
    const { data: huella, error: hErr } = await svc.rpc('huella_de_la_tarjeta', { p_ronda_id: tarjeta.rondaId })
    if (hErr || typeof huella !== 'string') throw new Error(hErr?.message ?? 'huella_de_la_tarjeta sin respuesta')
    const { resultado, texto } = await resultadoDeLaTarjeta(svc, cruce, tarjeta)
    if (pedido.accion === 'confirmar') {
      if (resultado?.estado !== 'ganado') return no(409, MENSAJES_DECIDIR.sinGanadorEnLaTarjeta)
      if (resultado.ganador !== pedido.ganador) return no(409, MENSAJES_DECIDIR.otroGanadorEnLaTarjeta)
    } else if (!decisionCalzaConElCruce(pedido.decision, { conRetirado, tarjeta: resultado })) {
      if (pedido.decision === 'desempate') return no(409, MENSAJES_DECIDIR.sinEmpate)
      // Cerrada sin un match que leer (sin golpes, o el motor no la pudo leer): no hay resultado que decir.
      return no(409, resultado ? MENSAJES_DECIDIR.tarjetaConResultado : MENSAJES_DECIDIR.tarjetaSinJuego)
    }
    rpc = {
      nombre: 'adjudicar_con_la_tarjeta',
      args: {
        p_match_id: cruce.id, p_ganador: pedido.ganador, p_decision: decision, p_resultado: decision === 'jugado' ? texto : null,
        p_ronda_id: tarjeta.rondaId, p_huella: huella, p_por: porUserId,
      },
    }
  } else {
    // Walkover y retiro exigen a alguien fuera (`decisionCalzaConElCruce`): nunca se guarda un retiro que no pasó.
    if (pedido.accion === 'adjudicar' && !decisionCalzaConElCruce(pedido.decision, { conRetirado })) return no(409, MENSAJES_DECIDIR.retirosCambiaron)
    rpc = { nombre: 'avanzar_llave', args: { p_match_id: cruce.id, p_ganador: pedido.ganador, p_decision: decision, p_resultado: null, p_por: porUserId } }
  }
  const { data, error } = await rpcDeLaLlave(() => svc.rpc(rpc.nombre, rpc.args))
  if (error?.code === 'P0003') return 'P0003'
  if (error) throw new Error(error.message ?? `${rpc.nombre} falló`)
  return { ok: true, cambio: (data as { cambio?: boolean } | null)?.cambio !== false, llaveAlDia: true }
}

/** El cruce de la llave embebido en la lectura de un grupo (`tournament_groups → tournament_bracket_matches`). */
export type CruceDelGrupo = { id: string; ganador_player_id: string | null; decision: string | null }

/** Lo que se embebe en la lectura de un grupo para saber si su tarjeta decidió un cruce (`deshacerLaDecisionAlReabrir`). */
export const CRUCE_DEL_GRUPO_EMBED = 'tournament_bracket_matches(id, ganador_player_id, decision)'

/**
 * Reabrir la tarjeta de un cruce que ya avanzó: el resultado que la tarjeta decidió ('jugado', o el desempate atado a
 * ella) se deshace, solo si el match siguiente no tiene juego (`deshacer_decision_del_cruce`: P0003 si ya lo tiene).
 * Walkover y retiro no: la adjudicación manda sobre los golpes. Al cerrarse de nuevo la tarjeta, la llave avanza con
 * el resultado corregido. Quien llama ya reabrió la tarjeta (así ninguna reconciliación la ve cerrada sin ganador y la
 * vuelve a avanzar con el resultado viejo) y la vuelve a cerrar si esto responde 'siguiente-jugado'. Lanza si la base falla.
 */
/** Lo que ve el organizador al reabrir la tarjeta de un cruce que el comité decidió (`decisionDelComiteTrabaReabrir`). */
export const MENSAJE_REABRIR_CON_DECISION_DEL_COMITE = 'Deshaz la decisión del comité primero.'

/**
 * Antes de reabrir la tarjeta de un cruce: ¿lo decidió el comité y esa decisión sigue en pie
 * (`decisionTrabaReabrirLaTarjeta`)? Entonces la tarjeta no se reabre: primero se deshace la decisión. Se mira antes de
 * reabrir y otra vez con el cruce releído después (una decisión que entró en el medio).
 */
export function decisionDelComiteTrabaReabrir(cruce: CruceDelGrupo | null): boolean {
  return !!cruce?.ganador_player_id && decisionTrabaReabrirLaTarjeta(cruce.decision)
}

/**
 * Antes de reabrir la tarjeta de un cruce ya decidido por ella: ¿el match siguiente ya está decidido o tiene una
 * tarjeta jugada (`cruce_siguiente_en_juego`)? Entonces la tarjeta no se toca: la corrección la decide el comité. Es el
 * pre-chequeo; `deshacer_decision_del_cruce` lo vuelve a mirar bajo candado (la carrera). Lanza si la base falla.
 */
export async function siguienteEnJuegoAntesDeReabrir(svc: SupabaseClient, cruce: CruceDelGrupo | null): Promise<boolean> {
  if (!cruce?.ganador_player_id || !decisionAtadaALaTarjeta(cruce.decision)) return false
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('cruce_siguiente_en_juego', { p_match_id: cruce.id }))
  if (error) throw new Error(error.message ?? 'cruce_siguiente_en_juego falló')
  return data === true
}

export async function deshacerLaDecisionAlReabrir(
  svc: SupabaseClient,
  cruce: CruceDelGrupo | null,
): Promise<'sin-cambio' | 'deshecha' | 'siguiente-jugado'> {
  if (!cruce?.ganador_player_id || !decisionAtadaALaTarjeta(cruce.decision)) return 'sin-cambio'
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('deshacer_decision_del_cruce', { p_match_id: cruce.id }))
  if (error?.code === 'P0003') return 'siguiente-jugado'
  if (error) throw new Error(error.message ?? 'deshacer_decision_del_cruce falló')
  // La tarjeta del siguiente tiene datos asociados: tampoco se puede soltar, igual que si se hubiera jugado.
  return (data as { motivo?: string | null } | null)?.motivo === 'con-datos' ? 'siguiente-jugado' : 'deshecha'
}

/** Lo que ve quien deshace «Se retiró» cuando el match que ese retiro adjudicó ya no se puede deshacer solo. */
export const AVISO_RETIRO_EN_LA_LLAVE = 'Su match en la llave ya siguió: lo corrige el organizador.'

/**
 * Deshacer «Se retiró» en un torneo con llave (P1 de la revisión del 4b): el retiro había adjudicado el match al rival
 * (`adjudicar_por_retiro`: walkover o retiro, sin quién decidió). Si el retiro fue un error, esa adjudicación
 * automática se deshace (`deshacer_adjudicacion_por_retiro`, bajo candado: solo si sigue siendo automática y el jugador
 * ya compite) y el match sigue en su tarjeta. Lo que decidió el comité no se toca. Si el cruce siguiente ya se jugó o
 * está decidido (P0003) o su tarjeta tiene datos asociados, nada cambia: queda para el comité (aviso en Sentry y
 * `alComite`). Nunca lanza: el WD ya se deshizo.
 *
 * Recorre TODOS los cruces del jugador que perdió así (`adjudicacionAutomaticaEnContra`, la regla de la base), no solo
 * el último: en eliminación simple hoy es uno solo, pero no depende de la forma del cuadro. Del más avanzado al primero
 * (deshacer uno exige que el siguiente no esté decidido).
 */
export async function deshacerAdjudicacionesPorRetiro(
  svc: SupabaseClient,
  torneoId: string,
  playerIds: readonly string[],
): Promise<{ deshechas: number; alComite: number }> {
  const r = { deshechas: 0, alComite: 0 }
  for (const jugador of playerIds) {
    const meta = { tournamentId: torneoId, jugador }
    try {
      const { data, error } = await svc
        .from('tournament_bracket_matches')
        .select('id, ronda, ganador_player_id, decision, decidido_por')
        .eq('tournament_id', torneoId)
        .or(`player_a_id.eq.${jugador},player_b_id.eq.${jugador}`)
        .order('ronda', { ascending: false })
      if (error) throw new Error(error.message)
      const perdidos = ((data ?? []) as Array<AdjudicacionDelCruce & { id: string }>)
        .filter((cruce) => adjudicacionAutomaticaEnContra(cruce, jugador))
      for (const cruce of perdidos) {
        const { data: res, error: dErr } = await rpcDeLaLlave(() => svc.rpc('deshacer_adjudicacion_por_retiro', { p_match_id: cruce.id, p_jugador: jugador }))
        const { cambio, motivo } = (res ?? {}) as { cambio?: boolean; motivo?: string | null }
        if (dErr?.code === 'P0003' || motivo === 'con-datos') {
          r.alComite++
          void captureError(new Error('deshacer el retiro: el match que adjudicó ya siguió en la llave'), {
            context: 'llave.deshacer-retiro.al-comite', level: 'warning', meta: { ...meta, cruce: cruce.id, motivo: motivo ?? dErr?.code },
          })
        } else if (dErr) {
          throw new Error(dErr.message ?? 'deshacer_adjudicacion_por_retiro falló')
        } else if (cambio) {
          r.deshechas++
        }
      }
    } catch (err) {
      r.alComite++
      void captureError(err, { context: 'llave.deshacer-retiro', level: 'error', meta })
    }
  }
  return r
}
