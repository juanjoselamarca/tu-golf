import { leerEquiposTomados } from '@/lib/ronda/equipos-tomados'
import { esRondaCerrada } from '@/lib/data/ronda-libre-estado'
import type { MotivoParaNavegar } from './navegar-del-motor'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { isTeamFormat } from '@/golf/formats'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { abreComoAnotadorAnterior, anotaLaRonda, esTarjetaDeTorneo, soloLaAnotaSuAnotador } from '@/golf/ronda-libre/permisos'
import {
  entradaAlScorerDeEquipos, equiposDeOtroCelular, equiposPorTerminar, equipoTerminado, unCelularPorEquipo, nombreDelAnotadorDelCelular, NOMBRE_ANOTADOR_GENERICO,
} from '@/golf/ronda-libre/anotador-de-equipo'
import {
  fetchRondaLibreParaScorer,
  cargarHoyosDelScorer,
  resolverHandicapsDelScorer,
  fetchEquiposDelScorer,
  PLAZO_CARGA_SCORER_MS,
  type EquipoDelScorer,
} from '@/lib/data/ronda-libre-scorer'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { limpiarCopiaLocalDeRonda, hayPendientes, type ScorerGrupoSnapshot } from '@/lib/ronda/score-storage'
import type { RondaLibre } from '@/types/ronda'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { leerNombresDePerfilCon } from '@/lib/data/nombres-de-perfil-lectura'
import { conPlazoCancelable, LecturaCanceladaError } from '@/lib/red/con-timeout'
import { clienteConSenal } from '@/lib/red/cliente-con-senal'
import { fetchTorneoDeLaTarjeta, fetchTorneoDeLaTarjetaDelScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { destinoDeLaTarjetaEnLaCopa, rondaCerradaDeLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import { tengoTarjetaPorGuardar } from '@/lib/data/ronda-libre-finalizar'
import { fetchIsRondaManager } from '@/lib/data/ronda-manager'

export type Carga =
  /** `terminados`: ids de los equipos que ya terminaron su tarjeta (salen de la pantalla sin el aviso «Ya no anotas»). */
  | { tipo: 'ok'; ronda: RondaLibre; userId: string; email: string | null; snap: Omit<ScorerGrupoSnapshot, 'v'>; terminados: ReadonlySet<string> }
  | { tipo: 'redirigir'; a: string; reemplazar: boolean; motivo: MotivoParaNavegar }
  | { tipo: 'elegir_equipo'; ronda: RondaLibre; equipos: EquipoDelScorer[] }
  | { tipo: 'sin_conexion'; userId: string | null }
  | { tipo: 'sin_sesion' }
  /** La vuelta se canceló (pantalla desmontada o `codigo` nuevo): lo leído no se aplica. */
  | { tipo: 'cancelada' }

/**
 * Lee del servidor todo lo que el scorer necesita. Nunca lanza: una falla de red,
 * 5xx o timeout vuelve como `sin_conexion` (jamás como "la ronda no existe").
 * Cada lectura espera a lo más `PLAZO_CARGA_SCORER_MS` (la sesión y la ronda traen el suyo): una colgada dejaba el
 * scorer en "Cargando…" para siempre, sin copia local ni reintento (la carga en vuelo bloquea las siguientes).
 * Al vencer, la lectura se CANCELA (`conPlazoCancelable` + `clienteConSenal`: la señal llega al fetch), y `signal` (la
 * de la vuelta) corta todo lo que falte: con la vuelta cancelada devuelve `cancelada` y no toca nada (ni la copia
 * local de una ronda "borrada").
 */
export async function cargarDelServidor(codigo: string, signal: AbortSignal): Promise<Carga> {
  // Nacida cancelada: ni siquiera se espera la sesión (hasta 8 s).
  if (signal.aborted) return { tipo: 'cancelada' }
  const supabase = createClient()
  /** Un paso de la lectura: su plazo propio, cancelable, con el cliente que lleva la señal al fetch. */
  const paso = <T,>(leer: (cliente: typeof supabase) => PromiseLike<T>) =>
    conPlazoCancelable(s => leer(clienteConSenal(supabase, s)), PLAZO_CARGA_SCORER_MS, { signal })
  const sesion = await sesionDelScorer(supabase)
  if (signal.aborted) return { tipo: 'cancelada' }
  if (sesion.estado === 'sin_sesion') return { tipo: 'sin_sesion' }
  if (sesion.estado === 'sin_conexion') return { tipo: 'sin_conexion', userId: null }
  const userId = sesion.userId

  // Con sesión ya confirmada: puede pedir `reglas_juego` (el orden del juego de una Timba; anon no la lee).
  const carga = await fetchRondaLibreParaScorer(supabase, codigo, { conReglasDelJuego: true, signal })
  if (signal.aborted) return { tipo: 'cancelada' }
  // Ronda borrada (PGRST116, confirmado por el servidor): su copia local ya no tiene dónde subirse.
  if (carga.estado === 'no_existe') { limpiarCopiaLocalDeRonda(codigo); return { tipo: 'redirigir', a: '/dashboard', reemplazar: false, motivo: 'borrada' } }
  if (carga.estado === 'sin_conexion') return { tipo: 'sin_conexion', userId }
  let r = carga.ronda

  // Team formats MUST use score-grupo (individual scoring doesn't support them).
  // Non-team rounds require admin_mode + matching admin user (`anotaLaRonda`, la misma regla que usa /score).
  // Timba libre y Skins: quien no anota va a la ronda en vivo (el individual nunca se usa en esos juegos).
  // Tarjeta de torneo que este teléfono anotaba y pasó a otro: entra igual, para entregar lo pendiente y ver a quién
  // pasó (`TarjetaEnOtroTelefono`); no anota nada nuevo (`useAnotadorVigente`).
  const anotadorAnterior = abreComoAnotadorAnterior(r, userId, hayPendientes(codigo))
  if (!isTeamFormat(r.formato_juego) && !anotaLaRonda(r, userId) && !anotadorAnterior) {
    const a = esJuegoConPlata(r.formato_juego) ? `/ronda-libre/${codigo}` : `/ronda-libre/${codigo}/score`
    return { tipo: 'redirigir', a, reemplazar: true, motivo: 'redirigir' }
  }
  // Demo rondas son spectator-only (misma regla que /score); finalizada → vista de resultados, o el match en la copa si
  // la tarjeta es de una (LB-I). Sin poder leer el torneo, la ronda: nunca una pantalla en blanco.
  if (r.es_demo || esRondaCerrada(r.estado)) {
    const torneo = r.es_demo ? null : await paso(c => fetchTorneoDeLaTarjeta(c, r.id)).catch(() => null)
    // A la copa solo si quien abre no tiene su tarjeta fuera del historial: la ronda terminada es donde la guarda.
    const tarjetaPorGuardar = !!destinoDeLaTarjetaEnLaCopa(torneo)
      && await paso(c => tengoTarjetaPorGuardar(c, r, userId)).catch(() => true)
    if (signal.aborted) return { tipo: 'cancelada' }
    return { tipo: 'redirigir', a: rondaCerradaDeLaTarjeta(codigo, torneo, { tarjetaPorGuardar }), reemplazar: true, motivo: 'ronda_cerrada' }
  }

  try {
    // scramble/foursome usan equipo.scores (compartido); best_ball lee la
    // membresía (jugadorIds) y agrupa los scores INDIVIDUALES por equipo.
    const equipos = await paso(c => fetchEquiposDelScorer(c, r))
    // Formatos por equipo: quién entra lo decide `entradaAlScorerDeEquipos` (un celular por equipo: elegir equipo;
    // un celular: solo quien puede anotar la ronda; el resto, a la ronda en vivo).
    if (isTeamFormat(r.formato_juego)) {
      let entrada = entradaAlScorerDeEquipos(r, equipos, userId, leerEquiposTomados(codigo))
      // A tournament admin with 'play.run' manages the card like its creator (`is_ronda_manager`). Only asked when it
      // changes the outcome, so players and the creator never pay the extra round trip.
      if (entrada === 'en_vivo' && !anotadorAnterior && esTarjetaDeTorneo(r) && !soloLaAnotaSuAnotador(r)
        && await paso(c => fetchIsRondaManager(c, r.id))) {
        r = { ...r, manager_user_ids: [userId] }
        entrada = entradaAlScorerDeEquipos(r, equipos, userId, leerEquiposTomados(codigo))
      }
      if (entrada === 'en_vivo' && !anotadorAnterior) return { tipo: 'redirigir', a: `/ronda-libre/${codigo}`, reemplazar: true, motivo: 'redirigir' }
      if (entrada === 'elegir_equipo') return { tipo: 'elegir_equipo', ronda: r, equipos }
    }
    // Identidad del anotador (`nombreDelAnotadorDelCelular`): nunca el correo. Su perfil se lee solo si la ronda no
    // trae su nombre, EN PARALELO con hoyos y hándicaps (no suma un plazo más con señal lenta); una falla de esa
    // lectura no frena el scorer (queda el genérico) y su cancelación la recoge el `signal.aborted` de abajo.
    const delCelular = { jugadores: r.ronda_libre_jugadores, equipos, userId, email: sesion.email }
    const nombreSinPerfil = nombreDelAnotadorDelCelular(delCelular)
    const nombreDePerfilP: Promise<string | null> = nombreSinPerfil === NOMBRE_ANOTADOR_GENERICO
      ? paso(c => leerNombresDePerfilCon(c, [userId])).then(m => m.get(userId) ?? null, () => null)
      : Promise.resolve(null)
    // El torneo de la tarjeta (LB-16: sin valor por defecto) viaja en la MISMA carga y en la copia local: «no pude
    // preguntar» nunca se lee como «ronda libre» (vuelta 2 Fable). Si falla, falla la carga y se reintenta con ella. Lo
    // mismo con el cruce de la llave (Fable v1 P1-1), con su propio plazo (`paso` envuelve cada lectura, P2-3).
    const torneoP = fetchTorneoDeLaTarjetaDelScorer(supabase, r.id, paso)
    torneoP.catch(() => {})
    const hoyos = await paso(c => cargarHoyosDelScorer(c, r))
    // El scorer de grupo exige sesión (arriba): `profiles` es legible.
    const { hcpMap, displayMap, sinIndice } = await paso(c => resolverHandicapsDelScorer(c, r, hoyos.finalParTotal, leerIndicesDelCliente(c)))
    if (signal.aborted) return { tipo: 'cancelada' }
    // UN solo filtro: este celular carga solo los equipos que anota. Todo lo que manda golpes (par al pasar de hoyo,
    // completar al finalizar, pendientes, hoyo inicial, copia local) parte de esta lista: nunca toca un equipo de
    // otro celular. En una ronda de un celular son todos.
    // Un celular por equipo: los sin reclamar que el creador tomó a mano en este teléfono («Anotarlo yo»), y nunca uno
    // ya terminado (`equiposPorTerminar`: el servidor no acepta sus golpes; se corrige reabriéndolo).
    const tomados = leerEquiposTomados(codigo)
    const teamEquipos = equiposPorTerminar(r, equipos, userId, tomados)
    const nombreDePerfil = await nombreDePerfilP
    const torneo = await torneoP
    if (signal.aborted) return { tipo: 'cancelada' }
    const anotadorNombre = nombreSinPerfil === NOMBRE_ANOTADOR_GENERICO
      ? nombreDelAnotadorDelCelular({ ...delCelular, nombreDePerfil })
      : nombreSinPerfil
    return {
      tipo: 'ok', ronda: r, userId, email: sesion.email,
      terminados: new Set(equipos.filter(equipoTerminado).map(e => e.id)),
      snap: {
        at: Date.now(), authUserId: userId, anotadorNombre, ronda: r,
        parMap: hoyos.parMap, holeDataMap: hoyos.holeDataMap,
        playerHcp: hcpMap, playerDisplayHcp: displayMap, sinIndice: [...sinIndice], teamEquipos,
        equiposDeOtroCelular: equiposDeOtroCelular(r, equipos, userId, tomados),
        unCelularPorEquipo: unCelularPorEquipo(r, equipos),
        torneo,
      },
    }
  } catch (err) {
    // Cancelarla no es una falla: no se reporta ni se aplica.
    if (err instanceof LecturaCanceladaError || signal.aborted) return { tipo: 'cancelada' }
    captureError(err instanceof Error ? err : new Error(String(err)), { context: 'score_grupo_load', level: 'warning' })
    return { tipo: 'sin_conexion', userId }
  }
}
