import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { hoyEnChile } from '@/lib/fecha-chile'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import {
  addPlayersToGroups, assignPlayerToGroup, createGroups, deleteGroup, escribirHorasDeSalida, listGroups, reemplazarJugadoresEnGrupos,
  setGroupsAnotador, teeTimeDesdeHoraLocal, diaDeLasSalidas, quedaronHorasAMedias, ErrorAlEscribirHoras,
} from '@/lib/data/tournaments/groups'
import { ladoDeLaCategoria, type LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { listInscritosDelPanel } from '@/lib/data/tournaments/players'
import { cuentasDeLosAprobados } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { nombreDeLaPareja } from '@/lib/ronda/nombres-de-la-pareja'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { horaDeInicio, horaDelGrupoNuevo, horasDeSalida, horasParaLosSinHora, mismaSalida, ordenDelSiguienteGrupo } from '@/golf/torneo/salidas'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { anotadoresPorSalida, huellaDeLaPropuesta, planDeMatches } from '@/golf/torneo/armado-de-matches'
import { entradaDelCruce, horaVisibleDelGrupo, propuestaDelCruce } from './entradaDelCruce'
import { grupoDelPanel } from './useGroups'
import { planDelCambio } from './cambioDeJugadores'
import { planDeGrupos, type OrdenDelArmado } from './armadoDeGrupos'
import { avisoDelHcpDelTrio, cambioQuienIntegraElEquipo, fallaEnElGrupo, sumarTerceroAPareja, trioConAsignacionOficial } from './terceroEnLaPareja'
import { huellaDeLosEquipos, propuestaDeEquipos, type EleccionDelTrio, type PropuestaDeEquipos } from './propuestaDeEquipos'
import { textoDeLosEquiposArmados } from './equiposPropuestos'
import { esParejaCompleta, hayOtroTrio, parejaParaElTrio, puedeRecibirAlTercero } from '@/golf/torneo/trio-de-parejas'
import { tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { resolveFormatoJuego } from '@/golf/formats'
import type { Player, Tournament, TournamentGroup } from '../types'

/** Lo que creó un «Armar grupos», para deshacerlo entero. */
export interface ArmadoHecho {
  grupos: number
  jugadores: number
  /** Los que quedaron sin equipo por no alcanzar a completar uno. */
  fuera: number
  creados: string[]
  /** Quién entró a qué grupo: deshacer solo toca lo que sigue como quedó. */
  asignados: Array<{ grupo: string; jugador: string }>
  /** Quedaron armados, pero falló poner alguna hora o quién anota: la pantalla no puede decir «con hora de salida». */
  incompleto: boolean
}

type Lados = Record<LadoDeCopa, LadoDeLaCopa> | null

interface Args {
  tournament: Pick<Tournament, 'id' | 'date_start' | 'organizer_id' | 'hcp_calc_mode' | 'team_config' | 'format' | 'formato_juego'>
  players: Player[]
  /** Copa por equipos (Ryder): sus dos lados. null = no es copa. */
  lados: Lados
  /** Los valores del recuadro de horarios. */
  horario: { inicio: string; intervalo: number; porSalida: number }
  /** Con los grupos fijos (torneo iniciado) no se arma nada. */
  gruposFijos: boolean
  fetchGroups: () => Promise<void>
  /** Relee los inscritos del panel: «Usar estos equipos» encontró la lista cambiada en la base (otro teléfono). */
  fetchPlayers?: () => Promise<void>
  /** Se borró el HCP de pareja de algún grupo: quien lo muestra lo relee (`useHandicapDeParejas.releer`). */
  onHandicapBorrado?: () => void
}

/**
 * El número que ordena el cruce: el de la inscripción (en WHS, su índice; si no, su HCP) y, solo en WHS, el índice del
 * perfil si no se inscribió con uno (en otro modo serían escalas distintas).
 */
export const indiceParaElCruce = (p: Player, hcpCalcMode?: string | null): number | null =>
  datoDeHandicapDelInscrito(p, hcpCalcMode)

/** Lo que se muestra junto al nombre al armar parejas, con su rótulo real: «Índice 12,3» en WHS, «HCP 14» si no. */
export function etiquetaDelHandicap(p: Player, hcpCalcMode: string | null | undefined): string {
  const pres = presentacionHandicapInscrito(hcpCalcMode)
  const v = indiceParaElCruce(p, hcpCalcMode)
  return v != null ? `${pres.rotulo} ${pres.formatear(v)}` : `Sin ${pres.enFrase}`
}

/** Los libres para armar parejas tocando de a dos: nombre y su número con rótulo (`etiquetaDelHandicap`), por nombre. */
export function inscritosSinPareja(libres: readonly Player[], hcpCalcMode: string | null | undefined): Array<{ id: string; nombre: string; etiqueta: string }> {
  return libres
    .map((p) => ({ id: p.id, nombre: nombreDelInscrito(p), etiqueta: etiquetaDelHandicap(p, hcpCalcMode) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

/**
 * Los atajos del paso Grupos: «Armar matches» de la copa, armar una pareja tocando de a dos, poner horas y un
 * anotador por salida, e intercambiar dos jugadores. Cada escritura relee los grupos antes (planifica sobre lo que hay
 * en la base) y después (la pantalla muestra lo que quedó, aunque se corte a medio camino).
 */
export function useArmadoRapido({ tournament, players, lados, horario, gruposFijos, fetchGroups, fetchPlayers, onHandicapBorrado }: Args) {
  const { showError, showWarning, showSuccess } = useToast()
  const [ocupado, setOcupado] = useState<null | 'armar' | 'pareja' | 'salidas' | 'cambio'>(null)
  const supabase = () => createClient()
  const aprobado = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  const porId = new Map(players.map((p) => [p.id, p]))
  const leer = async (): Promise<TournamentGroup[]> => (await listGroups(supabase(), tournament.id)).map((g) => grupoDelPanel(g, players))
  const ladoDe = (id: string) => ladoDeLaCategoria(porId.get(id)?.category_id, lados)
  const horaVisible = horaVisibleDelGrupo

  /** Horas con el recuadro (todas, en orden) y un anotador por salida. Devuelve las salidas que quedan sin anotador. */
  const ponerHorasYAnotadores = async (soloSalidasCon?: readonly string[]): Promise<string[][]> => {
    let grupos = await leer()
    if (!soloSalidasCon) {
      const horas = horasDeSalida(grupos.length, horario.inicio, horario.intervalo, horario.porSalida)
      await escribirHorasDeSalida(supabase(), grupos.map((g) => g.id), tournament.date_start || hoyEnChile(), horas)
      grupos = await leer()
    }
    const salidas = anotadoresPorSalida(
      grupos.map((g) => ({
        id: g.id, nombre: g.name, tee_time: g.tee_time, anotadorUserId: g.anotador_user_id ?? null,
        jugadores: g.players.filter((gp) => aprobado.has(gp.player_id)).map((gp) => ({ lado: ladoDe(gp.player_id), userId: porId.get(gp.player_id)?.user_id ?? null })),
      })),
      tournament.organizer_id,
      cuentasDeLosAprobados(players),
    )
    const sinAnotador: string[][] = []
    for (const s of salidas) {
      if (soloSalidasCon && !s.grupos.some((id) => soloSalidasCon.includes(id))) continue
      if (s.yaTiene) continue
      if (!s.userId) {
        // Nadie de la salida tiene cuenta: no queda un anotador que ya no sale con ella (el inicio lo frenaría).
        if (grupos.some((g) => s.grupos.includes(g.id) && g.anotador_user_id)) await setGroupsAnotador(supabase(), s.grupos, null)
        sinAnotador.push(s.nombres)
        continue
      }
      await setGroupsAnotador(supabase(), s.grupos, s.userId)
    }
    return sinAnotador
  }

  const avisarSinAnotador = (sin: string[][]) => {
    if (sin.length === 0) return
    showWarning('Falta quién anota', `Nadie tiene cuenta en ${sin.map((n) => unirNombres(n)).join(', ')}. Elige quién anota (puedes ser tú).`)
  }

  /**
   * Solo los grupos sin hora reciben una, después de la última salida: los que ya tenían la conservan (llegan dos tarde
   * y se arma de nuevo: nadie más cambia de salida). Rehacer todas las horas es «Poner horarios» / «Generar horarios».
   */
  const ponerHoraALosQueNoTienen = async () => {
    const ahora = await leer()
    const nuevas = horasParaLosSinHora(
      ahora.map((g) => (g.tee_time ? horaVisible(g.tee_time) : null)), horario.inicio, horario.intervalo, horario.porSalida)
    const conHoraNueva = ahora.flatMap((g, i) => (nuevas[i] ? [{ id: g.id, hora: nuevas[i] as string }] : []))
    // Cada hora en el día de la salida que ya sale a esa hora (`diaDeLasSalidas`): con otro día serían otra salida.
    const dias = conHoraNueva.map((g) => diaDeLasSalidas(ahora, tournament.date_start, g.id, g.hora))
    await escribirHorasDeSalida(supabase(), conHoraNueva.map((g) => g.id), dias, conHoraNueva.map((g) => g.hora))
  }

  /**
   * Copa: cruza a los libres por índice, llena matches vacíos o crea los que falten, pone horas y anotadores. true =
   * los matches quedaron armados (aunque falte un rival o un anotador, que se avisan); false = no se armó nada.
   * `huellaVista` (pantalla 7, `huellaDeLaPropuesta`): lo que el comité vio. Si la lista recién leída propone otra cosa
   * (otro teléfono armó o movió algo), no escribe nada: avisa y la vista se refresca con lo nuevo.
   */
  const armarMatches = async (huellaVista?: string): Promise<boolean> => {
    if (gruposFijos || ocupado || !lados) return false
    setOcupado('armar')
    let armados = false
    try {
      const grupos = await leer()
      if (huellaVista != null && huellaDeLaPropuesta(propuestaDelCruce(players, grupos, ladoDe, tournament, horario)) !== huellaVista) {
        showWarning('La lista cambió', 'Revísala antes de usar los matches.')
        return false
      }
      const { libres, existentes } = entradaDelCruce(players, grupos, ladoDe, tournament.hcp_calc_mode)
      const plan = planDeMatches(libres, existentes)
      if (plan.matches.length === 0) { showWarning('Nada que armar', 'Todos los inscritos con equipo ya tienen match.'); return false }
      const nuevos = plan.matches.filter((m) => m.destino.tipo === 'nuevo')
      const ids = await createGroups(supabase(), nuevos.map((m) => ({
        tournamentId: tournament.id, name: m.nombre, teeTime: null, sortOrder: m.destino.tipo === 'nuevo' ? m.destino.orden : 0,
      })))
      const idDe = new Map(nuevos.map((m, i) => [m, ids[i]]))
      try {
        await addPlayersToGroups(supabase(), plan.matches.flatMap((m) =>
          m.agregar.map((playerId) => ({ groupId: m.destino.tipo === 'existente' ? m.destino.id : (idDe.get(m) as string), playerId }))))
      } catch (e) {
        // Los jugadores no entraron (una sola escritura): los matches recién creados quedarían vacíos; se borran.
        for (const id of ids) await deleteGroup(supabase(), id).catch(() => {})
        throw e
      }
      armados = true
      const tocados = [...plan.matches.filter((m) => m.destino.tipo === 'existente').map((m) => (m.destino as { id: string }).id), ...ids]
      await ponerHoraALosQueNoTienen()
      const sinAnotador = await ponerHorasYAnotadores(tocados)
      showSuccess('Matches armados', `${plan.matches.length} ${plan.matches.length === 1 ? 'match' : 'matches'} con su hora de salida.`)
      if (plan.sinRival.length > 0) {
        showWarning('Falta un rival', `${plan.sinRival.map((s) => `${s.nombre} (${s.match})`).join(', ')}: su equipo tiene más jugadores. Inscribe al rival o cámbialo de match.`)
      }
      avisarSinAnotador(sinAnotador)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.armar-matches', meta: { tournamentId: tournament.id } })
      // Las horas se escriben después de crear los matches: si se cortó ahí, los matches ya existen (reintentar «Armar»
      // diría «Nada que armar»). Lo que falta es la hora, y la pone «Poner horarios y anotadores».
      if (e instanceof ErrorAlEscribirHoras) showError('Matches armados sin hora', 'Toca «Poner horarios y anotadores».')
      else showError('No se armaron los matches', 'Revisa tu conexión y reintenta. La lista muestra lo que quedó guardado.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
    return armados
  }

  /**
   * Individual y equipos: arma de una vez a todos los que no tienen grupo (`planDeGrupos`), con sus horas. Los equipos
   * quedan además con un anotador por salida; en individual cada grupo elige el suyo en su tarjeta. null = no se armó.
   * `propuesta` (pantalla 12, «Usar estos equipos»): lo que el comité vio (`huellaDeLosEquipos`) y qué eligió para el que
   * quedó sin pareja. Se recalcula con la lista recién leída (`propuestaDeEquipos`, la misma cuenta de la pantalla) y
   * se escribe ese plan, con el trío si lo eligió; si no calza (otro teléfono armó o movió algo), no escribe nada.
   */
  const armarGrupos = async (
    { tamano, orden, unidad, equipos, propuesta }: {
      tamano: number; orden: OrdenDelArmado; unidad: { uno: string; varios: string }; equipos: boolean
      propuesta?: { huella: string; eleccion: EleccionDelTrio }
    },
  ): Promise<ArmadoHecho | null> => {
    if (gruposFijos || ocupado) return null
    setOcupado('armar')
    try {
      const grupos = await leer()
      const enGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
      const libres = players.filter((p) => aprobado.has(p.id) && !enGrupo.has(p.id))
        .map((p) => ({ id: p.id, nombre: nombreDelInscrito(p), indice: indiceParaElCruce(p, tournament.hcp_calc_mode) }))
      let trio: { id: string | null; nombre: string } | null = null
      let vista: PropuestaDeEquipos | null = null
      let plan
      if (propuesta) {
        // Los inscritos también se releen: uno pudo retirarse (o sumarse) en otro teléfono y la lista del panel no lo
        // sabe todavía. Lo que se escribe sale de la base, no de la memoria.
        const inscritos = await listInscritosDelPanel<Player>(supabase(), tournament.id)
        vista = propuestaDeEquipos(inscritos, grupos, tournament, { tamano, unidad: unidad.uno, horario, eleccion: propuesta.eleccion })
        if (vista.faltaElegir || huellaDeLosEquipos(vista) !== propuesta.huella) {
          showWarning('La lista cambió', 'Revísala antes de usar los equipos.')
          void fetchPlayers?.()
          return null
        }
        plan = { grupos: vista.plan, fuera: vista.sinEquipo.map((j) => j.id) }
        const delTrio = vista.equipos.find((e) => e.trio)
        trio = delTrio ? { id: grupos.some((g) => g.id === delTrio.id) ? delTrio.id : null, nombre: delTrio.nombre } : null
      } else {
        plan = planDeGrupos(libres, grupos.map((g) => ({ id: g.id, nombre: g.name, orden: g.sort_order, jugadores: g.players.length })), { tamano, orden, unidad: unidad.uno, equipos })
      }
      if (plan.grupos.length === 0) { showWarning('Nada que armar', `Faltan jugadores para completar ${equipos && tamano === 2 ? 'una pareja' : `un ${unidad.uno}`}.`); return null }
      const nuevos = plan.grupos.filter((g) => g.id == null)
      // Los nuevos nacen con su hora, en la misma escritura: con 100 jugadores son 25 grupos y una escritura por hora
      // tardaría más que armarlos. Los que ya existían sin hora entran al mismo reparto: el Grupo 1 sale antes que el 6.
      const enOrden = [
        ...grupos.map((g) => ({ id: g.id as string | null, orden: g.sort_order, hora: g.tee_time ? horaVisible(g.tee_time) : null })),
        ...nuevos.map((g) => ({ id: null, orden: g.orden, hora: null })),
      ].sort((a, b) => a.orden - b.orden)
      const repartidas = horasParaLosSinHora(enOrden.map((g) => g.hora), horario.inicio, horario.intervalo, horario.porSalida)
      const horas = enOrden.flatMap((g, i) => (g.id == null ? [repartidas[i] as string] : []))
      const sinHora = enOrden.flatMap((g, i) => (g.id != null && repartidas[i] ? [{ id: g.id, hora: repartidas[i] as string }] : []))
      const ids = await createGroups(supabase(), nuevos.map((g, n) => ({
        tournamentId: tournament.id, name: g.nombre, sortOrder: g.orden,
        teeTime: teeTimeDesdeHoraLocal(diaDeLasSalidas(grupos, tournament.date_start, undefined, horas[n]), horas[n]),
      })))
      const idDe = new Map(nuevos.map((g, n) => [g, ids[n]]))
      const destinos = plan.grupos.map((g) => g.id ?? (idDe.get(g) as string))
      const asignados = plan.grupos.flatMap((g, n) => g.agregar.map((jugador) => ({ grupo: destinos[n], jugador })))
      try {
        await addPlayersToGroups(supabase(), asignados.map((a) => ({ groupId: a.grupo, playerId: a.jugador })))
      } catch (e) {
        // Una sola escritura: nadie entró. Los grupos recién creados quedarían vacíos.
        for (const id of ids) await deleteGroup(supabase(), id).catch(() => {})
        throw e
      }
      // Cambió quién integra los grupos que ya existían (un grupo vacío reutilizado, una pareja que recibe al tercero):
      // el HCP que el comité les fijó ya no vale (`cambioQuienIntegraElEquipo`, la regla de todo movimiento). Va apenas
      // entran los jugadores, antes de horas y anotadores: si eso falla, el HCP viejo no puede quedar puesto.
      const limpieza = await cambioQuienIntegraElEquipo({
        supabase: supabase(), grupos, tocados: plan.grupos.map((g) => g.id), avisos: { showWarning, showError },
        tournamentId: tournament.id, onHandicapBorrado, excepto: trio?.id ?? undefined,
      })
      let incompleto = false
      // Desde acá los grupos YA están armados: si falla lo que sigue se avisa qué falta, y se puede deshacer igual.
      try {
        if (sinHora.length > 0) {
          await escribirHorasDeSalida(supabase(), sinHora.map((g) => g.id),
            sinHora.map((g) => diaDeLasSalidas(grupos, tournament.date_start, g.id, g.hora)), sinHora.map((g) => g.hora))
        }
        if (equipos) avisarSinAnotador(await ponerHorasYAnotadores(destinos))
      } catch (e) {
        incompleto = true
        captureError(e, { context: 'organizador.jugadores.armar-grupos.salidas', meta: { tournamentId: tournament.id } })
      }
      const hecho = { grupos: plan.grupos.length, jugadores: asignados.length, fuera: plan.fuera.length, creados: ids, asignados, incompleto }
      // Desde la pantalla «Equipos» no hay frase debajo del botón (la de «Armar parejas»): lo hecho se dice en un aviso,
      // con las palabras de la pantalla (`textoDeLosEquiposArmados`, la misma fuente que su nota).
      if (vista) {
        const texto = textoDeLosEquiposArmados(vista, unidad, incompleto)
        if (incompleto) showWarning(`${unidad.varios[0].toUpperCase()}${unidad.varios.slice(1)} sin salida completa`, texto)
        else showSuccess('Equipos armados', texto)
      }
      // El trío con un % personalizado de parejas no tiene con qué jugar hasta que se fije su HCP a mano (trio-de-parejas.ts).
      // Si quedó puesto el HCP viejo del trío (falló su borrado), el error ya pidió corregirlo a mano: un aviso del trío lo
      // contradiría (igual que `sumarTerceroAPareja`). Si falló el de otro grupo, el del trío sí va.
      const aviso = trio && !fallaEnElGrupo(limpieza, trio.id)
        ? avisoDelHcpDelTrio(trio.nombre, trioConAsignacionOficial(tournament.team_config), trio.id != null && limpieza.borrados.includes(trio.id))
        : null
      if (aviso) showWarning(aviso.titulo, aviso.detalle)
      return hecho
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.armar-grupos', meta: { tournamentId: tournament.id } })
      showError(`No se armaron ${unidad.uno === 'pareja' ? 'las' : 'los'} ${unidad.varios}`, 'Revisa tu conexión y reintenta. La lista muestra lo que quedó guardado.')
      return null
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
  }

  /**
   * Deshace un «Armar grupos»: borra lo que creó y saca a los que sumó a un grupo que ya existía (ese grupo conserva la
   * hora que recibió). Relee antes: si otro organizador metió a alguien en un grupo creado, borrarlo lo dejaría sin
   * grupo sin que nadie lo note; ahí no se toca nada. false = se puede reintentar.
   * Solo lo ofrece «Armar parejas/grupos» (ArmarGrupos); la pantalla «Equipos» no tiene deshacer. Ahí el armado solo
   * borra el HCP del comité de un grupo vacío reutilizado (sin equipo al que pertenecía), y deshacer no lo restaura.
   */
  const deshacerArmado = async (hecho: ArmadoHecho): Promise<boolean> => {
    if (gruposFijos || ocupado) return false
    setOcupado('armar')
    try {
      const creados = new Set(hecho.creados)
      const puestos = new Set(hecho.asignados.map((a) => `${a.grupo}:${a.jugador}`))
      const ahora = await leer()
      if (ahora.some((g) => creados.has(g.id) && g.players.some((gp) => !puestos.has(`${g.id}:${gp.player_id}`)))) {
        showWarning('Los grupos cambiaron', 'Alguien los editó después de armarlos. Ajústalos en la pestaña Grupos.')
        return true
      }
      for (const g of ahora) if (creados.has(g.id)) await deleteGroup(supabase(), g.id)
      for (const g of ahora) {
        if (creados.has(g.id)) continue
        for (const gp of g.players) if (puestos.has(`${g.id}:${gp.player_id}`)) await assignPlayerToGroup(supabase(), gp.player_id, null)
      }
      return true
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.deshacer-grupos', meta: { tournamentId: tournament.id } })
      showError('No se deshizo completo', 'Revisa tu conexión y toca «Deshacer» de nuevo.')
      return false
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
  }

  /** Parejas: crea la pareja con los dos tocados, con nombre por apellidos. */
  const armarPareja = async (a: string, b: string): Promise<boolean> => {
    if (gruposFijos || ocupado) return false
    setOcupado('pareja')
    let ok = false
    try {
      const grupos = await leer()
      if (grupos.some((g) => g.players.some((gp) => gp.player_id === a || gp.player_id === b))) {
        showWarning('Ya tiene pareja', 'Uno de los dos ya está en una pareja. Actualizamos la lista.')
        return false
      }
      const nombre = nombreDeLaPareja([nombreDelInscrito(porId.get(a)), nombreDelInscrito(porId.get(b))], grupos.map((g) => g.name))
      // Sale con la última pareja si cabe (`horaDelGrupoNuevo`): sin hora no sería de ninguna salida y su anotador no
      // podría anotar a la otra pareja de su salida (inbox Juanjo 09-dic, mismo caso que el match a mano).
      const hora = horaDelGrupoNuevo(grupos.map((g) => (g.tee_time ? horaVisible(g.tee_time) : null)), horario.inicio, horario.intervalo, horario.porSalida)
      const teeTime = teeTimeDesdeHoraLocal(diaDeLasSalidas(grupos, tournament.date_start, undefined, hora), hora)
      const [id] = await createGroups(supabase(), [{ tournamentId: tournament.id, name: nombre, teeTime, sortOrder: ordenDelSiguienteGrupo(grupos.map((g) => g.sort_order)) }])
      try {
        await addPlayersToGroups(supabase(), [{ groupId: id, playerId: a }, { groupId: id, playerId: b }])
      } catch (e) {
        await deleteGroup(supabase(), id).catch(() => {})
        throw e
      }
      ok = true
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.armar-pareja', meta: { tournamentId: tournament.id } })
      showError('No se armó la pareja', 'Revisa tu conexión y reintenta.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
    return ok
  }

  /**
   * Scramble de parejas con un número impar de inscritos: suma al que quedó sin pareja a la pareja de números más altos
   * (`parejaParaElTrio`) y juegan de a 3 (trio-de-parejas.ts). Devuelve el nombre del equipo, o null si no se sumó.
   * Revalida los grupos recién leídos (`puedeRecibirAlTercero`): otro teléfono pudo armar otro trío o poner al jugador.
   * La paridad sale de los inscritos de la pantalla: un inscrito nuevo en otro teléfono no se ve acá hasta releer; si
   * deja un número par con un trío, sobra uno y `motivoTamanoDeEquipo` no deja iniciar (la red de seguridad).
   * El HCP del equipo lo resuelve `sumarTerceroAPareja` (el mismo camino que el selector de grupo).
   */
  const sumarAlTrio = async (jugador: string): Promise<string | null> => {
    if (gruposFijos || ocupado) return null
    setOcupado('pareja')
    let equipo: string | null = null
    try {
      const grupos = await leer()
      if (grupos.some((g) => g.players.some((gp) => gp.player_id === jugador))) {
        showWarning('Ya tiene equipo', 'Alguien ya lo puso en un equipo. Actualizamos la lista.')
        return null
      }
      const deLaPareja = (g: TournamentGroup) => g.players.filter((gp) => aprobado.has(gp.player_id))
      const tamano = tamanoDeEquipoConfigurado(tournament.team_config)
      const otroTrio = hayOtroTrio(grupos.map((g) => deLaPareja(g).length))
      if (!puedeRecibirAlTercero(resolveFormatoJuego(tournament), tamano, { aprobados: aprobado.size, hayOtroTrio: otroTrio })) {
        showWarning('Ya no hace falta', otroTrio ? 'Ya hay un equipo de 3. Actualizamos la lista.' : 'Los inscritos ya forman parejas. Actualizamos la lista.')
        return null
      }
      const parejas = grupos.filter((g) => esParejaCompleta(g.players.length, deLaPareja(g).length))
      const id = parejaParaElTrio(parejas.map((g) => ({
        id: g.id,
        orden: g.sort_order ?? 0,
        indices: deLaPareja(g).map((gp) => { const p = porId.get(gp.player_id); return p ? indiceParaElCruce(p, tournament.hcp_calc_mode) : null }),
      })))
      const destino = grupos.find((g) => g.id === id)
      if (!destino) {
        showWarning('No hay pareja completa', 'Arma las parejas primero y vuelve a intentarlo.')
        return null
      }
      await sumarTerceroAPareja({
        supabase: supabase(), playerId: jugador, grupo: destino,
        conOficial: trioConAsignacionOficial(tournament.team_config),
        avisos: { showWarning, showError }, tournamentId: tournament.id, onHandicapBorrado,
      })
      equipo = destino.name
      showSuccess('Equipo de 3', `${nombreDelInscrito(porId.get(jugador))} quedó en ${destino.name}.`)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.sumar-al-trio', meta: { tournamentId: tournament.id } })
      showError('No se sumó al equipo', 'Revisa tu conexión y reintenta.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
    return equipo
  }

  /** El atajo explícito: horas con el recuadro y un anotador por salida (los que ya tienen uno válido se respetan). */
  const completarSalidas = async () => {
    if (gruposFijos || ocupado) return
    setOcupado('salidas')
    try {
      const sin = await ponerHorasYAnotadores()
      showSuccess('Salidas listas', `Horarios desde las ${horaDeInicio(horario.inicio)} y un anotador por salida.`)
      avisarSinAnotador(sin)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.completar-salidas', meta: { tournamentId: tournament.id } })
      if (quedaronHorasAMedias(e)) showError('Quedaron horarios a medias', 'Vuelve a generarlos.')
      else showError('No se completaron las salidas', 'Revisa tu conexión y reintenta. La lista muestra lo que quedó guardado.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
  }

  /**
   * Intercambia a `a` con `b` (que la hoja mostró en `bGrupoId`, o sin grupo). Una sola escritura: queda entero o no
   * queda. Si el anotador de una salida tocada era uno de los dos y ya no sale con ella, se pone otro de la salida.
   */
  const cambiar = async (a: string, b: string, bGrupoId: string | null): Promise<boolean> => {
    if (gruposFijos || ocupado) return false
    setOcupado('cambio')
    // Dónde va: cada falla dice lo que quedó guardado. El cambio y el borrado del HCP son tablas distintas (no hay una
    // sola escritura sin RPC): primero el cambio, después el HCP, después el anotador.
    let etapa: 'cambio' | 'hcp' | 'anotador' = 'cambio' // la etapa `hcp` maneja su propia falla (no corta el anotador)
    let ok = false
    try {
      const leidos = await leer()
      const plan = planDelCambio(leidos, a, b, bGrupoId)
      if (!plan.ok) {
        showWarning('La lista cambió', 'Alguien movió a estos jugadores. Revisa y vuelve a intentarlo.')
        return false
      }
      await reemplazarJugadoresEnGrupos(supabase(), plan.filas)
      ok = true
      // Cambió quién integra cada equipo tocado: el HCP que fijó el comité era de los de antes (la regla única de
      // `cambioQuienIntegraElEquipo`; su falla la avisa ella y no corta el anotador: la salida igual necesita quién anote).
      etapa = 'hcp'
      await cambioQuienIntegraElEquipo({
        supabase: supabase(), grupos: leidos, tocados: plan.grupos,
        avisos: { showWarning, showError }, tournamentId: tournament.id, onHandicapBorrado,
      })
      // Solo las salidas que ya tenían anotador: si el comité eligió «sin anotador», no se le pone uno.
      etapa = 'anotador'
      const antes = await leer()
      const tocadas = antes.filter((g) => plan.grupos.includes(g.id) || antes.some((o) => plan.grupos.includes(o.id) && mismaSalida(o.tee_time, g.tee_time)))
      if (tocadas.some((g) => g.anotador_user_id)) avisarSinAnotador(await ponerHorasYAnotadores(plan.grupos))
      showSuccess('Cambio hecho', `${nombreDelInscrito(porId.get(a))} y ${nombreDelInscrito(porId.get(b))} quedaron intercambiados.`)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.cambiar-jugadores', meta: { tournamentId: tournament.id, a, b, bGrupoId, etapa } })
      if (etapa === 'cambio') showError('No se hizo el cambio', 'Nadie se movió. Revisa tu conexión y reintenta.')
      else showError('Falta revisar el anotador', 'El cambio quedó, pero no se actualizó quién anota. Revísalo en la tarjeta.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
    return ok
  }

  return { armarMatches, armarGrupos, deshacerArmado, armarPareja, sumarAlTrio, completarSalidas, cambiar, ocupado }
}
