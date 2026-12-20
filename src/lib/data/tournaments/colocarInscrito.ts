// src/lib/data/tournaments/colocarInscrito.ts
//
// Agregar, mover o borrar a un inscrito con el torneo EN JUEGO (#814 · PR3). Una sola primitiva:
//
//   leer → `planDeColocar` (puro: `motivoParaNoColocar` + los argumentos de la RPC) → RPC `colocar_inscrito_en_grupo`
//
// La app planifica para responder rápido y con un motivo claro; la RPC es la autoridad: re-verifica bajo lock lo que
// el plan leyó (`p_esperado`, control optimista) y vuelve a evaluar todo lo que depende de los golpes. Si otro cambio
// gana la carrera, la RPC devuelve `conflicto` y esta capa relee y replanifica (máx. `MAX_REINTENTOS_COLOCAR`).
//
// Nada de lo que decide la regla viene del cliente: el formato y la política salen del torneo leído de la base
// (`resolveFormatoJuego` → `politicaDeColocar`), el hándicap de cada equipo se calcula acá con los que COMPITEN
// (`miembrosQueCompiten`, el mismo conteo de la RPC) y la fila nueva con `filaDeHandicapDeTorneo` (la del inicio).
// Plan: docs/superpowers/plans/2026-11-18-gestion-en-juego-814.md (D1-D14).

import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { hoyosAnotados } from '@/golf/ronda-libre/progreso-de-ronda'
import { filaDeHandicapDeTorneo } from '@/golf/ronda-libre/handicap-tarjeta-de-torneo'
import {
  esCodigoMotivoColocar,
  estadoDelInscrito,
  MENSAJE_MOTIVO_DESCONOCIDO,
  mensajeDeMotivo,
  miembrosQueCompiten,
  motivoParaNoColocar,
  politicaDeColocar,
  tamanoDeEquipoConfigurado,
  tarjetaTieneAnotaciones,
  type TamanoDeEquipoEnJuego,
  type CodigoMotivoColocar,
  type GrupoEnJuego,
  type OperacionEnJuego,
  type PoliticaDeColocar,
} from '@/golf/torneo/gestion-en-juego'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { playerName } from './motivo-para-no-iniciar'
import { fetchRoundPlayConfig } from './rounds'
import { fetchContextoHcpDeEquipos, type ContextoHcpDeEquipos } from './startTournament'
import { leerColocar, leerGrupo, type GrupoDelTorneo, type GrupoLeido, type InscritoLeido, type LecturaDeColocar } from './leer-colocar'
export { INSCRITO_PARA_COLOCAR_SELECT, leerColocar, type GrupoLeido, type InscritoLeido, type LecturaDeColocar } from './leer-colocar'
import { handicapsDeEquipoDelGrupo, isProducerTeamFormat } from './teamRounds'
import type { TorneoParaEditar } from './editarHandicapInscrito'
import { teeDeLaTarjetaDeTorneo, type ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'
import { contextoTeesDelTorneo } from './tabla-si-del-match'
import { trioDelDestino, type ConteoDelTrio } from './trio-en-juego'
import { leerModoDeLlave, tieneLlaveArmada } from './llave'
import { esJugadorEnLaLlave, MENSAJE_GRUPOS_DE_LA_LLAVE, MENSAJE_JUGADOR_EN_LA_LLAVE_EN_JUEGO } from './llave-errores'

// ─── Plan (puro) ─────────────────────────────────────────────────────────────────────────────────────────────

/** Huella de un inscrito en `p_esperado`: lo que entra al hándicap de equipo (formato exacto de la RPC). */
export interface HuellaDeInscrito {
  status: string
  handicap: number | null
  tee_id: string | null
  genero: string | null
  category_id: string | null
}

export function huellaDe(p: InscritoLeido): HuellaDeInscrito {
  return {
    status: p.status,
    handicap: p.handicap_at_registration ?? null,
    tee_id: p.tee_id ?? null,
    genero: p.genero ?? null,
    category_id: p.category_id ?? null,
  }
}

/** Los argumentos de `colocar_inscrito_en_grupo` (formato exacto: ver la migración 20261122100000). */
export interface ArgumentosDeColocar {
  p_tournament_id: string
  p_player_id: string
  p_grupo_destino: string | null
  p_esperado: {
    inscrito: HuellaDeInscrito & { grupo: string | null }
    grupos: Array<{ group_id: string; ronda_libre_id: string | null; jugadores: Array<HuellaDeInscrito & { player_id: string }> }>
  }
  /** `tees`: el tee resuelto del inscrito (LB-24); la RPC lo graba en la fila (migración 20261202120100). */
  p_fila: { nombre: string; handicap?: number | null; handicap_de_inscripcion?: boolean; tees?: string | null } | null
  p_equipos: Array<{ group_id: string; handicap_equipo: number | null; handicap_equipo_juego: number | null }>
  p_politica: PoliticaDeColocar
  p_borrar_inscrito: boolean
}

/** Motivo para no hacerlo: el de la regla, o uno de esta capa. */
export interface MotivoDeColocar {
  codigo: CodigoMotivoColocar
  mensaje: string
  ofreceRetirar: boolean
}

/** Para confirmar una acción que toca golpes (D2, D4, D9): hoyos que lleva el inscrito y los del grupo destino. */
export interface GolpesEnJuego {
  inscrito: number
  destino: number
}

export type PlanDeColocar =
  | { motivo: MotivoDeColocar }
  | { args: ArgumentosDeColocar; operacion: OperacionEnJuego['tipo']; golpes: GolpesEnJuego | null }

const rechazo = (codigo: CodigoMotivoColocar): { motivo: MotivoDeColocar } => ({
  motivo: { codigo, mensaje: mensajeDeMotivo(codigo), ofreceRetirar: false },
})

function hoyosDe(g: GrupoLeido): number[] {
  return g.tarjeta ? hoyosJugadosDeLaRonda(g.tarjeta.hoyo_inicio, g.tarjeta.holes) : []
}

/** `GrupoEnJuego` de un grupo leído, con los conteos de la RPC (`miembros` = los que compiten). */
export function grupoEnJuego(g: GrupoLeido, compartida: boolean): GrupoEnJuego {
  const hoyos = hoyosDe(g)
  return {
    id: g.id,
    miembros: miembrosQueCompiten(g.jugadores).length,
    integrantes: g.filas.length,
    tieneGolpes: compartida
      ? tarjetaTieneAnotaciones(g.equipoScores, hoyos)
      : g.filas.some((f) => tarjetaTieneAnotaciones(f.scores, hoyos)),
  }
}

/**
 * Qué escribe la colocación, o por qué no. PURA. `contexto` es obligatorio si algún equipo de bola compartida queda
 * con jugadores suficientes para tener hándicap (como en `planDeEdicion`).
 */
export function planDeColocar(args: {
  torneo: Pick<TorneoParaEditar, 'id' | 'status' | 'total_rounds' | 'format' | 'formato_juego' | 'hcp_calc_mode' | 'team_config'>
  lectura: LecturaDeColocar
  destinoId: string | null
  contexto: ContextoHcpDeEquipos | null
  /** Tees de la cancha del torneo (y su carta hermana): con ellos la fila nueva nace con el tee del inscrito. */
  teesDelTorneo?: ContextoTeesDelTorneo | null
  /** Scramble de parejas con destino: el conteo del trío (`leerTrioDelDestino`); sin él, el destino no puede ser el trío. */
  trio?: ConteoDelTrio | null
}): PlanDeColocar | { error: 'equipo-sin-contexto' } {
  const { torneo, lectura, destinoId, contexto, teesDelTorneo } = args
  const formato = resolveFormatoJuego(torneo)
  const handicap = leerHandicapDeEquipo(torneo.team_config)
  // El tope del destino es el del panel y el del inicio (`maxJugadoresDelGrupo`): el tamaño del torneo o el trío.
  const tamano: TamanoDeEquipoEnJuego = {
    tamano: tamanoDeEquipoConfigurado(torneo.team_config),
    trio: args.trio && lectura.destino ? { handicap, handicapComite: lectura.destino.handicapComite ?? null, ...args.trio } : null,
  }
  const politica = politicaDeColocar(formato, tamano)
  if (!politica) return rechazo('formato-desconocido')
  // Respuesta rápida de lo que la RPC exige bajo lock.
  if (torneo.status !== 'in_progress') return rechazo('torneo-no-en-juego')
  if ((torneo.total_rounds ?? 1) > 1) return rechazo('torneo-varias-rondas')

  const { inscrito, origen, destino, jugadorRondaId } = lectura
  if (origen && destino && origen.id === destino.id) return rechazo('mismo-grupo')
  for (const g of [origen, destino]) {
    if (!g) continue
    if (!g.tarjeta) return rechazo('grupo-sin-tarjeta')
    if (g.tarjeta.estado !== 'en_curso') return rechazo('tarjeta-cerrada')
  }

  const compartida = politica.bola_compartida
  const gOrigen = origen ? grupoEnJuego(origen, compartida) : null
  const gDestino = destino ? grupoEnJuego(destino, compartida) : null
  const op: OperacionEnJuego = !destinoId
    ? { tipo: 'borrar', origen: gOrigen }
    : gOrigen ? { tipo: 'mover', origen: gOrigen, destino: gDestino! } : { tipo: 'agregar', destino: gDestino! }

  // Golpes del inscrito: su fila y, sin grupo o al borrar, su tarjeta individual (espejo de `v_ins_golpes`).
  const suFila = origen?.filas.find((f) => f.id === jugadorRondaId) ?? null
  const hoyosSuyos = suFila && origen ? hoyosAnotados(suFila.scores, hoyosDe(origen)) : 0
  const tieneGolpes = hoyosSuyos > 0 || ((!origen || op.tipo === 'borrar') && lectura.golpesEnTarjetaIndividual)
  const estado = estadoDelInscrito(inscrito.status)

  const m = motivoParaNoColocar(formato, op, { tieneGolpes, estado, tieneFila: jugadorRondaId != null }, handicap, tamano)
  if (m) return { motivo: { codigo: m.codigo, mensaje: m.mensaje, ofreceRetirar: m.ofreceRetirar } }

  // Equipos: cada grupo tocado que queda con filas lleva su hándicap, con los que COMPITEN después de la operación.
  // D12: un sin aprobar que llega a un grupo entra aprobado.
  const p_equipos: ArgumentosDeColocar['p_equipos'] = []
  if (politica.equipo) {
    const llega: InscritoLeido = { ...inscrito, status: estado === 'sin-aprobar' ? 'approved' : inscrito.status }
    const despues: Array<{ g: GrupoLeido; enJuego: GrupoEnJuego; jugadores: InscritoLeido[]; filas: number }> = []
    if (origen && gOrigen) {
      despues.push({
        g: origen,
        enJuego: gOrigen,
        jugadores: origen.jugadores.filter((j) => j.id !== inscrito.id),
        filas: origen.filas.length - (jugadorRondaId ? 1 : 0),
      })
    }
    if (destino && gDestino) {
      despues.push({ g: destino, enJuego: gDestino, jugadores: [...destino.jugadores, llega], filas: 1 })
    }
    const min = politica.jugadores_por_equipo?.min ?? 1
    for (const { g, enJuego, jugadores, filas } of despues) {
      if (filas <= 0) continue
      const compiten = miembrosQueCompiten(jugadores)
      if (!compartida) {
        p_equipos.push({ group_id: g.id, handicap_equipo: null, handicap_equipo_juego: null })
        continue
      }
      // Si los que compiten no cambian (sale un sin aprobar o un WD/DQ), el equipo es el mismo: se reescribe el
      // hándicap guardado, sin recalcular (no cambia el neto de un equipo por algo que no lo toca).
      const guardado = g.equipoHandicap
      // Hándicap fijado (del comité, LB Open): es el número que decidió el comité para esa pareja, no sale de los
      // índices de quienes la forman. Se conserva tal cual.
      if (g.equipoHandicapFijado && guardado) {
        p_equipos.push({ group_id: g.id, handicap_equipo: guardado.completo, handicap_equipo_juego: guardado.juego })
        continue
      }
      // El comité fijó el número de este grupo pero su tarjeta ya no tiene ese equipo (la pareja se vació en juego y la
      // RPC lo recrearía 'calculado'): no se recalcula por índices a escondidas. Falla cerrado.
      if (g.handicapComite != null) return rechazo('pareja-del-comite-sin-equipo')
      const mismos = mismosIds(miembrosQueCompiten(g.jugadores), compiten)
      if (mismos && guardado && (compiten.length < min || (guardado.completo !== null && guardado.juego !== null))) {
        p_equipos.push({ group_id: g.id, handicap_equipo: guardado.completo, handicap_equipo_juego: guardado.juego })
        continue
      }
      if (compiten.length < min) {
        // Un equipo que ya juega no se queda sin hándicap: la RPC lo pisaría con null y cambiaría su neto (falla
        // cerrado; con los motivos de arriba no debería llegar acá).
        if (enJuego.tieneGolpes) return rechazo('equipo-con-golpes-incompleto')
        p_equipos.push({ group_id: g.id, handicap_equipo: null, handicap_equipo_juego: null })
        continue
      }
      if (!contexto) return { error: 'equipo-sin-contexto' }
      const hcp = handicapsDeEquipoDelGrupo({
        formato,
        members: compiten,
        handicap,
        contexto,
      })
      if (hcp.completo === null) return rechazo('handicap-de-equipo')
      p_equipos.push({ group_id: g.id, handicap_equipo: hcp.completo, handicap_equipo_juego: hcp.juego })
    }
  }

  // Fila nueva: llega a un grupo sin fila (agregar, o un sin aprobar que se aprueba, D12). La del inicio.
  let p_fila: ArgumentosDeColocar['p_fila'] = null
  if (destino && !jugadorRondaId) {
    p_fila = { nombre: playerName(inscrito), ...filaDeHandicapDeTorneo(inscrito, torneo.hcp_calc_mode, isProducerTeamFormat(formato)) }
    // LB-24: con el tee resuelto (manual → categoría → global, con género), igual que la fila que nace al iniciar.
    if (teesDelTorneo) p_fila.tees = teeDeLaTarjetaDeTorneo(inscrito, teesDelTorneo)?.nombre ?? null
  }

  const grupos = [origen, destino].filter((g): g is GrupoLeido => !!g)
  const argsRpc: ArgumentosDeColocar = {
    p_tournament_id: torneo.id,
    p_player_id: inscrito.id,
    p_grupo_destino: destinoId,
    p_esperado: {
      inscrito: { ...huellaDe(inscrito), grupo: origen?.id ?? null },
      grupos: grupos.map((g) => ({
        group_id: g.id,
        ronda_libre_id: g.ronda_libre_id,
        jugadores: g.jugadores.map((j) => ({ player_id: j.id, ...huellaDe(j) })),
      })),
    },
    p_fila,
    p_equipos,
    p_politica: politica,
    p_borrar_inscrito: !destinoId,
  }

  const hoyosDestino = destino ? Math.max(0, ...hoyosDelGrupo(destino, compartida)) : 0
  const tocaGolpes = op.tipo !== 'borrar' && (tieneGolpes || !!gOrigen?.tieneGolpes || !!gDestino?.tieneGolpes)
  return { args: argsRpc, operacion: op.tipo, golpes: tocaGolpes ? { inscrito: hoyosSuyos, destino: hoyosDestino } : null }
}

function mismosIds(a: ReadonlyArray<{ id: string }>, b: ReadonlyArray<{ id: string }>): boolean {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((x) => x.id))
  return b.every((x) => ids.has(x.id))
}

/** Hoyos anotados por fila (o del equipo, en bola compartida): "el grupo destino va en el M". */
function hoyosDelGrupo(g: GrupoLeido, compartida: boolean): number[] {
  const hoyos = hoyosDe(g)
  if (compartida) return [hoyosAnotados(g.equipoScores, hoyos)]
  return g.filas.map((f) => hoyosAnotados(f.scores, hoyos))
}

// ─── Escritura ───────────────────────────────────────────────────────────────────────────────────────────────

export type ResultadoColocar =
  | { ok: true; operacion: OperacionEnJuego['tipo']; aprobado: boolean; jugadorRondaId: string | null }
  | { ok: false; motivo: CodigoMotivoColocar; mensaje: string; ofreceRetirar: boolean }
  /** Toca golpes y el organizador no lo confirmó (D2, D4, D9): la UI muestra los hoyos y vuelve con `confirmado`. */
  | { ok: false; motivo: 'requiere-confirmacion'; mensaje: string; ofreceRetirar: false; golpes: GolpesEnJuego }
  | { ok: false; motivo: MotivoDeFalla; mensaje: string; ofreceRetirar: false }

/** Fallas de esta capa (no de las reglas): `grupos-de-la-llave` = el torneo tiene llave; los grupos los arma ella. */
type MotivoDeFalla = 'no-existe' | 'grupo-no-existe' | 'cambio-el-origen' | 'error' | 'grupos-de-la-llave' | 'jugador-en-la-llave'

/** Reintentos cuando otro cambio gana la carrera (`conflicto`). */
export const MAX_REINTENTOS_COLOCAR = 3

/**
 * ¿El torneo tiene llave armada? Decide la fuente canónica, `juegaConLlave(bracket_mode)` (no el formato): sin llave
 * la tabla ni se consulta. `bracket_mode` viene en el torneo leído (`leerTorneoParaColocar`); si quien llama no lo
 * leyó (undefined), se lee aquí: nunca se asume «sin llave» por no haberlo leído.
 */
async function torneoConLlave(svc: SupabaseClient, torneo: TorneoParaEditar): Promise<boolean> {
  const modo = torneo.bracket_mode !== undefined ? torneo.bracket_mode : await leerModoDeLlave(svc, torneo.id)
  return juegaConLlave(modo) && (await tieneLlaveArmada(svc, torneo.id))
}

export const MENSAJE_REQUIERE_CONFIRMACION = 'Este cambio toca golpes ya anotados. Confírmalo para seguir.'

const falla = (motivo: MotivoDeFalla): Exclude<ResultadoColocar, { ok: true }> => ({
  ok: false,
  motivo,
  ofreceRetirar: false,
  mensaje: {
    'no-existe': 'Jugador no encontrado en este torneo.',
    'grupo-no-existe': 'Ese grupo no es de este torneo.',
    'cambio-el-origen': mensajeDeMotivo('conflicto'),
    error: 'No se pudo hacer el cambio. Intenta de nuevo.',
    'grupos-de-la-llave': MENSAJE_GRUPOS_DE_LA_LLAVE,
    'jugador-en-la-llave': MENSAJE_JUGADOR_EN_LA_LLAVE_EN_JUEGO,
  }[motivo],
})

/**
 * Coloca a `playerId` en `destinoId` (null = borrarlo). El caller ya validó sesión y organizador.
 *  - `desde`: el grupo en que el organizador lo vio (null = sin grupo; undefined = no se exige, p. ej. borrar). Si
 *    ya no está ahí, no se escribe: lo movió otro y la intención ya no aplica.
 *  - `confirmado`: el organizador confirmó una acción que toca golpes.
 */
export async function colocarInscrito(
  svc: SupabaseClient,
  torneo: TorneoParaEditar,
  playerId: string,
  destinoId: string | null,
  opciones: { desde?: string | null; confirmado?: boolean } = {},
): Promise<ResultadoColocar> {
  const meta = { tournamentId: torneo.id, playerId, destinoId }
  try {
    if (await torneoConLlave(svc, torneo)) return falla('grupos-de-la-llave')
    let contexto: ContextoHcpDeEquipos | null | undefined
    const leerContexto = async () => {
      if (contexto !== undefined) return contexto
      contexto = await fetchContextoHcpDeEquipos(svc, torneo, await fetchRoundPlayConfig(svc, torneo, 1))
      return contexto
    }
    const compartida = isSharedBallFormat(resolveFormatoJuego(torneo))
    // Con destino puede nacer una fila: necesita el tee del inscrito. Si no se puede leer, no se escribe nada.
    const teesDelTorneo = destinoId
      ? await contextoTeesDelTorneo(svc, canchaDeLosTeesDelTorneo(torneo), torneo.tees ?? null)
      : null

    for (let intento = 1; intento <= MAX_REINTENTOS_COLOCAR; intento++) {
      const lectura = await leerColocar(svc, torneo.id, playerId, destinoId)
      if (lectura === 'no-existe' || lectura === 'grupo-no-existe') return falla(lectura)
      if (lectura === 'inconsistente') {
        void captureError(new Error('colocar-inscrito: el inscrito está en más de un grupo'), { context: 'colocar-inscrito.inconsistente', level: 'error', meta })
        return falla('error')
      }
      if (opciones.desde !== undefined && (lectura.origen?.id ?? null) !== opciones.desde) return falla('cambio-el-origen')

      const plan = planDeColocar({ torneo, lectura, destinoId, contexto: compartida ? await leerContexto() : null, teesDelTorneo, trio: await trioDelDestino(svc, torneo, destinoId, playerId) })
      if ('error' in plan) {
        void captureError(new Error(`colocar-inscrito: ${plan.error}`), { context: 'colocar-inscrito.plan', level: 'error', meta })
        return falla('error')
      }
      if ('motivo' in plan) return { ok: false, motivo: plan.motivo.codigo, mensaje: plan.motivo.mensaje, ofreceRetirar: plan.motivo.ofreceRetirar }
      if (plan.golpes && !opciones.confirmado) {
        return { ok: false, motivo: 'requiere-confirmacion', mensaje: MENSAJE_REQUIERE_CONFIRMACION, ofreceRetirar: false, golpes: plan.golpes }
      }

      let { data, error } = await svc.rpc('colocar_inscrito_en_grupo', plan.args)
      // Migración 20261202120100 sin aplicar: la RPC vieja no conoce p_fila.tees. Se reintenta sin el tee (la fila
      // hereda el de la ronda, como antes); queda en Sentry para saber que falta aplicarla.
      if (error && plan.args.p_fila && 'tees' in plan.args.p_fila && /p_fila mal formada/.test(error.message ?? '')) {
        void captureError(error, { context: 'colocar-inscrito.rpc-sin-tees', level: 'warning', meta })
        const { tees: _sinTee, ...filaVieja } = plan.args.p_fila
        ;({ data, error } = await svc.rpc('colocar_inscrito_en_grupo', { ...plan.args, p_fila: filaVieja }))
      }
      if (esJugadorEnLaLlave(error)) return falla('jugador-en-la-llave')
      if (error) {
        void captureError(error, { context: 'colocar-inscrito.rpc', level: 'error', meta })
        return falla('error')
      }
      const res = data as { ok?: boolean; motivo?: unknown; ofrece_retirar?: boolean; operacion?: OperacionEnJuego['tipo']; aprobado?: boolean; jugador_ronda_id?: string | null } | null
      if (res?.ok === true) {
        return { ok: true, operacion: res.operacion ?? plan.operacion, aprobado: res.aprobado === true, jugadorRondaId: res.jugador_ronda_id ?? null }
      }
      if (res?.motivo === 'conflicto') continue
      if (!esCodigoMotivoColocar(res?.motivo)) {
        void captureError(new Error(`colocar-inscrito: respuesta inesperada de la RPC: ${JSON.stringify(res)}`), { context: 'colocar-inscrito.respuesta', level: 'error', meta })
        return { ok: false, motivo: 'error', mensaje: MENSAJE_MOTIVO_DESCONOCIDO, ofreceRetirar: false }
      }
      const ofreceRetirar = res?.ofrece_retirar === true
      return { ok: false, motivo: res.motivo, mensaje: mensajeDeMotivo(res.motivo, { ofreceRetirar }), ofreceRetirar }
    }
    return { ok: false, motivo: 'conflicto', mensaje: mensajeDeMotivo('conflicto'), ofreceRetirar: false }
  } catch (err) {
    void captureError(err, { context: 'colocar-inscrito', level: 'error', meta })
    return falla('error')
  }
}

/**
 * Prechequeo del alta con grupo (POST players con `groupId`): evalúa `planDeColocar` con un inscrito nuevo (aprobado,
 * sin grupo ni golpes) sobre el grupo destino leído. Cualquier motivo de las reglas es un rechazo ANTES de inscribir
 * (409 sin crear un inscrito suelto), igual que `grupo-no-existe` y `requiere-confirmacion` (destino con golpes sin
 * `confirmado`). Devuelve null si se puede inscribir. El 207 de la ruta queda solo para lo que depende del jugador
 * (el hándicap real del equipo), lo que solo ve la RPC bajo lock (`tarjeta-con-timba`) y las carreras.
 */
export async function prechequearAltaConGrupo(
  svc: SupabaseClient,
  torneo: TorneoParaEditar,
  destinoId: string,
  confirmado: boolean,
): Promise<Exclude<ResultadoColocar, { ok: true }> | null> {
  const meta = { tournamentId: torneo.id, destinoId }
  try {
    if (await torneoConLlave(svc, torneo)) return falla('grupos-de-la-llave')
    const { data: g, error } = await svc
      .from('tournament_groups').select('id, ronda_libre_id, handicap_comite').eq('id', destinoId).eq('tournament_id', torneo.id).maybeSingle()
    if (error) throw error
    if (!g) return falla('grupo-no-existe')
    const destino = await leerGrupo(svc, g as GrupoDelTorneo)
    const nuevo = {
      id: '', user_id: null, player_name: null, handicap_at_registration: null, status: 'approved', tee_id: null,
      genero: null, category_id: null, profiles: null, categories: null,
    } as unknown as InscritoLeido
    const plan = planDeColocar({
      torneo,
      lectura: { inscrito: nuevo, jugadorRondaId: null, origen: null, destino, golpesEnTarjetaIndividual: false },
      destinoId,
      contexto: null,
      trio: await trioDelDestino(svc, torneo, destinoId, ''),
    })
    if ('motivo' in plan) {
      return { ok: false, motivo: plan.motivo.codigo, mensaje: plan.motivo.mensaje, ofreceRetirar: false }
    }
    // Sin contexto de hándicap (bola compartida) el plan corta después de las reglas: los golpes se miran aquí.
    const compartida = isSharedBallFormat(resolveFormatoJuego(torneo))
    const destinoHoyos = Math.max(0, ...hoyosDelGrupo(destino, compartida))
    if (destinoHoyos > 0 && !confirmado) {
      return { ok: false, motivo: 'requiere-confirmacion', mensaje: MENSAJE_REQUIERE_CONFIRMACION, ofreceRetirar: false, golpes: { inscrito: 0, destino: destinoHoyos } }
    }
    return null
  } catch (err) {
    void captureError(err, { context: 'colocar-inscrito.prechequeo-alta', level: 'error', meta })
    return falla('error')
  }
}
