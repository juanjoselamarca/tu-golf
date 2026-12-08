import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { hoyEnChile } from '@/lib/fecha-chile'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import {
  addPlayersToGroups, createGroups, deleteGroup, escribirHorasDeSalida, listGroups, reemplazarJugadoresEnGrupos, setGroupsAnotador,
} from '@/lib/data/tournaments/groups'
import { ladoDeLaCategoria, type LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { nombreDeLaPareja } from '@/lib/ronda/nombres-de-la-pareja'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { horasDeSalida, mismaSalida, ordenDelSiguienteGrupo } from '@/golf/torneo/salidas'
import { anotadoresPorSalida, planDeMatches, type JugadorParaArmar } from '@/golf/torneo/armado-de-matches'
import { grupoDelPanel } from './useGroups'
import { planDelCambio } from './cambioDeJugadores'
import type { Player, Tournament, TournamentGroup } from '../types'

type Lados = Record<LadoDeCopa, LadoDeLaCopa> | null

interface Args {
  tournament: Pick<Tournament, 'id' | 'date_start' | 'organizer_id'>
  players: Player[]
  /** Copa por equipos (Ryder): sus dos lados. null = no es copa. */
  lados: Lados
  /** Los valores del recuadro de horarios. */
  horario: { inicio: string; intervalo: number; porSalida: number }
  /** Con los grupos fijos (torneo iniciado) no se arma nada. */
  gruposFijos: boolean
  fetchGroups: () => Promise<void>
}

/** El índice que ordena el cruce (y el que se muestra al armar parejas): el inscrito (en WHS, su índice) y, sin él, el del perfil. */
export const indiceParaElCruce = (p: Player): number | null => p.handicap_at_registration ?? p.profiles?.indice ?? null

/**
 * Los atajos del paso Grupos: «Armar matches» de la copa, armar una pareja tocando de a dos, poner horas y un
 * anotador por salida, e intercambiar dos jugadores. Cada escritura relee los grupos antes (planifica sobre lo que hay
 * en la base) y después (la pantalla muestra lo que quedó, aunque se corte a medio camino).
 */
export function useArmadoRapido({ tournament, players, lados, horario, gruposFijos, fetchGroups }: Args) {
  const { showError, showWarning, showSuccess } = useToast()
  const [ocupado, setOcupado] = useState<null | 'armar' | 'pareja' | 'salidas' | 'cambio'>(null)
  const supabase = () => createClient()
  const aprobado = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  const porId = new Map(players.map((p) => [p.id, p]))
  const leer = async (): Promise<TournamentGroup[]> => (await listGroups(supabase(), tournament.id)).map((g) => grupoDelPanel(g, players))
  const ladoDe = (id: string) => ladoDeLaCategoria(porId.get(id)?.category_id, lados)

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
    )
    const sinAnotador: string[][] = []
    for (const s of salidas) {
      if (soloSalidasCon && !s.grupos.some((id) => soloSalidasCon.includes(id))) continue
      if (s.yaTiene) continue
      if (!s.userId) { sinAnotador.push(s.nombres); continue }
      await setGroupsAnotador(supabase(), s.grupos, s.userId)
    }
    return sinAnotador
  }

  const avisarSinAnotador = (sin: string[][]) => {
    if (sin.length === 0) return
    showWarning('Falta quién anota', `Nadie tiene cuenta en ${sin.map((n) => n.join(' y ')).join(', ')}. Elige quién anota (puedes ser tú).`)
  }

  /** Copa: cruza a los libres por índice, llena matches vacíos o crea los que falten, pone horas y anotadores. */
  const armarMatches = async () => {
    if (gruposFijos || ocupado || !lados) return
    setOcupado('armar')
    try {
      const grupos = await leer()
      const enGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
      const libres: JugadorParaArmar[] = players.flatMap((p) => {
        const lado = ladoDe(p.id)
        if (!aprobado.has(p.id) || enGrupo.has(p.id) || !lado) return []
        return [{ id: p.id, nombre: nombreDelInscrito(p), lado, indice: indiceParaElCruce(p), userId: p.user_id ?? null }]
      })
      const plan = planDeMatches(libres, grupos.map((g) => ({
        id: g.id, nombre: g.name, orden: g.sort_order,
        jugadores: g.players.map((gp) => ({
          id: gp.player_id, nombre: gp.playerName, lado: ladoDe(gp.player_id), userId: porId.get(gp.player_id)?.user_id ?? null,
          aprobado: aprobado.has(gp.player_id), indice: porId.get(gp.player_id) ? indiceParaElCruce(porId.get(gp.player_id) as Player) : null,
        })),
      })))
      if (plan.matches.length === 0) { showWarning('Nada que armar', 'Todos los inscritos con equipo ya tienen match.'); return }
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
      const sinAnotador = await ponerHorasYAnotadores()
      showSuccess('Matches armados', `${plan.matches.length} ${plan.matches.length === 1 ? 'match' : 'matches'} con horario desde las ${horario.inicio}.`)
      if (plan.sinRival.length > 0) {
        showWarning('Falta un rival', `${plan.sinRival.map((s) => `${s.nombre} (${s.match})`).join(', ')}: su equipo tiene más jugadores. Inscribe al rival o cámbialo de match.`)
      }
      avisarSinAnotador(sinAnotador)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.armar-matches', meta: { tournamentId: tournament.id } })
      showError('No se armaron los matches', 'Revisa tu conexión y reintenta. La lista muestra lo que quedó guardado.')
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
      const [id] = await createGroups(supabase(), [{ tournamentId: tournament.id, name: nombre, teeTime: null, sortOrder: ordenDelSiguienteGrupo(grupos.map((g) => g.sort_order)) }])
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

  /** El atajo explícito: horas con el recuadro y un anotador por salida (los que ya tienen uno válido se respetan). */
  const completarSalidas = async () => {
    if (gruposFijos || ocupado) return
    setOcupado('salidas')
    try {
      const sin = await ponerHorasYAnotadores()
      showSuccess('Salidas listas', `Horarios desde las ${horario.inicio} y un anotador por salida.`)
      avisarSinAnotador(sin)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.completar-salidas', meta: { tournamentId: tournament.id } })
      showError('No se completaron las salidas', 'Revisa tu conexión y reintenta. La lista muestra lo que quedó guardado.')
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
    let ok = false
    try {
      const plan = planDelCambio(await leer(), a, b, bGrupoId)
      if (!plan.ok) {
        showWarning('La lista cambió', 'Alguien movió a estos jugadores. Revisa y vuelve a intentarlo.')
        return false
      }
      await reemplazarJugadoresEnGrupos(supabase(), plan.filas)
      ok = true
      // Solo las salidas que ya tenían anotador: si el comité eligió «sin anotador», no se le pone uno.
      const antes = await leer()
      const tocadas = antes.filter((g) => plan.grupos.includes(g.id) || antes.some((o) => plan.grupos.includes(o.id) && mismaSalida(o.tee_time, g.tee_time)))
      if (tocadas.some((g) => g.anotador_user_id)) avisarSinAnotador(await ponerHorasYAnotadores(plan.grupos))
      showSuccess('Cambio hecho', `${nombreDelInscrito(porId.get(a))} y ${nombreDelInscrito(porId.get(b))} quedaron intercambiados.`)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.cambiar-jugadores', meta: { tournamentId: tournament.id, a, b, bGrupoId, guardado: ok } })
      showError(ok ? 'Falta revisar el anotador' : 'No se hizo el cambio', ok
        ? 'El cambio quedó, pero no se actualizó quién anota. Revísalo en la tarjeta.'
        : 'Nadie se movió. Revisa tu conexión y reintenta.')
    } finally {
      await fetchGroups()
      setOcupado(null)
    }
    return ok
  }

  return { armarMatches, armarPareja, completarSalidas, cambiar, ocupado }
}
