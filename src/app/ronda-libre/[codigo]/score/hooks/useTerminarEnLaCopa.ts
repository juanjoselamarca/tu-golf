'use client'

/**
 * La tarjeta de un match de copa en el scorer individual (LB-I, decisión de Juanjo 01-dic): al terminar (Finalizar ya
 * confirmó el guardado: `roundDone`), quien anota va a su match en el en vivo de la copa, no a «Ronda terminada».
 *
 * `terminada` = la ronda quedó CERRADA (`cierreConfirmado` de `useFinalizeRonda`), no solo «Ronda terminada» en
 * pantalla: sin hoyos, o con el rival todavía jugando, se queda en `FinishedRoundView` (Fable LB-I P2-1).
 *
 * El torneo se lee una vez al cargar la ronda (`fetchTorneoDeLaTarjetaDelScorer`, con plazo), para no ir a la red justo al
 * cerrar. Si esa lectura falló, se reintenta UNA vez al terminar. Lo que no se sabe nunca se toma como copa: se muestra
 * la pantalla de siempre (`FinishedRoundView`), jamás una pantalla en blanco ni una espera sin fin (todo con plazo,
 * incluida la navegación: si en `PLAZO_ABRIR_LA_COPA_MS` no salió de acá, `FinishedRoundView`).
 */

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { cruceDeLlavePorConfirmar, fetchTorneoDeLaTarjetaDelScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { tengoTarjetaPorGuardar } from '@/lib/data/ronda-libre-finalizar'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'

/**
 * Lo que el scorer sabe de la copa de su tarjeta. `destino` null = no es de una copa. `esCruceDeLlave`: la tarjeta es
 * la de un cruce de una llave (`fetchTorneoDeLaTarjetaDelScorer`).
 */
export type CopaDeLaTarjeta =
  | { estado: 'leyendo' }
  | { estado: 'listo'; destino: string | null; esCruceDeLlave?: boolean | null }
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

/** Si la navegación a la copa no sacó al scorer de acá en este plazo, se muestra «Ronda terminada» (Fable P2-2). */
export const PLAZO_ABRIR_LA_COPA_MS = 8000

/**
 * Adónde va la tarjeta cuya ronda está cerrada (reabrir /score, o la cerró otro mientras se anotaba): su match en la
 * copa (`destinoEnLaCopa`), salvo que quien anota tenga su tarjeta fuera del historial (`tengoTarjetaPorGuardar`;
 * lectura fallida = ofrecerla): entonces la ronda, el único lugar donde la guarda (Fable LB-I P1-1).
 */
export async function destinoDeLaRondaCerrada(
  codigo: string,
  destinoEnLaCopa: string | null,
  ronda: Parameters<typeof tengoTarjetaPorGuardar>[1] | null,
  userId: string | null | undefined,
): Promise<string> {
  const laRonda = `/ronda-libre/${codigo}`
  // Sin la ronda no se sabe si hay tarjeta por guardar: a la ronda (Fable LB-I P2-1).
  if (!destinoEnLaCopa || !ronda) return laRonda
  const porGuardar = await conTimeout(tengoTarjetaPorGuardar(createClient(), ronda, userId), PLAZO_CARGA_SCORER_MS).catch(() => true)
  return porGuardar ? laRonda : destinoEnLaCopa
}

async function leerDestino(rondaId: string, codigo: string): Promise<CopaDeLaTarjeta> {
  try {
    // Cada lectura con su plazo (la del torneo y la del cruce de la llave).
    const cliente = createClient()
    const torneo = await fetchTorneoDeLaTarjetaDelScorer(cliente, rondaId, leer => conTimeout(leer(cliente), PLAZO_CARGA_SCORER_MS))
    // La lectura del cruce que falló deja el torneo sin el campo: «no se sabe» (null), nunca «no es» (Fable v2 P2-1).
    const esCruceDeLlave = cruceDeLlavePorConfirmar(torneo) ? null : torneo?.esCruceDeLlave === true
    return { estado: 'listo', destino: destinoDeLaTarjetaEnLaCopa(torneo, codigo), esCruceDeLlave }
  } catch {
    return { estado: 'no_se_sabe' }
  }
}

export function useTerminarEnLaCopa({ rondaId, codigo, terminada }: { rondaId: string | null; codigo: string; terminada: boolean }) {
  const router = useRouter()
  /** Cada lectura por su clave: `<ronda>#1` al cargar y `<ronda>#2`, el único reintento, al terminar. */
  const [lecturas, setLecturas] = useState<Record<string, CopaDeLaTarjeta>>({})
  const primera = rondaId ? lecturas[`${rondaId}#1`] : undefined
  // La lectura al cargar falló (sin señal en el hoyo 1): una segunda oportunidad al terminar, ya con el guardado hecho.
  const clave = !rondaId ? null : terminada && primera?.estado === 'no_se_sabe' ? `${rondaId}#2` : `${rondaId}#1`
  useEffect(() => {
    if (!clave || !rondaId || lecturas[clave]) return
    let vigente = true
    void leerDestino(rondaId, codigo).then(c => { if (vigente) setLecturas(l => ({ ...l, [clave]: c })) })
    return () => { vigente = false }
    // Solo cambia la clave: una lectura ya hecha no se repite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, rondaId, codigo])
  const copa: CopaDeLaTarjeta = (clave && lecturas[clave]) || { estado: 'leyendo' }
  // Finalizar no sabe si es un cruce (la lectura al cargar falló o sigue en vuelo): relee UNA vez con plazo. Lo que lee
  // queda como la lectura al cargar (la hoja y el cierre leen lo mismo); si tampoco se sabe, null.
  const releerCruceDeLlave = async (): Promise<boolean | null> => {
    if (!rondaId) return null
    const leida = await leerDestino(rondaId, codigo)
    if (leida.estado !== 'listo') return null
    setLecturas(l => ({ ...l, [`${rondaId}#1`]: leida }))
    return leida.esCruceDeLlave ?? null
  }

  const calculada = pantallaAlTerminar(terminada, copa)
  const destino = calculada.tipo === 'copa' ? calculada.a : null
  // La navegación no llegó (sin señal, servidor lento): pasado el plazo, «Ronda terminada» en vez de esperar.
  const [vencida, setVencida] = useState<string | null>(null)
  const navegado = useRef<string | null>(null)
  useEffect(() => {
    if (!destino || navegado.current === destino) return
    navegado.current = destino
    router.replace(destino)
    const plazo = setTimeout(() => setVencida(destino), PLAZO_ABRIR_LA_COPA_MS)
    return () => clearTimeout(plazo)
  }, [destino, router])
  const pantalla = destino && vencida === destino ? { tipo: 'resumen' as const } : calculada

  return {
    pantalla: pantalla.tipo,
    /** Su match en la copa, si ya se sabe (la ronda cerrada por otro mientras se anotaba también va ahí). */
    destinoEnLaCopa: copa.estado === 'listo' ? copa.destino : null,
    /**
     * La tarjeta es la de un cruce de llave, según la lectura AL CARGAR (la misma para la hoja y para el cierre: lo que
     * muestra es lo que guarda). null = no se sabe (sin leer todavía, o falló): «no pude preguntar» nunca es «no es
     * llave»; Finalizar relee (`releerCruceDeLlave`) y, si sigue sin saberse, no cierra un match sin terminar.
     */
    esCruceDeLlave: primera?.estado === 'listo' ? (primera.esCruceDeLlave ?? null) : null,
    releerCruceDeLlave,
  }
}
