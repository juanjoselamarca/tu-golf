// hooks/useTorreDeControl.ts
//
// La «torre de control» del organizador (pestaña En juego, diseño v26 EnJuego.png): cómo va cada salida, quién anota,
// qué salida lleva rato sin anotar y qué hoyos llegaron tarde. Vista: components/TorreDeControl.tsx.
//
// Fuentes (ninguna recalcula golf acá):
//   · las tarjetas de grupo y su anotador          → `useTarjetasDeGrupo` (la misma lista que el panel de scoring)
//   · hoyos jugados y último guardado (hora servidor) → `pedirActividadDeSalidas` (ruta del organizador)
//   · marcador y matches de la copa, neto de parejas → `/neto` (`loadTorneoNeto`: el mismo armado del en vivo, compartido
//     en el servidor cada 10 s, con neto porque el organizador tiene sesión). NO el `/live` público: si el torneo
//     esconde el hándicap, ese no trae la copa, y sin ella un match decidido 4&3 no se distingue de una tarjeta caída.
//   · hoyos que llegaron tarde                     → `useGolpesTardios`
// Refresco: sondeo cada `INTERVALO_TORRE_DE_CONTROL_MS` con la pestaña visible (`useLivePoll`: nunca dos a la vez, nada
// en segundo plano; nunca Realtime, incidente Leones 04-oct). Un fallo después de una lectura buena conserva la lista,
// pero la marca `desactualizado` (la vista lo dice con la hora de esos datos): una lista congelada sin aviso escondería
// justo la alerta que el comité vino a buscar.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoNeto } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { pedirActividadDeSalidas, type ActividadDeSalidas } from '@/lib/data/tournaments/actividad-de-salidas'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { isMatchPlayFormat } from '@/golf/formats'
import { useTarjetasDeGrupo } from '../../scoring/hooks/useTarjetasDeGrupo'
import { useCambiarAnotador, type UseCambiarAnotadorReturn } from '../../scoring/hooks/useCambiarAnotador'
import { useGolpesTardios, type GolpesTardiosState } from './useGolpesTardios'
import { armarSalidas, type SalidaDeLaTorre } from './salidas-de-la-torre'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { EnvioTardio } from '@/lib/data/tournaments/golpes-tardios'

/** Cada cuánto se relee con la pestaña visible: una salida «Sin anotar» aparece a lo más 30 s tarde. */
export const INTERVALO_TORRE_DE_CONTROL_MS = 30_000

/** Pasado esto desde la última lectura buena (tres vueltas del sondeo), la lista está desactualizada aunque no haya error. */
export const ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS = 90_000
/** Cada cuánto se mira la antigüedad de la lista con la pestaña visible. */
const RELOJ_DE_ANTIGUEDAD_MS = 15_000

export type LecturaDeLaTorre =
  | { estado: 'cargando' }
  | { estado: 'error' }
  | {
    estado: 'listo'
    salidas: SalidaDeLaTorre[]
    copa: CopaEnVivo | null
    /**
     * La última lectura falló (la actividad, o `/neto` si hay match play) o es más vieja que
     * `ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS`: lo que se ve puede no estar al día.
     */
    desactualizado: boolean
    /** Desactualizado solo porque falló `/neto`: las salidas están al día, los resultados de los matches no. */
    soloFaltanResultados: boolean
    /** «14:05»: la hora (de Chile, reloj del servidor) de los datos que se ven. */
    horaDeLosDatos: string | null
  }

export interface UseTorreDeControlReturn {
  lectura: LecturaDeLaTorre
  reintentar: () => Promise<void>
  /** «Reintentar» está releyendo: el botón lo muestra y no se vuelve a tocar. */
  reintentando: boolean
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
  const grupos = useTarjetasDeGrupo(activo ? tournamentId : null, slug)
  const supabase = useMemo(() => createClient(), [])
  const [claveTardios, setClaveTardios] = useState<string | null>(null)
  const tardios = useGolpesTardios({ supabase, tournamentId, activo, hojaAbierta: claveTardios != null })
  const [actividad, setActividad] = useState<ActividadDeSalidas | null>(null)
  /** Cuándo llegó (reloj de este teléfono) la última lectura buena: solo para medir su antigüedad. */
  const [recibidaEn, setRecibidaEn] = useState<number | null>(null)
  const [reloj, setReloj] = useState(0)
  /** Cuándo volvió la pestaña a estar visible (o el teléfono despertó): la antigüedad se cuenta desde ahí. */
  const [volvioEn, setVolvioEn] = useState<number | null>(null)
  const [fallaActividad, setFallaActividad] = useState(false)
  const [live, setLive] = useState<TorneoEnVivo | null>(null)
  /** La última lectura de `/neto` no fue buena (nunca respondió o dejó de responder). */
  const [fallaLive, setFallaLive] = useState(false)
  const primera = useRef(true)
  const [reintentando, setReintentando] = useState(false)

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
    const [a, l] = await Promise.all([pedirActividadDeSalidas(slug), loadTorneoNeto(slug)])
    if (a.estado === 'ok') {
      setActividad(a.actividad)
      setRecibidaEn(Date.now())
      setFallaActividad(false)
    } else {
      setFallaActividad(true)
    }
    if (l.status === 'ok') setLive(l.data)
    setFallaLive(l.status !== 'ok')
  }, { intervalMs: INTERVALO_TORRE_DE_CONTROL_MS, enabled: activo })

  // La antigüedad se mira solo con la pestaña visible. Al volver de segundo plano (o de la pantalla bloqueada) el sondeo
  // relee enseguida, pero el reloj puede disparar antes de que esa lectura llegue: por eso la antigüedad se cuenta
  // desde lo más reciente entre la última lectura buena y la vuelta (`volvioEn`). Si esa lectura falla, el aviso sale
  // por `fallaActividad`; si demora más que `ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS`, por antigüedad.
  // La vuelta se detecta por `visibilitychange` o, si el reloj la ve primero, por haber estado oculta o por un salto
  // de más de dos vueltas del reloj (el teléfono suspendido sin evento).
  useEffect(() => {
    if (!activo) return
    let oculta = false
    let ultimaMirada = Date.now()
    const marcarVuelta = () => { oculta = false; setVolvioEn(Date.now()) }
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'hidden') oculta = true
      else if (oculta) marcarVuelta()
    }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      const ahora = Date.now()
      if (oculta || ahora - ultimaMirada > 2 * RELOJ_DE_ANTIGUEDAD_MS) marcarVuelta()
      ultimaMirada = ahora
      setReloj(ahora)
    }, RELOJ_DE_ANTIGUEDAD_MS)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
    }
  }, [activo])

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
        tarjetas: listos.tarjetas, actividad, copa: live?.copa ?? null, liveLeido: live != null && !fallaLive, equipos: live?.teams ?? [], envios: tardios.envios,
      })
      const viejo = recibidaEn != null && reloj - Math.max(recibidaEn, volvioEn ?? 0) > ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS
      // Match play: sin `/neto` al día no se sabe si un match ya se decidió, y sus alertas se apagan (`armarSalidas`).
      // Apagadas en silencio esconderían una tarjeta caída: el aviso lo dice. Los demás formatos no lo necesitan.
      const usaLive = listos.tarjetas.some((t) => isMatchPlayFormat(t.formatoJuego))
      return {
        estado: 'listo', salidas, copa: live?.copa ?? null,
        desactualizado: fallaActividad || (usaLive && fallaLive) || viejo,
        // Las salidas sí están al día; lo único sin leer son los resultados de los matches: se dice eso, no «Sin conexión».
        soloFaltanResultados: usaLive && fallaLive && !fallaActividad && !viejo,
        horaDeLosDatos: horaDeSalidaEnChile(actividad.ahora),
      }
    }
    // Error solo si no hay nada bueno que mostrar: un fallo después de una lectura buena conserva la lista.
    if (grupos.lectura.estado === 'error' || (fallaActividad && !actividad)) return { estado: 'error' }
    return { estado: 'cargando' }
  }, [listos, actividad, live, tardios.envios, grupos.lectura.estado, fallaActividad, fallaLive, recibidaEn, volvioEn, reloj])

  const hayActividad = actividad != null
  const reintentar = useCallback(async () => {
    if (grupos.lectura.estado === 'error') grupos.reintentar()
    // Sin nada que mostrar, vuelve a «cargando»; con una lista vieja, el aviso sigue hasta que llegue una buena.
    if (!hayActividad) setFallaActividad(false)
    setReintentando(true)
    try {
      await pollNow()
    } finally {
      setReintentando(false)
    }
  }, [grupos, pollNow, hayActividad])

  const envioAbierto = claveTardios ? tardios.envios.find((e) => e.clave === claveTardios) ?? null : null
  // El envío de la hoja ya no está (lo resolvió otra pestaña): se suelta, para que no reaparezca solo si llega otro
  // envío del mismo teléfono a la misma tarjeta (misma clave) ni siga el sondeo de la hoja.
  const envioPerdido = claveTardios != null && envioAbierto == null && !tardios.cargando
  // Ajuste de estado durante el render (patrón de React para estado derivado; no un efecto en cascada).
  if (envioPerdido) setClaveTardios(null)
  const abrirTardios = useCallback((envio: EnvioTardio) => setClaveTardios(envio.clave), [])
  const cerrarTardios = useCallback(() => setClaveTardios(null), [])

  return { lectura, reintentar, reintentando, userId: listos?.userId ?? null, cambio, tardios, envioAbierto, abrirTardios, cerrarTardios }
}
