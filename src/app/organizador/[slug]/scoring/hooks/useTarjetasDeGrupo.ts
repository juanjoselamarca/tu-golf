// ¿El torneo juega con tarjetas de grupo? Y si sí, cuáles son. Con tarjetas de grupo el panel de scoring del
// organizador NO anota por jugador (eso escribe en `hole_scores`, que el leaderboard no lee: LB-12): lleva a la
// tarjeta de cada grupo, donde anota quien la tiene (el organizador, si la tomó).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { anotacionDeLaTarjeta, juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { anotadorDe, anotadoresSinNombre, conNombresDeFuera, fetchTarjetasDeGrupo, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { leerNombresDeAnotadores } from '@/lib/data/tournaments/nombres-de-anotadores'

export type EstadoTarjetasDeGrupo =
  | { estado: 'cargando' }
  | { estado: 'error' }
  | { estado: 'listo'; porGrupos: boolean; tarjetas: TarjetaDeGrupo[]; userId: string | null }

export interface UseTarjetasDeGrupoReturn {
  lectura: EstadoTarjetasDeGrupo
  /** Vuelve a leer mostrando «Cargando» (tras un error). */
  reintentar: () => void
  /** Vuelve a leer sin tapar la lista (otro cambio de anotador llegó antes); si falla, la lista queda como estaba. */
  refrescar: () => void
  /**
   * La tarjeta del grupo pasó a `anotadorUserId` (respuesta ok de `cambiar_anotador_de_grupo`). `nombre`: el de una
   * cuenta que no juega elegida con el buscador (el panel no lo tiene de otra forma).
   */
  aplicarAnotador: (grupoId: string, anotadorUserId: string, nombre?: string | null) => void
  /** La tarjeta del grupo se reabrió (respuesta ok de `reopen_tarjeta`). */
  aplicarReabierta: (grupoId: string) => void
}

/** La tarjeta con su nuevo anotador, por la misma regla que arma la tarjeta al iniciar (`anotacionDeLaTarjeta`). */
export function conAnotador(t: TarjetaDeGrupo, anotadorUserId: string): TarjetaDeGrupo {
  const { admin_mode, admin_user_id } = anotacionDeLaTarjeta(anotadorUserId)
  return {
    ...t,
    adminMode: admin_mode,
    anotador: anotadorDe(admin_user_id, t.cuentasDeLaSalida),
  }
}

/**
 * `slug`: para leer el nombre de un anotador que no juega (`leerNombresDeAnotadores`); sin él, la tarjeta dice «Anota
 * otra persona».
 */
export function useTarjetasDeGrupo(tournamentId: string | null | undefined, slug?: string | null): UseTarjetasDeGrupoReturn {
  const [leida, setLectura] = useState<EstadoTarjetasDeGrupo>({ estado: 'cargando' })
  // Nombres de los anotadores que no juegan (el navegador no lee `profiles` de otro): por la ruta o por el buscador.
  const [nombresDeFuera, setNombresDeFuera] = useState<ReadonlyMap<string, string>>(new Map())
  const lectura = useMemo<EstadoTarjetasDeGrupo>(
    () => (leida.estado === 'listo' ? { ...leida, tarjetas: conNombresDeFuera(leida.tarjetas, nombresDeFuera) } : leida),
    [leida, nombresDeFuera],
  )
  const [nonce, setNonce] = useState(0)
  // Si leer el nombre falla (señal de cancha), se reintenta con la próxima relectura (`nonce`) hasta que llegue.
  const [nombresFallaron, setNombresFallaron] = useState(false)
  // Un anotador sin nombre conocido: se lee una vez por conjunto de cuentas.
  const sinNombre = lectura.estado === 'listo' ? anotadoresSinNombre(lectura.tarjetas).join(',') : ''
  const reintentoDeNombres = nombresFallaron ? nonce : 0
  useEffect(() => {
    if (!slug || !sinNombre) return
    let vigente = true
    leerNombresDeAnotadores(slug)
      .then((leidos) => {
        if (!vigente) return
        setNombresFallaron(false)
        if (leidos.size > 0) setNombresDeFuera((prev) => new Map([...prev, ...leidos]))
      })
      // Sin el nombre la tarjeta dice «Anota otra persona»: se puede seguir y cambiar.
      .catch((err) => {
        if (vigente) setNombresFallaron(true)
        void captureError(err, { context: 'organizador.scoring.nombres-de-anotadores', meta: { slug } })
      })
    return () => { vigente = false }
  }, [slug, sinNombre, reintentoDeNombres])
  // La próxima lectura no pasa por «Cargando» ni tapa la lista si falla.
  const silenciosa = useRef(false)
  // Sube con cada `aplicarAnotador`: una lectura que salió antes trae el anotador viejo y no pisa lo pintado.
  const generacion = useRef(0)

  useEffect(() => {
    if (!tournamentId) return
    let cancelado = false
    const sinTapar = silenciosa.current
    silenciosa.current = false
    if (!sinTapar) setLectura({ estado: 'cargando' })
    const desde = generacion.current
    const supabase = createClient()
    Promise.all([fetchTarjetasDeGrupo(supabase, tournamentId), supabase.auth.getSession()])
      .then(([tarjetas, { data: { session } }]) => {
        if (cancelado) return
        if (generacion.current !== desde) {
          // Se leyó antes de un cambio de anotador: se descarta y se vuelve a leer, igual que esta (silenciosa o no).
          silenciosa.current = sinTapar
          setNonce((n) => n + 1)
          return
        }
        setLectura({
          estado: 'listo',
          porGrupos: juegaConTarjetasDeGrupo(tarjetas.map((t) => ({ ronda_libre_id: t.rondaId }))),
          tarjetas,
          userId: session?.user.id ?? null,
        })
      })
      .catch((err) => {
        if (cancelado) return
        void captureError(err, { context: 'organizador.scoring.tarjetas-de-grupo', meta: { tournamentId } })
        if (!sinTapar) setLectura({ estado: 'error' })
      })
    return () => { cancelado = true }
  }, [tournamentId, nonce])

  const reintentar = useCallback(() => setNonce((n) => n + 1), [])
  const refrescar = useCallback(() => {
    silenciosa.current = true
    setNonce((n) => n + 1)
  }, [])
  const aplicarAnotador = useCallback((grupoId: string, anotadorUserId: string, nombre?: string | null) => {
    generacion.current += 1
    if (nombre) setNombresDeFuera((prev) => new Map(prev).set(anotadorUserId, nombre))
    setLectura((l) => l.estado !== 'listo' ? l
      : { ...l, tarjetas: l.tarjetas.map((t) => (t.grupoId === grupoId ? conAnotador(t, anotadorUserId) : t)) })
  }, [])
  // La tarjeta del grupo volvió a estar en curso (`reopen_tarjeta` ok): se pinta al tiro; una lectura vieja no la pisa.
  const aplicarReabierta = useCallback((grupoId: string) => {
    generacion.current += 1
    setLectura((l) => l.estado !== 'listo' ? l
      : { ...l, tarjetas: l.tarjetas.map((t) => (t.grupoId === grupoId ? { ...t, cerrada: false } : t)) })
  }, [])
  return { lectura, reintentar, refrescar, aplicarAnotador, aplicarReabierta }
}
