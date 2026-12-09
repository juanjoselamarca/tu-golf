import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { listGroups, setGroupsAnotador } from '@/lib/data/tournaments/groups'
import {
  ajustesDeAnotadorPorSalida, anotadorQueNoJuega, candidatosAAnotar, cuentasDeLosAprobados, gruposQueTomanElAnotador, jugadoresSinCuenta, nombresPorCuenta,
  salidaDelAnotador, type CandidatoAAnotar,
} from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { motivoParaNoAnotarElGrupo, salidaSinCuentas } from '@/golf/torneo/salidas'
import { grupoDelPanel } from './useGroups'
import type { Player, TournamentGroup } from '../types'

interface Args {
  tournamentId: string
  /** Para leer el nombre de un anotador que no juega (`GET /api/torneos/[slug]/anotadores`). */
  slug: string
  groups: TournamentGroup[]
  players: Player[]
  organizerId: string | null | undefined
  /** Solo antes de iniciar: con la tarjeta armada el anotador se cambia en la tarjeta. */
  activo: boolean
  /**
   * Un anotador por salida (copa y bola compartida: «uno por salida que lleva los dos match», Juanjo 08-dic). En stroke
   * play individual cada grupo elige el suyo: dos grupos con la misma hora no se pisan el anotador.
   */
  porSalida: boolean
  fetchGroups: () => Promise<void>
}

export interface AnotadorDeGrupos {
  candidatos: ReadonlyMap<string, CandidatoAAnotar[]>
  /** Nombre por cuenta: el del anotador guardado aunque ya no sea candidato de ese grupo. */
  nombres: ReadonlyMap<string, string>
  /** `userId` null = sin anotador (cada jugador la suya). Con `porSalida`, escribe en toda la salida del grupo. */
  elegir: (grupoId: string, userId: string | null) => Promise<void>
  /** El mismo anotador para TODA la salida del grupo (`gruposQueTomanElAnotador`), también fuera de copa/equipos: el
   *  aviso «Anota el organizador» de una salida sin cuentas. */
  elegirSalida: (grupoId: string, userId: string | null) => Promise<void>
  /** El grupo cuyo anotador se está guardando (los demás esperan). */
  guardando: string | null
  /** La salida de cada grupo: UN selector por salida, en su primer grupo (`salidaDelAnotador`). Vacío sin `porSalida`. */
  salidaDe: ReadonlyMap<string, { primero: { id: string; nombre: string }; otros: string[] }>
  /** Tras cambiar una hora a mano: deja cada salida con un solo anotador que juegue en ella, y avisa qué cambió. */
  emparejarSalidas: () => Promise<void>
  /** Nadie de la salida del grupo tiene cuenta (`salidaSinCuentas`): solo queda el organizador o el papel. */
  sinCuentas: (grupoId: string) => boolean
  /** La cuenta no juega el torneo ni es el organizador (`anotadorQueNoJuega`): anota cualquier salida. */
  noJuega: (userId: string | null | undefined) => boolean
  /** Elegir a una cuenta encontrada con el buscador («Otro usuario de Golfers+…»). */
  elegirOtro: (grupoId: string, perfil: { id: string; name: string }) => Promise<void>
  /** Por qué esa cuenta no puede anotar la salida del grupo (null = puede): `motivoParaNoAnotarElGrupo`. */
  motivoParaNoElegir: (grupoId: string, perfil: { id: string; name: string | null }) => string | null
}

export { COPY_JUEGA_EN_OTRA_SALIDA } from '@/golf/torneo/salidas'

/** Elegir quién anota cada grupo en el paso Grupos, antes de iniciar. null = ya no se elige acá. */
export function useAnotadorDeGrupos({ tournamentId, slug, groups, players, organizerId, activo, porSalida, fetchGroups }: Args): AnotadorDeGrupos | null {
  const { showError, showWarning } = useToast()
  const [guardando, setGuardando] = useState<string | null>(null)
  // Nombres de los anotadores que no juegan: el panel no los tiene (no están en los grupos ni son el organizador).
  const [nombresDeFuera, setNombresDeFuera] = useState<ReadonlyMap<string, string>>(new Map())
  const candidatos = useMemo(() => candidatosAAnotar(groups, players, organizerId), [groups, players, organizerId])
  const nombresDeJugadores = useMemo(() => nombresPorCuenta(groups, players, organizerId), [groups, players, organizerId])
  const nombres = useMemo(
    () => new Map([...nombresDeFuera, ...nombresDeJugadores]),
    [nombresDeFuera, nombresDeJugadores],
  )
  const noJuega = (userId: string | null | undefined) => anotadorQueNoJuega(players, organizerId, userId)

  // Un anotador guardado sin nombre conocido (elegido en otra sesión con el buscador): se lee una vez por conjunto.
  const sinNombre = [...new Set(groups.map((g) => g.anotador_user_id).filter((u): u is string => !!u && !nombres.has(u)))].sort().join(',')
  useEffect(() => {
    if (!activo || !sinNombre) return
    let vigente = true
    void (async () => {
      try {
        const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/anotadores`)
        if (!res.ok) throw new Error(`anotadores ${res.status}`)
        const json = (await res.json()) as { nombres?: Record<string, string> }
        if (vigente) setNombresDeFuera((prev) => new Map([...prev, ...Object.entries(json.nombres ?? {})]))
      } catch (e) {
        // Sin el nombre, el selector dice «Otro usuario»: se puede seguir y cambiar.
        captureError(e, { context: 'organizador.jugadores.nombres-de-anotadores', meta: { slug } })
      }
    })()
    return () => { vigente = false }
  }, [activo, slug, sinNombre])
  const salidaDe = useMemo(() => (porSalida ? salidaDelAnotador(groups) : new Map()), [groups, porSalida])
  const sinCuentas = (grupoId: string) => salidaSinCuentas(groups, grupoId, players, organizerId)

  const elegirEn = async (grupoIds: string[], userId: string | null) => {
    if (guardando || grupoIds.length === 0) return
    setGuardando(grupoIds[0])
    try {
      await setGroupsAnotador(createClient(), grupoIds, userId)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.anotador-de-grupo', meta: { grupoId: grupoIds[0] } })
      showError('No se guardó el anotador', 'Revisa tu conexión e intenta de nuevo.')
    } finally {
      // Siempre se relee: el select muestra lo que quedó en la base, haya entrado o no.
      await fetchGroups()
      setGuardando(null)
    }
  }

  const elegir = (grupoId: string, userId: string | null) =>
    elegirEn(porSalida ? gruposQueTomanElAnotador(groups, grupoId) : [grupoId], userId)
  const elegirSalida = (grupoId: string, userId: string | null) => elegirEn(gruposQueTomanElAnotador(groups, grupoId), userId)
  const elegirOtro = (grupoId: string, perfil: { id: string; name: string }) => {
    setNombresDeFuera((prev) => new Map(prev).set(perfil.id, perfil.name))
    return elegir(grupoId, perfil.id)
  }
  const motivoParaNoElegir = (grupoId: string, perfil: { id: string; name: string | null }) => {
    const grupo = groups.find((g) => g.id === grupoId)
    if (!grupo) return null
    return motivoParaNoAnotarElGrupo(grupo, groups, cuentasDeLosAprobados(players), perfil, organizerId, jugadoresSinCuenta(groups, players), (g) => g.name)
  }

  const emparejarSalidas = async () => {
    if (!activo || !porSalida) return
    try {
      // Se lee de la base: la hora recién guardada todavía no está en `groups`.
      const frescos = (await listGroups(createClient(), tournamentId)).map((g) => grupoDelPanel(g, players))
      const ajustes = ajustesDeAnotadorPorSalida(frescos, cuentasDeLosAprobados(players), organizerId)
      if (ajustes.length === 0) return
      const nombresFrescos = new Map([...nombresDeFuera, ...nombresPorCuenta(frescos, players, organizerId)])
      for (const a of ajustes) await setGroupsAnotador(createClient(), a.grupos, a.userId)
      showWarning('Cambió quién anota', ajustes.map((a) => {
        const salida = unirNombres(a.nombres)
        return a.userId
          ? `${salida} salen juntos: los anota ${nombresFrescos.get(a.userId) ?? 'el mismo'}.`
          : `${salida}: su anotador ya no sale con ${a.nombres.length > 1 ? 'ellos' : 'él'}. Elige quién anota.`
      }).join(' '))
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.anotador-por-salida' })
      showError('No se ajustó quién anota', 'Revisa el anotador de cada salida antes de iniciar.')
    } finally {
      await fetchGroups()
    }
  }

  return activo
    ? { candidatos, nombres, elegir, elegirSalida, guardando, salidaDe, emparejarSalidas, sinCuentas, noJuega, elegirOtro, motivoParaNoElegir }
    : null
}
