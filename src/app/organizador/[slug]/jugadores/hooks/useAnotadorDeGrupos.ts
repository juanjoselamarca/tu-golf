import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { listGroups, setGroupsAnotador } from '@/lib/data/tournaments/groups'
import { leerNombresDeAnotadores } from '@/lib/data/tournaments/nombres-de-anotadores'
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
  salidaDe: ReadonlyMap<string, { primero: { id: string; nombre: string; anotadorUserId: string | null }; otros: string[] }>
  /**
   * Deja cada salida con un solo anotador que juegue en ella, y avisa qué cambió. Corre sola cada vez que los grupos
   * quedan dispares (un match nuevo o con jugadores recién puestos en una salida que ya tenía anotador, una hora
   * cambiada); el panel la llama también tras cambiar horas, con la base recién escrita.
   */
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

/** El valor de `guardando` mientras se emparejan las salidas: ningún grupo en particular, todos en espera. */
const SALIDAS_EN_AJUSTE = '__salidas__'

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
        const leidos = await leerNombresDeAnotadores(slug)
        if (vigente) setNombresDeFuera((prev) => new Map([...prev, ...leidos]))
      } catch (e) {
        // Sin el nombre, el selector dice «Otro usuario»: se puede seguir y cambiar.
        captureError(e, { context: 'organizador.jugadores.nombres-de-anotadores', meta: { slug } })
      }
    })()
    return () => { vigente = false }
  }, [activo, slug, sinNombre])
  const salidaDe = useMemo(() => (porSalida ? salidaDelAnotador(groups) : new Map()), [groups, porSalida])
  const sinCuentas = (grupoId: string) => salidaSinCuentas(groups, grupoId, players, organizerId)

  // Una sola escritura a la vez: el emparejado automático y la elección a mano no se pisan (la del organizador no la
  // reemplaza un emparejado que leyó la base antes de que él eligiera).
  // Un solo candado (ref, no el state del render: una llamada con un closure viejo también lo ve).
  const escribiendo = useRef(false)
  const elegirEn = async (grupoIds: string[], userId: string | null) => {
    if (escribiendo.current || grupoIds.length === 0) return
    escribiendo.current = true
    setGuardando(grupoIds[0])
    try {
      await setGroupsAnotador(createClient(), grupoIds, userId)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.anotador-de-grupo', meta: { grupoId: grupoIds[0] } })
      showError('No se guardó el anotador', 'Revisa tu conexión e intenta de nuevo.')
    } finally {
      // Siempre se relee: el select muestra lo que quedó en la base, haya entrado o no.
      await fetchGroups()
      escribiendo.current = false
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

  // Una sola pasada a la vez (la automática y la del cambio de hora no escriben dos veces ni avisan dos veces); mientras
  // corre, los selectores quedan en espera (`guardando`).
  const emparejarSalidas = async () => {
    if (!activo || !porSalida || escribiendo.current) return
    escribiendo.current = true
    setGuardando(SALIDAS_EN_AJUSTE)
    try {
      // Se lee de la base: la hora recién guardada todavía no está en `groups`.
      const frescos = (await listGroups(createClient(), tournamentId)).map((g) => grupoDelPanel(g, players))
      // Con alguna tarjeta ya armada (el torneo se inició en otra pestaña o la página volvió con «atrás»), el anotador
      // se cambia en la tarjeta: acá no se ajusta ni se avisa.
      if (frescos.some((g) => g.ronda_libre_id != null)) return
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
      escribiendo.current = false
      setGuardando(null)
    }
  }

  // El emparejado automático (LB Ryder, 11-dic): un match armado después en una salida que ya tenía anotador quedaba
  // sin el suyo, el panel decía «igual que Match 1» y el inicio frenaba con «Falta el anotador». Se dispara con lo que
  // muestra el panel y escribe lo que dice la base (`emparejarSalidas` relee). Una misma disparidad se intenta una vez:
  // si la escritura falla se avisa y no se reintenta en bucle; vuelve a intentarse cuando cambien los grupos.
  const disparidad = useMemo(() => {
    if (!activo || !porSalida || players.length === 0) return ''
    const ajustes = ajustesDeAnotadorPorSalida(groups, cuentasDeLosAprobados(players), organizerId)
    return ajustes.length === 0 ? '' : JSON.stringify(ajustes)
  }, [activo, porSalida, groups, players, organizerId])
  const intentada = useRef('')
  useEffect(() => {
    // Pareja de nuevo: la misma disparidad, si reaparece (un match que se va y vuelve), se intenta otra vez.
    if (!disparidad) { intentada.current = ''; return }
    if (guardando || disparidad === intentada.current) return
    intentada.current = disparidad
    void emparejarSalidas()
    // emparejarSalidas se recrea en cada render; la disparidad es lo que manda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disparidad, guardando])

  return activo
    ? { candidatos, nombres, elegir, elegirSalida, guardando, salidaDe, emparejarSalidas, sinCuentas, noJuega, elegirOtro, motivoParaNoElegir }
    : null
}
