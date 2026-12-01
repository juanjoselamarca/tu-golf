'use client'

/**
 * La tarjeta de un match de copa en el scorer individual (LB-I, decisión de Juanjo 01-dic): al terminar (Finalizar ya
 * confirmó el guardado: `roundDone`), quien anota va a su match en el en vivo de la copa, no a «Ronda terminada».
 *
 * El torneo se lee una vez al cargar la ronda (`fetchTorneoDeLaTarjeta`, con plazo), para no ir a la red justo al
 * cerrar. Si esa lectura falló, se reintenta UNA vez al terminar. Lo que no se sabe nunca se toma como copa: se muestra
 * la pantalla de siempre (`FinishedRoundView`), jamás una pantalla en blanco ni una espera sin fin (todo con plazo).
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'

/** Lo que el scorer sabe de la copa de su tarjeta. `destino` null = no es de una copa. */
export type CopaDeLaTarjeta =
  | { estado: 'leyendo' }
  | { estado: 'listo'; destino: string | null }
  | { estado: 'no_se_sabe' }

/**
 * Qué muestra el scorer al terminar: `copa` (navega a su match), `esperar` (la lectura del torneo está en vuelo y
 * termina con plazo) o `resumen` (la pantalla de siempre). Sin terminar, siempre `resumen` (no cambia nada).
 */
export function pantallaAlTerminar(terminada: boolean, copa: CopaDeLaTarjeta): { tipo: 'copa'; a: string } | { tipo: 'esperar' } | { tipo: 'resumen' } {
  if (!terminada) return { tipo: 'resumen' }
  if (copa.estado === 'leyendo') return { tipo: 'esperar' }
  if (copa.estado === 'listo' && copa.destino) return { tipo: 'copa', a: copa.destino }
  return { tipo: 'resumen' }
}

async function leerDestino(rondaId: string): Promise<CopaDeLaTarjeta> {
  try {
    const torneo = await conTimeout(fetchTorneoDeLaTarjeta(createClient(), rondaId), PLAZO_CARGA_SCORER_MS)
    return { estado: 'listo', destino: destinoDeLaTarjetaEnLaCopa(torneo) }
  } catch {
    return { estado: 'no_se_sabe' }
  }
}

export function useTerminarEnLaCopa({ rondaId, terminada }: { rondaId: string | null; terminada: boolean }) {
  const router = useRouter()
  /** Cada lectura por su clave: `<ronda>#1` al cargar y `<ronda>#2`, el único reintento, al terminar. */
  const [lecturas, setLecturas] = useState<Record<string, CopaDeLaTarjeta>>({})
  const primera = rondaId ? lecturas[`${rondaId}#1`] : undefined
  // La lectura al cargar falló (sin señal en el hoyo 1): una segunda oportunidad al terminar, ya con el guardado hecho.
  const clave = !rondaId ? null : terminada && primera?.estado === 'no_se_sabe' ? `${rondaId}#2` : `${rondaId}#1`
  useEffect(() => {
    if (!clave || !rondaId || lecturas[clave]) return
    let vigente = true
    void leerDestino(rondaId).then(c => { if (vigente) setLecturas(l => ({ ...l, [clave]: c })) })
    return () => { vigente = false }
    // Solo cambia la clave: una lectura ya hecha no se repite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, rondaId])
  const copa: CopaDeLaTarjeta = (clave && lecturas[clave]) || { estado: 'leyendo' }

  const pantalla = pantallaAlTerminar(terminada, copa)
  const destino = pantalla.tipo === 'copa' ? pantalla.a : null
  useEffect(() => {
    if (destino) router.replace(destino)
  }, [destino, router])

  return {
    pantalla: pantalla.tipo,
    /** Su match en la copa, si ya se sabe (la ronda cerrada por otro mientras se anotaba también va ahí). */
    destinoEnLaCopa: copa.estado === 'listo' ? copa.destino : null,
  }
}
