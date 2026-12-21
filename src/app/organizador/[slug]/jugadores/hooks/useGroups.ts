import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { hoyEnChile, horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { useToast } from '@/hooks/useToast'
import {
  listGroups,
  createGroup,
  deleteGroup,
  setGroupTeeTime,
  setGroupName,
  assignPlayerToGroup,
  teeTimeDesdeHoraLocal,
  diaDeLasSalidas,
  quedaronHorasAMedias,
  esErrorGruposFijos,
  escribirHorasDeSalida,
  type GroupRow,
} from '@/lib/data/tournaments/groups'
import { isMatchPlayFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { primeraSalidaDelTorneo, gruposPorSalidaPorDefecto, horaDeInicio, horaDelGrupoNuevo, horasDeSalida, intervaloDeSalida, nombreDelSiguienteGrupo, ordenDelSiguienteGrupo, unidadDelGrupo } from '@/golf/torneo/salidas'
import { gruposFijos as calcularGruposFijos, inscritoAprobado, torneoSinEmpezar } from '@/golf/tournament-status'
import { tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { esScrambleDeParejas, hayOtroTrio, JUGADORES_DEL_TRIO, puedeRecibirAlTercero } from '@/golf/torneo/trio-de-parejas'
import { captureError } from '@/lib/error-tracking'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { useContextoDelPanel } from './contextoDelPanel'
import { cambioQuienIntegraElEquipo, sumarTerceroAPareja, trioConAsignacionOficial } from './terceroEnLaPareja'
import type { Player, Tournament, TournamentGroup } from '../types'

/**
 * Una fila de `listGroups` como grupo del panel: nombres desde los inscritos ya cargados (invitado sin cuenta: su
 * `player_name`), y lo que el motivo para no iniciar valida igual que la ruta (fila en la tarjeta, hándicap del
 * comité y anotador). Fuente única de las dos lecturas del hook.
 */
export function grupoDelPanel(g: GroupRow, players: readonly Player[]): TournamentGroup {
  return {
    id: g.id,
    name: g.name,
    tee_time: g.tee_time,
    sort_order: g.sort_order || 0,
    ronda_libre_id: g.ronda_libre_id,
    handicap_comite: g.handicap_comite ?? null,
    anotador_user_id: g.anotador_user_id ?? null,
    players: (g.tournament_group_players ?? []).map((gp) => {
      const p = players.find((pl) => pl.id === gp.player_id)
      return {
        id: gp.id,
        player_id: gp.player_id,
        playerName: nombreDelInscrito(p),
        jugador_ronda_id: gp.jugador_ronda_id ?? null,
      }
    }),
  }
}

interface UseGroupsArgs {
  tournament: Tournament & { codigo?: string | null }
  players: Player[]
  /** Estado vivo del torneo (el panel lo actualiza al iniciar/cerrar). */
  tournamentStatus: string
}

/**
 * Estado + operaciones sobre los grupos del torneo (crear / borrar / generar
 * horarios de salida / asignar jugador a grupo). El acceso a datos vive en la
 * capa `src/lib/data/tournaments/groups.ts` (fuente única del SELECT + las
 * mutaciones). Este hook sólo orquesta el estado de la UI y mapea las filas a
 * la vista (resuelve nombres desde el prop `players` ya cargado). El effect que
 * dispara `fetchGroups` lo mantiene el componente (orquesta con
 * checkAllRoundsClosed).
 */
export function useGroups({ tournament, players, tournamentStatus }: UseGroupsArgs) {
  const { showError, showWarning, showSuccess } = useToast()
  const delPanel = useContextoDelPanel()

  // Se guardan las filas crudas y los nombres se derivan de los inscritos VIGENTES: si se mapearan dentro de
  // `fetchGroups`, una lectura hecha con la lista vieja (vuelta «atrás», revisión #1010) dejaría «Jugador» en las cards.
  const [filas, setFilas] = useState<GroupRow[]>([])
  const groups = useMemo<TournamentGroup[]>(() => filas.map((g) => grupoDelPanel(g, players)), [filas, players])
  // Con mala señal las respuestas llegan desordenadas: se aplica una lectura solo si es más nueva que la última
  // aplicada (una vieja que llega antes que la nueva se aplica; una que llega después, no). Un error avisa solo si es
  // de la última pedida, para no tapar con un toast una lectura nueva que sí llegó.
  const lecturaPedida = useRef(0)
  const lecturaAplicada = useRef(0)
  // Hasta la primera lectura buena, `groups = []` no significa "no hay grupos":
  // el motivo para no iniciar no puede calcularse sobre eso.
  const [gruposCargados, setGruposCargados] = useState(false)
  /** La última lectura pedida falló: la hoja de inicio ofrece «Reintentar» en vez de quedarse en «Revisando…». */
  const [errorAlCargarGrupos, setErrorAlCargarGrupos] = useState(false)
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [teeStartTime, setTeeStartTime] = useState(() => primeraSalidaDelTorneo(tournament.first_tee_time))
  const [teeInterval, setTeeInterval] = useState(10)
  const [generatingTees, setGeneratingTees] = useState(false)
  // Cuántos grupos comparten hora al generar: los que la comparten se anotan juntos (`mismaSalida`).
  const [gruposPorSalida, setGruposPorSalida] = useState(() =>
    gruposPorSalidaPorDefecto(resolveFormatoJuego(tournament), tournament.team_config?.size ?? 2))

  // La palabra de la sección (match / equipo / grupo), la misma en los avisos.
  const unidad = unidadDelGrupo(isMatchPlayFormat(resolveFormatoJuego(tournament)), isTeamFormat(tournament.format), tournament.team_config?.size ?? 2)
  const Unidades = unidad.varios[0].toUpperCase() + unidad.varios.slice(1)
  // Con el torneo en juego los grupos no se rearman: cada uno ya tiene su tarjeta (#810).
  const gruposFijos = calcularGruposFijos(tournamentStatus, groups)
  const notaGruposFijos = notaDeGruposFijos(tournamentStatus, groups)
  const avisarGruposFijos = () =>
    showWarning('Grupos fijos', notaGruposFijos ?? NOTA_GRUPOS_FIJOS.torneoEmpezado)

  const fetchGroups = async () => {
    const lectura = ++lecturaPedida.current
    // Un reintento en curso no sigue mostrando el error de la lectura anterior.
    setErrorAlCargarGrupos(false)
    try {
      const rows = await listGroups(createClient(), tournament.id)
      if (lectura <= lecturaAplicada.current) return
      lecturaAplicada.current = lectura
      setFilas(rows)
      delPanel?.marcarGruposLeidos()
      // Una lectura intermedia se muestra, pero solo la última pedida da la lista por buena para el motivo pre-clic:
      // si la última falló, una vieja que llega después no refleja el último cambio.
      if (lectura === lecturaPedida.current) { setGruposCargados(true); setErrorAlCargarGrupos(false) }
    } catch (err) {
      if (lectura !== lecturaPedida.current) return
      // Se conserva la última lista buena: vaciarla haría creer al organizador
      // que los grupos se perdieron (y los volvería a crear) y bloquearía
      // "Iniciar" con un "jugadores sin grupo" falso.
      // La lista vieja ya no es confiable (p. ej. un refetch tras asignar falló): hasta una lectura buena, el
      // motivo pre-clic queda a la ruta y la hoja de inicio muestra «Reintentar» (`errorAlCargarGrupos`).
      setGruposCargados(false)
      setErrorAlCargarGrupos(true)
      captureError(err, { context: 'organizador.jugadores.fetch-groups', meta: { tournamentId: tournament.id } })
      showError('No se pudieron cargar los grupos', 'Revisa tu conexión y reintenta.')
    }
  }

  // «Armar grupos» se toca en Inscritos y escribe por su cuenta: avisa acá y se relee la misma lista que usa el panel.
  const versionDeGrupos = delPanel?.versionDeGrupos ?? 0
  useEffect(() => {
    if (versionDeGrupos > 0) void fetchGroups()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionDeGrupos])

  /** El día de la hora `hhmm`: el de la salida que ya sale a esa hora, o el de las existentes (`diaDeLasSalidas`). */
  const diaDeLaHoraNueva = (hhmm: string, salvo?: string): string => diaDeLasSalidas(groups, tournament.date_start, salvo, hhmm)
  /** Candado de «+ Agregar»: un doble toque leería el mismo `groups` y crearía dos «Match 2» a la misma hora. */
  const creandoGrupo = useRef(false)

  const handleCreateGroup = async () => {
    // Con los grupos fijos nadie puede poblar un grupo nuevo (#810).
    if (gruposFijos) { avisarGruposFijos(); return }
    // Sin la lista leída el nombre y el orden saldrían de una lista vacía o vieja (otro «Match 1» con orden 0).
    if (!gruposCargados) { showError('Aún no se leen los grupos', 'Revisa tu conexión y reintenta.'); void fetchGroups(); return }
    // Un toque: nombre, orden y hora los pone la app. La hora completa la última salida (`horaDelGrupoNuevo`): el
    // «Match 2» sale con el «Match 1», como con «Armar matches»; sin hora su jugador no podía anotar los dos (inbox 09-dic).
    // «Generar horarios» o el campo de la card la cambian.
    if (creandoGrupo.current) return
    creandoGrupo.current = true
    setCreatingGroup(true)
    try {
      // Dentro del try: si algo de esto lanza, el `finally` suelta el candado y «+ Agregar» sigue vivo.
      const nombre = nombreDelSiguienteGrupo(groups.map((g) => g.name), unidad.uno)
      const hora = horaDelGrupoNuevo(groups.map((g) => horaDeSalidaEnChile(g.tee_time)), teeStartTime, teeInterval, gruposPorSalida)
      await createGroup(createClient(), {
        tournamentId: tournament.id,
        name: nombre,
        teeTime: teeTimeDesdeHoraLocal(diaDeLaHoraNueva(hora), hora),
        sortOrder: ordenDelSiguienteGrupo(groups.map((g) => g.sort_order)),
      })
      await fetchGroups()
    } catch (e) {
      showError(`Error al crear ${unidad.uno}`, e instanceof Error ? e.message : `No se pudo crear el ${unidad.uno}.`)
    } finally {
      creandoGrupo.current = false
      setCreatingGroup(false)
    }
  }

  const handleDeleteGroup = async (groupId: string) => {
    const grupo = groups.find((g) => g.id === groupId)
    if (gruposFijos && (!grupo || grupoConJuego(grupo))) { avisarGruposFijos(); return }
    try {
      await deleteGroup(createClient(), groupId)
    } catch (e) {
      showError('Error', e instanceof Error ? e.message : `No se pudo borrar el ${unidad.uno}.`)
    }
    await fetchGroups()
  }

  /** El nombre de UN grupo, escrito a mano en su tarjeta (ya recortado). false = no se guardó. */
  const handleRenameGroup = async (groupId: string, nombre: string): Promise<boolean> => {
    if (gruposFijos) { avisarGruposFijos(); return false }
    // Dos con el mismo nombre no se distinguen en la hoja de salida ni en el tablero.
    if (groups.some((g) => g.id !== groupId && g.name.trim().toLowerCase() === nombre.toLowerCase())) {
      showError('Nombre repetido', `Ya hay un ${unidad.uno} «${nombre}».`)
      return false
    }
    let guardado = true
    try {
      await setGroupName(createClient(), groupId, nombre)
    } catch (e) {
      guardado = false
      captureError(e, { context: 'organizador.jugadores.nombre-de-grupo', meta: { groupId } })
      showError('No se guardó el nombre', 'Revisa tu conexión y reintenta.')
    }
    await fetchGroups()
    return guardado
  }

  /** La hora de UN grupo, escrita a mano en su tarjeta («HH:MM»). false = no se guardó. */
  const handleSetTeeTime = async (groupId: string, hhmm: string): Promise<boolean> => {
    if (gruposFijos) { avisarGruposFijos(); return false }
    let guardada = true
    try {
      await setGroupTeeTime(createClient(), groupId, teeTimeDesdeHoraLocal(diaDeLaHoraNueva(hhmm, groupId), hhmm))
    } catch (e) {
      guardada = false
      captureError(e, { context: 'organizador.jugadores.hora-de-grupo', meta: { groupId } })
      showError('No se guardó la hora', 'Revisa tu conexión e intenta de nuevo.')
    }
    await fetchGroups()
    return guardada
  }

  const handleGenerateTeeTimes = async () => {
    // Con el torneo en juego la hora decide qué tarjetas se anotan juntas: no se regenera.
    if (gruposFijos) { avisarGruposFijos(); return }
    if (groups.length === 0) { showWarning(`Sin ${unidad.varios}`, `Crea ${unidad.varios} antes de generar horarios.`); return }
    setGeneratingTees(true)
    const supabase = createClient()
    const dateBase = tournament.date_start || hoyEnChile()
    try {
      // Se relee la base, como `ponerHorasYAnotadores`: un grupo creado en otro teléfono también recibe su hora (si no,
      // quedaría en el día viejo y no sería de ninguna salida).
      const enLaBase = await listGroups(supabase, tournament.id)
      // Otro teléfono pudo borrarlos todos: sin grupos no hay «0 matches con horarios».
      if (enLaBase.length === 0) { showWarning(`Sin ${unidad.varios}`, `Crea ${unidad.varios} antes de generar horarios.`); return }
      const horas = horasDeSalida(enLaBase.length, teeStartTime, teeInterval, gruposPorSalida)
      await escribirHorasDeSalida(supabase, enLaBase.map((g) => g.id), dateBase, horas)
      showSuccess('Horarios generados', `${enLaBase.length} ${enLaBase.length !== 1 ? unidad.varios : unidad.uno} con horarios desde las ${horaDeInicio(teeStartTime)} cada ${intervaloDeSalida(teeInterval)} min.`)
    } catch (e) {
      if (quedaronHorasAMedias(e)) showError('Quedaron horarios a medias', 'Vuelve a generarlos.')
      else showError('Error', e instanceof Error ? e.message : 'No se pudieron generar los horarios.')
    } finally {
      // Siempre se relee: si se cortó a medio camino, la pantalla muestra las horas que sí quedaron en la base.
      await fetchGroups()
      setGeneratingTees(false)
    }
  }

  /**
   * Pone al jugador en un grupo ('' = lo saca). Decide con los grupos recién leídos de la base, no con la pantalla
   * (otro teléfono pudo mover a alguien o fijar un HCP). Si con él una pareja de un scramble de parejas queda de 3 (el
   * trío, trio-de-parejas.ts), va por `sumarTerceroAPareja`, el mismo camino que «Sumarlo a un equipo de 3». En todo
   * otro movimiento, `cambioQuienIntegraElEquipo`: el origen y el destino pierden el HCP que fijó el comité (era de los
   * que integraban el equipo; p. ej. el tercero que sale de un trío). `onHandicapBorrado` relee la caja «HCP».
   */
  const handleAssignPlayer = async (playerId: string, groupId: string, onHandicapBorrado?: () => void) => {
    if (gruposFijos) { avisarGruposFijos(); return }
    try {
      const supabase = createClient()
      const leidos = (await listGroups(supabase, tournament.id)).map((g) => grupoDelPanel(g, players))
      const origen = leidos.find((g) => g.players.some((gp) => gp.player_id === playerId)) ?? null
      const destino = groupId ? leidos.find((g) => g.id === groupId) ?? null : null
      if (origen && destino && origen.id === destino.id) { await fetchGroups(); return } // ya está ahí: nada cambió
      const formato = resolveFormatoJuego(tournament)
      const aprobados = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
      const tamano = tamanoDeEquipoConfigurado(tournament.team_config)
      // Los aprobados de cada grupo sin contar al que se mueve: su origen deja de tenerlo.
      const otrosAprobados = (g: TournamentGroup) => g.players.filter((gp) => gp.player_id !== playerId && aprobados.has(gp.player_id)).length
      const quedaDeTres = destino != null
        && aprobados.has(playerId)
        && esScrambleDeParejas(formato, tamano)
        && otrosAprobados(destino) + 1 === JUGADORES_DEL_TRIO
      if (destino && quedaDeTres) {
        // Revalida con lo leído (otro teléfono pudo armar el trío): solo uno puede ser de 3 y con impares.
        const otroTrio = hayOtroTrio(leidos.filter((g) => g.id !== destino.id).map(otrosAprobados))
        if (!puedeRecibirAlTercero(formato, tamano, { aprobados: aprobados.size, hayOtroTrio: otroTrio })) {
          showWarning('Ya hay un equipo de 3', otroTrio ? 'Solo un equipo puede ser de 3. Actualizamos la lista.' : 'Los inscritos ya forman parejas. Actualizamos la lista.')
          await fetchGroups()
          return
        }
        await sumarTerceroAPareja({
          supabase, playerId, grupo: destino, origen, conOficial: trioConAsignacionOficial(tournament.team_config),
          avisos: { showWarning, showError }, tournamentId: tournament.id, onHandicapBorrado,
        })
      } else {
        // groupId vacío ('') = quitar del grupo → null.
        await assignPlayerToGroup(supabase, playerId, groupId || null)
        await cambioQuienIntegraElEquipo({
          supabase, grupos: leidos, tocados: [origen?.id, destino?.id], movido: { jugador: playerId, hacia: destino?.id ?? null },
          avisos: { showWarning, showError }, tournamentId: tournament.id, onHandicapBorrado,
        })
      }
    } catch (e) {
      // Pestaña abierta antes del inicio: la base ya no deja mover (#810). No es una falla.
      if (esErrorGruposFijos(e)) {
        await fetchGroups()
        avisarGruposFijos()
        return
      }
      // NO tragamos el error (histórico: un `catch {}` ciego dejó 4 fallos de campo
      // sin traza — reporte inbox e637b979). Lo mandamos a error_logs con contexto y
      // refrescamos la lista: la causa típica es un jugador stale (fila fantasma en la
      // UI cuya inscripción ya no existe → viola el FK a `players`). El refetch la
      // elimina en vez de dejar al organizador reintentando contra una fila muerta.
      const msg = e instanceof Error ? e.message : String(e)
      void captureError(e, {
        context: 'useGroups.handleAssignPlayer',
        meta: { playerId, groupId: groupId || null, tournamentId: tournament.id, dbMessage: msg },
      })
      await fetchGroups()
      const isStale = /foreign key|violates|not present/i.test(msg)
      showError(
        'No se pudo asignar',
        isStale
          ? 'Ese jugador ya no está inscrito. Actualizamos la lista.'
          : `No se pudo asignar al ${unidad.uno}. Intenta de nuevo.`,
      )
      return
    }
    await fetchGroups()
  }

  /**
   * El grupo del jugador según la base (null = ninguno), o undefined si no se pudo leer (quien llama usa la pantalla).
   * `desinscribir` lo lee antes de borrar la inscripción: después, el ON DELETE CASCADE ya sacó su fila.
   */
  const ubicarJugador = async (playerId: string): Promise<string | null | undefined> => {
    try {
      const filas = await listGroups(createClient(), tournament.id)
      return filas.find((g) => (g.tournament_group_players ?? []).some((gp) => gp.player_id === playerId))?.id ?? null
    } catch (e) {
      void captureError(e, { context: 'useGroups.ubicarJugador', meta: { playerId, tournamentId: tournament.id } })
      return undefined
    }
  }

  const getPlayerGroupId = (playerId: string): string => {
    for (const g of groups) {
      if (g.players.some((gp) => gp.player_id === playerId)) return g.id
    }
    return ''
  }

  /**
   * Quita al jugador de su grupo y rebalancea los grupos restantes.
   *
   * Algoritmo:
   * 1. Quitar al jugador de su grupo (DB).
   * 2. Re-leer los grupos frescos desde DB.
   * 3. Borrar grupos vacíos (0 jugadores).
   * 4. Si algún grupo quedó con 1 solo jugador y hay otro grupo con 3+,
   *    mover al jugador solitario al grupo más grande (para que quede
   *    parejo). En formato por equipos (team_size fijo), no se rebalancea
   *    porque el tamaño del equipo es contractual.
   *
   * Retorna true si hubo rebalanceo, false si solo se quitó.
   */
  const removePlayerAndRebalance = async (
    playerId: string,
    opciones: { grupoId?: string | null; onHandicapBorrado?: () => void } = {},
  ): Promise<boolean> => {
    // Defensa: el WD en juego no pasa por acá (`desinscribir`), pero nunca se rearma un torneo iniciado.
    if (gruposFijos) return false
    const { onHandicapBorrado } = opciones
    const supabase = createClient()
    // `grupoId` leído de la base ANTES de borrar la inscripción (`ubicarJugador`): el ON DELETE CASCADE de
    // `tournament_group_players.player_id` ya sacó su fila, y la pantalla puede estar vieja. Sin él, la pantalla.
    const groupId = opciones.grupoId !== undefined ? opciones.grupoId ?? '' : getPlayerGroupId(playerId)
    if (!groupId) return false // jugador no estaba en ningún grupo

    // 1. Quitar del grupo
    await assignPlayerToGroup(supabase, playerId, null)

    // 2. Re-leer grupos frescos
    const freshRows = await listGroups(supabase, tournament.id)
    const fresh = freshRows.map((g) => grupoDelPanel(g, players))
    // El equipo que pierde a alguien pierde el HCP que fijó el comité (era de los que lo integraban).
    await cambioQuienIntegraElEquipo({
      supabase, grupos: fresh, tocados: [groupId],
      avisos: { showWarning, showError }, tournamentId: tournament.id, onHandicapBorrado,
    })

    // 3. Borrar grupos vacíos
    const emptyGroups = fresh.filter((g) => g.players.length === 0)
    for (const g of emptyGroups) {
      await deleteGroup(supabase, g.id)
    }

    const remaining = fresh.filter((g) => g.players.length > 0)
    if (remaining.length === 0) {
      await fetchGroups()
      return false
    }

    // 4. Rebalancear: en formato de equipos el tamaño es fijo, no mover.
    const teamFmt = isTeamFormat(tournament.format)
    let rebalanced = false

    if (!teamFmt) {
      // Buscar grupos con 1 solo jugador que puedan ser redistribuidos.
      const soloGroups = remaining.filter((g) => g.players.length === 1)
      for (const solo of soloGroups) {
        // El grupo más grande (que no sea este mismo).
        const largest = remaining
          .filter((g) => g.id !== solo.id && g.players.length >= 3)
          .sort((a, b) => b.players.length - a.players.length)[0]

        if (largest) {
          // Mover al jugador solitario al grupo más grande.
          const lonePlayer = solo.players[0]
          await assignPlayerToGroup(supabase, lonePlayer.player_id, largest.id)
          // Borrar el grupo que quedó vacío.
          await deleteGroup(supabase, solo.id)
          rebalanced = true
        }
      }
    }

    await fetchGroups()

    if (rebalanced || emptyGroups.length > 0) {
      showSuccess(`${Unidades} actualizados`, `${Unidades} rebalanceados automáticamente.`)
    }

    return rebalanced
  }

  return {
    groups, gruposCargados, errorAlCargarGrupos, gruposFijos, notaGruposFijos,
    creatingGroup,
    teeStartTime, setTeeStartTime,
    teeInterval, setTeeInterval,
    generatingTees,
    fetchGroups, handleCreateGroup, handleDeleteGroup,
    handleGenerateTeeTimes, handleSetTeeTime, handleRenameGroup, gruposPorSalida, setGruposPorSalida, handleAssignPlayer, getPlayerGroupId,
    removePlayerAndRebalance, ubicarJugador,
  }
}

/** Por qué el organizador ya no puede mover a nadie de grupo, crear ni borrar grupos (nota y aviso). */
export const NOTA_GRUPOS_FIJOS = {
  torneoEmpezado: 'El torneo ya empezó: los grupos quedan fijos y un WD no mueve a nadie.',
  // Torneo leído como "open" pero algún grupo ya tiene tarjeta (pestaña vieja o inicio a medias).
  conTarjeta: 'Los grupos ya tienen tarjeta: quedan fijos.',
  // Alta con el torneo iniciado: se permite, pero no entra a ningún grupo (decisión de producto, #810).
  altaSinGrupo: 'El torneo ya empezó: quedará sin grupo y sin tarjeta.',
} as const

/** Nota para el organizador con los grupos fijos (`gruposFijos`), o `null` si todavía se pueden rearmar. */
export function notaDeGruposFijos(
  status: string | null | undefined,
  grupos: ReadonlyArray<{ ronda_libre_id?: string | null }>,
): string | null {
  if (!calcularGruposFijos(status, grupos)) return null
  return torneoSinEmpezar(status) ? NOTA_GRUPOS_FIJOS.conTarjeta : NOTA_GRUPOS_FIJOS.torneoEmpezado
}

/**
 * Grupo que no se puede borrar con los grupos fijos: tiene tarjeta o jugadores. Un grupo vacío y sin tarjeta
 * (creado después del inicio) sí se borra: no rompe ningún enlace.
 */
export function grupoConJuego(g: Pick<TournamentGroup, 'ronda_libre_id' | 'players'>): boolean {
  return g.ronda_libre_id != null || g.players.length > 0
}
