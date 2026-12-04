// hooks/useGolpesTardios.ts
//
// Hoyos que llegaron tarde (anotador desactivado) en el panel del organizador: lee los envíos del torneo y los
// resuelve (usar / descartar). Datos: src/lib/data/tournaments/golpes-tardios.ts. Vista: HoyosTardiosSheet.
//
// · `activo` false (torneo sin empezar o sin sesión de organizador) no lee.
// · Un solo resolver a la vez: un segundo toque mientras el primero viaja no sale (en cancha el doble toque es común).
// · Tras resolver (bien o con un rechazo que cambia lo que hay) se relee: la lista es la del servidor. Si quedaron hoyos
//   dados sin usar (`omitidos`), el envío sigue en la lista con esos hoyos (misma `clave`): la hoja abierta se
//   actualiza buscándolo por clave.
// · Una lectura vieja que vuelve tarde no pisa a una más nueva.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  leerGolpesTardios,
  resolverGolpesTardios,
  type EnvioTardio,
  type ResultadoDeResolver,
} from '@/lib/data/tournaments/golpes-tardios'

interface Props {
  supabase: Pick<SupabaseClient, 'rpc'>
  tournamentId: string | null
  activo: boolean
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

export function useGolpesTardios({ supabase, tournamentId, activo }: Props): GolpesTardiosState {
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

  const resolver = useCallback(async (envio: EnvioTardio, usar: boolean): Promise<ResultadoDeResolver> => {
    if (enVuelo.current) return OCUPADO
    enVuelo.current = true
    setResolviendo(envio.clave)
    try {
      const r = await resolverGolpesTardios(supabase, envio, usar)
      // Resuelto, o rechazado por algo que cambió en la tarjeta: la lista se relee del servidor. Sin señal o sin
      // sesión no hay nada nuevo que leer.
      if (r.estado === 'ok' || (r.motivo !== 'sin_respuesta' && r.motivo !== 'sin_sesion')) {
        if (r.estado === 'ok' && r.omitidos.length === 0 && montado.current) setEnvios(prev => prev.filter(e => e.clave !== envio.clave))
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
