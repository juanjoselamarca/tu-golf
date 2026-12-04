// hooks/useGolpesTardios.ts
//
// Hoyos que llegaron tarde (anotador desactivado) en el panel del organizador: lee los envíos del torneo y los
// resuelve (usar / descartar). Datos: src/lib/data/tournaments/golpes-tardios.ts. Vista: HoyosTardiosSheet.
//
// · `activo` false (torneo sin empezar o sin sesión de organizador) no lee.
// · Un solo resolver a la vez: un segundo toque mientras el primero viaja no sale (en cancha el doble toque es común).
// · Tras resolver (bien o con un rechazo que cambia lo que hay) se relee: la lista es la del servidor. Si quedaron hoyos
//   dados o cambiados sin usar (`omitidos`, `cambiados`), el envío sigue en la lista con esos hoyos (misma `clave`): la hoja abierta se
//   actualiza buscándolo por clave.
// · Una lectura vieja que vuelve tarde no pisa a una más nueva.
// · Con la hoja abierta (`hojaAbierta`) se relee al abrirla y cada `INTERVALO_SONDEO_TARDIOS_MS` mientras siga abierta
//   (sondeo, nunca Realtime: regla del proyecto desde el incidente de Leones), solo con la pestaña visible, sin solaparse
//   y nunca mientras se resuelve. Así «Ahora» es lo de la tarjeta, y lo que se manda como visto también; si igual
//   cambió entre la lectura y «Usar», la RPC no lo pisa (`cambiados`) y la hoja lo avisa.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  leerGolpesTardios,
  resolverGolpesTardios,
  type EnvioTardio,
  type ResultadoDeResolver,
} from '@/lib/data/tournaments/golpes-tardios'

/** Cada cuánto se relee con la hoja abierta: el anotador vigente puede estar anotando el mismo hoyo. */
export const INTERVALO_SONDEO_TARDIOS_MS = 10_000

interface Props {
  supabase: Pick<SupabaseClient, 'rpc'>
  tournamentId: string | null
  activo: boolean
  /** La hoja «Hoyos que llegaron tarde» está abierta: se relee al abrir y con sondeo. */
  hojaAbierta?: boolean
}

export interface GolpesTardiosState {
  envios: EnvioTardio[]
  cargando: boolean
  /** Copy listo para mostrar si la última lectura falló (los envíos anteriores se conservan). */
  error: string | null
  /** Clave del envío que se está resolviendo (null = ninguno). */
  resolviendo: string | null
  recargar: () => Promise<void>
  resolver: (envio: EnvioTardio, usar: boolean) => Promise<ResultadoDeResolver>
}

const OCUPADO: ResultadoDeResolver = { estado: 'error', motivo: 'sin_respuesta', mensaje: 'Espera: ya se está guardando.' }

export function useGolpesTardios({ supabase, tournamentId, activo, hojaAbierta = false }: Props): GolpesTardiosState {
  const [envios, setEnvios] = useState<EnvioTardio[]>([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resolviendo, setResolviendo] = useState<string | null>(null)
  const ultimaLectura = useRef(0)
  const enVuelo = useRef(false)
  const montado = useRef(true)

  useEffect(() => {
    montado.current = true
    return () => { montado.current = false }
  }, [])

  const recargar = useCallback(async () => {
    if (!activo || !tournamentId) return
    const n = ++ultimaLectura.current
    setCargando(true)
    const r = await leerGolpesTardios(supabase, tournamentId)
    if (!montado.current || n !== ultimaLectura.current) return
    setCargando(false)
    if (r.estado === 'ok') {
      setEnvios(r.envios)
      setError(null)
    } else {
      setError(r.mensaje)
    }
  }, [supabase, tournamentId, activo])

  useEffect(() => {
    if (!activo || !tournamentId) {
      ultimaLectura.current++
      setEnvios([])
      setError(null)
      setCargando(false)
      return
    }
    void recargar()
  }, [activo, tournamentId, recargar])

  // Hoja abierta: relee al abrir y cada INTERVALO_SONDEO_TARDIOS_MS. No se solapa con otra lectura del sondeo ni corre
  // mientras se resuelve (tras resolver ya se relee).
  const sondeando = useRef(false)
  useEffect(() => {
    if (!hojaAbierta || !activo || !tournamentId) return
    const leer = async () => {
      if (sondeando.current || enVuelo.current) return
      if (typeof document !== 'undefined' && document.hidden) return
      sondeando.current = true
      try { await recargar() } finally { sondeando.current = false }
    }
    void leer()
    const id = setInterval(() => { void leer() }, INTERVALO_SONDEO_TARDIOS_MS)
    return () => clearInterval(id)
  }, [hojaAbierta, activo, tournamentId, recargar])

  const resolver = useCallback(async (envio: EnvioTardio, usar: boolean): Promise<ResultadoDeResolver> => {
    if (enVuelo.current) return OCUPADO
    enVuelo.current = true
    setResolviendo(envio.clave)
    try {
      const r = await resolverGolpesTardios(supabase, envio, usar)
      // Resuelto, o rechazado por algo que cambió en la tarjeta: la lista se relee del servidor. Sin señal o sin
      // sesión no hay nada nuevo que leer.
      if (r.estado === 'ok' || (r.motivo !== 'sin_respuesta' && r.motivo !== 'sin_sesion')) {
        const quedanPendientes = r.estado === 'ok' && (r.omitidos.length > 0 || r.cambiados.length > 0)
        if (r.estado === 'ok' && !quedanPendientes && montado.current) setEnvios(prev => prev.filter(e => e.clave !== envio.clave))
        await recargar()
      }
      return r
    } finally {
      enVuelo.current = false
      if (montado.current) setResolviendo(null)
    }
  }, [supabase, recargar])

  return { envios, cargando, error, resolviendo, recargar, resolver }
}
