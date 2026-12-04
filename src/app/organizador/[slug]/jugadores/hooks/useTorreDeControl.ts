// hooks/useTorreDeControl.ts
//
// La «torre de control» del organizador (pestaña En juego, diseño v26 EnJuego.png): cómo va cada salida, quién anota,
// qué salida lleva rato sin anotar y qué hoyos llegaron tarde. Vista: components/TorreDeControl.tsx.
//
// Fuentes (ninguna recalcula golf acá):
//   · las tarjetas de grupo y su anotador          → `useTarjetasDeGrupo` (la misma lista que el panel de scoring)
//   · hoyos jugados y último guardado (hora servidor) → `pedirActividadDeSalidas` (ruta del organizador)
//   · marcador y matches de la copa, neto de parejas → `/live` (público, cacheado en el CDN: el mismo que el espectador)
//   · hoyos que llegaron tarde                     → `useGolpesTardios`
// Refresco: sondeo cada `INTERVALO_TORRE_DE_CONTROL_MS` con la pestaña visible (`useLivePoll`: nunca dos a la vez, nada
// en segundo plano; nunca Realtime, incidente Leones 04-oct). Un fallo pasajero conserva lo último bueno.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { pedirActividadDeSalidas, type ActividadDeSalidas } from '@/lib/data/tournaments/actividad-de-salidas'
import { useTarjetasDeGrupo } from '../../scoring/hooks/useTarjetasDeGrupo'
import { useCambiarAnotador, type UseCambiarAnotadorReturn } from '../../scoring/hooks/useCambiarAnotador'
import { useGolpesTardios, type GolpesTardiosState } from './useGolpesTardios'
import { armarSalidas, type SalidaDeLaTorre } from './salidas-de-la-torre'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { EnvioTardio } from '@/lib/data/tournaments/golpes-tardios'

/** Cada cuánto se relee con la pestaña visible: una salida «Sin anotar» aparece a lo más 30 s tarde. */
export const INTERVALO_TORRE_DE_CONTROL_MS = 30_000

export type LecturaDeLaTorre =
  | { estado: 'cargando' }
  | { estado: 'error' }
  | { estado: 'listo'; salidas: SalidaDeLaTorre[]; copa: CopaEnVivo | null }

export interface UseTorreDeControlReturn {
  lectura: LecturaDeLaTorre
  reintentar: () => void
  /** El organizador (para saber si él anota una tarjeta). */
  userId: string | null
  cambio: UseCambiarAnotadorReturn
  tardios: GolpesTardiosState
  /** El envío tardío de la hoja abierta (al día con la lista: tras resolver con pendientes, el releído). */
  envioAbierto: EnvioTardio | null
  abrirTardios: (envio: EnvioTardio) => void
  cerrarTardios: () => void
}

export function useTorreDeControl({ slug, tournamentId, activo }: { slug: string; tournamentId: string; activo: boolean }): UseTorreDeControlReturn {
  const grupos = useTarjetasDeGrupo(activo ? tournamentId : null)
  const supabase = useMemo(() => createClient(), [])
  const [claveTardios, setClaveTardios] = useState<string | null>(null)
  const tardios = useGolpesTardios({ supabase, tournamentId, activo, hojaAbierta: claveTardios != null })
  const [actividad, setActividad] = useState<ActividadDeSalidas | null>(null)
  const [fallaActividad, setFallaActividad] = useState(false)
  const [live, setLive] = useState<TorneoEnVivo | null>(null)
  const primera = useRef(true)

  // Refs: el sondeo no reinicia su ciclo cuando cambian estas funciones.
  const refrescarGrupos = useRef(grupos.refrescar)
  const recargarTardios = useRef(tardios.recargar)
  useEffect(() => {
    refrescarGrupos.current = grupos.refrescar
    recargarTardios.current = tardios.recargar
  }, [grupos.refrescar, tardios.recargar])

  const { pollNow } = useLivePoll(async () => {
    // La primera vuelta ya la leen los hooks al montarse; desde la segunda se refrescan sin tapar la lista.
    if (!primera.current) {
      refrescarGrupos.current()
      void recargarTardios.current()
    }
    primera.current = false
    const [a, l] = await Promise.all([pedirActividadDeSalidas(slug), loadTorneoEnVivo(slug)])
    if (a.estado === 'ok') {
      setActividad(a.actividad)
      setFallaActividad(false)
    } else {
      setFallaActividad(true)
    }
    if (l.status === 'ok') setLive(l.data)
  }, { intervalMs: INTERVALO_TORRE_DE_CONTROL_MS, enabled: activo })

  const listos = grupos.lectura.estado === 'listo' ? grupos.lectura : null
  const cambio = useCambiarAnotador({
    tarjetas: listos?.tarjetas ?? [],
    userId: listos?.userId ?? null,
    onCambiado: grupos.aplicarAnotador,
    onDesactualizado: grupos.refrescar,
  })

  const lectura = useMemo<LecturaDeLaTorre>(() => {
    if (listos && actividad) {
      const salidas = armarSalidas({
        tarjetas: listos.tarjetas, actividad, copa: live?.copa ?? null, equipos: live?.teams ?? [], envios: tardios.envios,
      })
      return { estado: 'listo', salidas, copa: live?.copa ?? null }
    }
    // Error solo si no hay nada bueno que mostrar: un fallo después de una lectura buena conserva la lista.
    if (grupos.lectura.estado === 'error' || (fallaActividad && !actividad)) return { estado: 'error' }
    return { estado: 'cargando' }
  }, [listos, actividad, live, tardios.envios, grupos.lectura.estado, fallaActividad])

  const reintentar = useCallback(() => {
    if (grupos.lectura.estado === 'error') grupos.reintentar()
    setFallaActividad(false)
    void pollNow()
  }, [grupos, pollNow])

  const envioAbierto = claveTardios ? tardios.envios.find((e) => e.clave === claveTardios) ?? null : null
  // El envío de la hoja ya no está (lo resolvió otra pestaña): se suelta, para que no reaparezca solo si llega otro
  // envío del mismo teléfono a la misma tarjeta (misma clave) ni siga el sondeo de la hoja.
  const envioPerdido = claveTardios != null && envioAbierto == null && !tardios.cargando
  // Ajuste de estado durante el render (patrón de React para estado derivado; no un efecto en cascada).
  if (envioPerdido) setClaveTardios(null)
  const abrirTardios = useCallback((envio: EnvioTardio) => setClaveTardios(envio.clave), [])
  const cerrarTardios = useCallback(() => setClaveTardios(null), [])

  return { lectura, reintentar, userId: listos?.userId ?? null, cambio, tardios, envioAbierto, abrirTardios, cerrarTardios }
}
