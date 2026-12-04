'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { isMatchPlayFormat } from '@/golf/formats'
import { fetchRondaDelCodigo, fetchTarjetasDeMiSalida, fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'
import {
  guardarSalidaDeCopa, leerSalidaDeCopa, olvidarSalidaDeCopa, type SalidaDeCopaLocal, type TarjetaDeLaSalidaLocal,
} from '@/lib/ronda/salida-de-copa-local'

/** Qué scorer abre `/ronda-libre/<codigo>/score-grupo`. */
export type SalidaDelScorer =
  | { modo: 'resolviendo' }
  /** El scorer de una tarjeta, el de siempre (también `?clasico=1` y cualquier duda). */
  | { modo: 'clasico' }
  /** Match play de una copa: todas las tarjetas que este teléfono anota en la salida, en orden de salida. */
  | { modo: 'copa'; slug: string; tarjetas: TarjetaDeLaSalidaLocal[] }

type Resolucion = { modo: 'clasico' } | { modo: 'sin_servidor' } | { modo: 'copa'; salida: Omit<SalidaDeCopaLocal, 'v'> }

type Cliente = ReturnType<typeof createClient>

/**
 * ¿El código es la tarjeta de un match de copa (`destinoDeLaTarjetaEnLaCopa` + match play) que este usuario anota? Si
 * sí, las tarjetas de su salida (`fetchTarjetasDeMiSalida`). Sin servidor o con un error: `sin_servidor` (decide la
 * copia local); nunca lanza.
 */
export async function resolverSalidaDeCopa(supabase: Cliente, codigo: string): Promise<Resolucion> {
  try {
    const sesion = await sesionDelScorer(supabase)
    if (sesion.estado === 'sin_conexion') return { modo: 'sin_servidor' }
    if (sesion.estado === 'sin_sesion') return { modo: 'clasico' }
    const ronda = await conTimeout(fetchRondaDelCodigo(supabase, codigo), PLAZO_CARGA_SCORER_MS)
    if (!ronda || !isMatchPlayFormat(ronda.formato)) return { modo: 'clasico' }
    const torneo = await conTimeout(fetchTorneoDeLaTarjeta(supabase, ronda.id), PLAZO_CARGA_SCORER_MS)
    if (!torneo || !destinoDeLaTarjetaEnLaCopa(torneo)) return { modo: 'clasico' }
    const tarjetas = await conTimeout(fetchTarjetasDeMiSalida(supabase, sesion.userId, ronda.id), PLAZO_CARGA_SCORER_MS)
    if (!tarjetas.some(t => t.codigo === codigo)) return { modo: 'clasico' }
    return { modo: 'copa', salida: { userId: sesion.userId, slug: torneo.slug, tarjetas: tarjetas.map(t => ({ codigo: t.codigo, grupo: t.grupo })) } }
  } catch {
    return { modo: 'sin_servidor' }
  }
}

/**
 * La salida del scorer de `codigo`. Con una copia local de la salida, abre al tiro con ella (sin señal, las dos
 * tarjetas) y el servidor la confirma o la corrige. Sin copia: espera al servidor; sin servidor, el scorer de siempre.
 * `clasico` (`?clasico=1`): el scorer de una tarjeta, sin preguntar nada.
 */
export function useSalidaDeCopa(codigo: string, clasico: boolean): SalidaDelScorer {
  const [salida, setSalida] = useState<SalidaDelScorer>(() => (clasico ? { modo: 'clasico' } : { modo: 'resolviendo' }))
  useEffect(() => {
    if (clasico) { setSalida({ modo: 'clasico' }); return }
    let vigente = true
    const local = leerSalidaDeCopa(codigo, null)
    const deLaCopia: SalidaDelScorer | null = local ? { modo: 'copa', slug: local.slug, tarjetas: local.tarjetas } : null
    if (deLaCopia) setSalida(deLaCopia)
    void resolverSalidaDeCopa(createClient(), codigo).then(r => {
      if (!vigente) return
      if (r.modo === 'copa') {
        guardarSalidaDeCopa(r.salida)
        setSalida({ modo: 'copa', slug: r.salida.slug, tarjetas: r.salida.tarjetas })
      } else if (r.modo === 'clasico') {
        olvidarSalidaDeCopa(codigo)
        setSalida({ modo: 'clasico' })
      } else {
        setSalida(prev => (prev.modo === 'resolviendo' ? deLaCopia ?? { modo: 'clasico' } : prev))
      }
    })
    return () => { vigente = false }
  }, [codigo, clasico])
  return salida
}
