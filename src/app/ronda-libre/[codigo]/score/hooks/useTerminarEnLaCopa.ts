'use client'

/**
 * La tarjeta de un match de copa en el scorer individual (LB-I, decisión de Juanjo 01-dic): al terminar (Finalizar ya
 * confirmó el guardado: `roundDone`), quien anota va a su match en el en vivo de la copa, no a «Ronda terminada».
 *
 * `terminada` = la ronda quedó CERRADA (`cierreConfirmado` de `useFinalizeRonda`), no solo «Ronda terminada» en
 * pantalla: sin hoyos, o con el rival todavía jugando, se queda en `FinishedRoundView` (Fable LB-I P2-1).
 *
 * El torneo se lee una vez al cargar la ronda (`fetchTorneoDeLaTarjeta`, con plazo), para no ir a la red justo al
 * cerrar. Si esa lectura falló, se reintenta UNA vez al terminar. Lo que no se sabe nunca se toma como copa: se muestra
 * la pantalla de siempre (`FinishedRoundView`), jamás una pantalla en blanco ni una espera sin fin (todo con plazo,
 * incluida la navegación: si en `PLAZO_ABRIR_LA_COPA_MS` no salió de acá, `FinishedRoundView`).
 */

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { tengoTarjetaPorGuardar } from '@/lib/data/ronda-libre-finalizar'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { destinoDeLaTarjetaEnLaCopa } from '@/lib/torneo/match-en-la-copa'
import type { TarjetaDeTorneo } from '@/golf/ronda-libre/permisos'

/**
 * Lo que el scorer sabe de la copa de su tarjeta. `destino` null = no es de una copa; `deTorneo` = la tarjeta es de un
 * torneo, copa o no (entonces «Descartar ronda» no se ofrece: LB-38).
 */
export type CopaDeLaTarjeta =
  | { estado: 'leyendo' }
  | { estado: 'listo'; destino: string | null; deTorneo: boolean }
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

/** `CopaDeLaTarjeta` como la pide `puedeDescartarRonda`. */
export function tarjetaDeLaCopa(copa: CopaDeLaTarjeta): TarjetaDeTorneo {
  if (copa.estado !== 'listo') return 'no_se_sabe'
  return copa.deTorneo ? 'de_torneo' : 'suelta'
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
    const torneo = await conTimeout(fetchTorneoDeLaTarjeta(createClient(), rondaId), PLAZO_CARGA_SCORER_MS)
    return { estado: 'listo', destino: destinoDeLaTarjetaEnLaCopa(torneo, codigo), deTorneo: torneo !== null }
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
     * Si la tarjeta es de un torneo, para `puedeDescartarRonda`. En vuelo o con la lectura fallida no se sabe y
     * «Descartar ronda» no se ofrece; sin señal el descarte tampoco llegaría, y al recargar se lee de nuevo.
     */
    tarjeta: tarjetaDeLaCopa(copa),
  }
}
