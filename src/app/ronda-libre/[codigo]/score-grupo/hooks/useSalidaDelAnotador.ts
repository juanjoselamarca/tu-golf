'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { fetchRondaDelCodigo, fetchTarjetasDeMiSalida, fetchTorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import {
  abreLaPantallaDeLaSalida, formatoConPantallaDeSalida, tipoDeSalidaDeLaTarjeta, type TipoDeSalida,
} from '@/lib/torneo/pantalla-de-la-salida'
import {
  guardarSalidaDeCopa, leerSalidaDeCopa, olvidarSalidaDeCopa, type SalidaDeCopaLocal, type TarjetaDeLaSalidaLocal,
} from '@/lib/ronda/salida-de-copa-local'

/** Qué scorer abre `/ronda-libre/<codigo>/score-grupo`. */
export type SalidaDelScorer =
  | { modo: 'resolviendo' }
  /** El scorer de una tarjeta, el de siempre (también `?clasico=1` y cualquier duda). */
  | { modo: 'clasico' }
  /**
   * La pantalla de la salida (`TipoDeSalida`): todas las tarjetas que este teléfono anota en la salida, en orden de
   * salida. `copa`: los matches de la copa; `parejas`: las parejas del scramble.
   */
  | { modo: 'salida'; tipo: TipoDeSalida; slug: string; tarjetas: TarjetaDeLaSalidaLocal[] }

/** `sin_servidor.userId`: la sesión se leyó (es de este usuario) pero el servidor no respondió. */
export type Resolucion =
  | { modo: 'clasico' }
  | { modo: 'sin_servidor'; userId?: string }
  | { modo: 'salida'; salida: Omit<SalidaDeCopaLocal, 'v'> }

type Cliente = ReturnType<typeof createClient>

/**
 * ¿El código es una tarjeta que se anota en la pantalla de su salida (`tipoDeSalidaDeLaTarjeta` +
 * `abreLaPantallaDeLaSalida`) y la anota este usuario? Si sí, las tarjetas de su salida (`fetchTarjetasDeMiSalida`).
 * Sin servidor o con un error: `sin_servidor` (decide la copia local); nunca lanza.
 */
export async function resolverSalidaDelAnotador(supabase: Cliente, codigo: string): Promise<Resolucion> {
  let userId: string | undefined
  try {
    const sesion = await sesionDelScorer(supabase)
    if (sesion.estado === 'sin_conexion') return { modo: 'sin_servidor' }
    if (sesion.estado === 'sin_sesion') return { modo: 'clasico' }
    userId = sesion.userId
    const ronda = await conTimeout(fetchRondaDelCodigo(supabase, codigo), PLAZO_CARGA_SCORER_MS)
    // Stroke play individual y el resto: sin leer el torneo (el scorer de siempre abre sin esperar más).
    if (!ronda || !formatoConPantallaDeSalida(ronda.formato)) return { modo: 'clasico' }
    const torneo = await conTimeout(fetchTorneoDeLaTarjeta(supabase, ronda.id), PLAZO_CARGA_SCORER_MS)
    const tipo = tipoDeSalidaDeLaTarjeta(ronda.formato, torneo)
    if (!torneo || !tipo) return { modo: 'clasico' }
    const tarjetas = await conTimeout(fetchTarjetasDeMiSalida(supabase, sesion.userId, ronda.id), PLAZO_CARGA_SCORER_MS)
    if (!tarjetas.some(t => t.codigo === codigo) || !abreLaPantallaDeLaSalida(tipo, tarjetas.length)) return { modo: 'clasico' }
    return { modo: 'salida', salida: { userId: sesion.userId, slug: torneo.slug, tipo, tarjetas: tarjetas.map(t => ({ codigo: t.codigo, grupo: t.grupo })) } }
  } catch {
    return { modo: 'sin_servidor', userId }
  }
}

/**
 * Las tarjetas de la pantalla tras volver a preguntar: las nuevas que este teléfono anota (le traspasaron el Match 4)
 * entran; ninguna sale (la que pasó a otro teléfono la avisa su propio motor: «Ahora la anota…»). Sin tarjetas nuevas
 * devuelve `actuales` tal cual (misma referencia: nada se repinta ni se remonta).
 */
export function unirTarjetas(
  actuales: readonly TarjetaDeLaSalidaLocal[], delServidor: readonly TarjetaDeLaSalidaLocal[],
): readonly TarjetaDeLaSalidaLocal[] {
  const ya = new Set(actuales.map(t => t.codigo))
  if (delServidor.every(t => ya.has(t.codigo))) return actuales
  const delSrv = new Set(delServidor.map(t => t.codigo))
  // Orden de salida del servidor; las que el servidor ya no nombra, al final.
  return [...delServidor, ...actuales.filter(t => !delSrv.has(t.codigo))]
}

/**
 * Lo que abre la pantalla con la respuesta del servidor. `inicial`: la primera pregunta del montaje (decide la vista);
 * después (volvió la señal o la pestaña) solo SUMA tarjetas a la pantalla de la salida, o pasa a ella una pantalla que
 * cayó al scorer de siempre por falta de servidor; nunca saca de la salida a quien ya anota en ella (a una salida de
 * parejas a la que le traspasaron una pareja, el servidor ya no le dice `salida`: igual se queda).
 * `copia`: la salida guardada en el teléfono con la que se abrió (o null).
 * `reintentar`: si vale la pena volver a preguntar al volver la señal o la pestaña.
 */
export function aplicarResolucion(
  prev: SalidaDelScorer, r: Resolucion, inicial: boolean, copia: SalidaDeCopaLocal | null,
): { salida: SalidaDelScorer; reintentar: boolean } {
  if (r.modo === 'salida') {
    const { slug, tipo } = r.salida
    // Al abrir manda el servidor (la copia pudo nombrar una tarjeta que ya no es de este teléfono); después, solo suma.
    if (prev.modo === 'salida' && !inicial) {
      const tarjetas = unirTarjetas(prev.tarjetas, r.salida.tarjetas)
      const igual = tarjetas === prev.tarjetas && prev.slug === slug && prev.tipo === tipo
      return { salida: igual ? prev : { modo: 'salida', tipo, slug, tarjetas: [...tarjetas] }, reintentar: true }
    }
    return { salida: { modo: 'salida', tipo, slug, tarjetas: r.salida.tarjetas }, reintentar: true }
  }
  if (r.modo === 'clasico') {
    if (inicial || prev.modo !== 'salida') return { salida: { modo: 'clasico' }, reintentar: false }
    return { salida: prev, reintentar: true }
  }
  // Sin servidor. La copia de OTRO usuario (la sesión se leyó y no es la suya) no se usa.
  const copiaAjena = !!(copia && r.userId && copia.userId !== r.userId)
  if (inicial && copiaAjena) return { salida: { modo: 'clasico' }, reintentar: true }
  if (prev.modo === 'resolviendo') {
    return { salida: copia ? desdeLaCopia(copia) : { modo: 'clasico' }, reintentar: true }
  }
  return { salida: prev, reintentar: true }
}

function desdeLaCopia(copia: SalidaDeCopaLocal): SalidaDelScorer {
  return { modo: 'salida', tipo: copia.tipo, slug: copia.slug, tarjetas: copia.tarjetas }
}

/**
 * La salida del scorer de `codigo`. Con una copia local de la salida, abre al tiro con ella (sin señal, las dos
 * tarjetas) y el servidor la confirma o la corrige. Sin copia: espera al servidor; sin servidor, el scorer de siempre.
 * Al volver la señal (`online`) o la pestaña (`visibilitychange`) vuelve a preguntar: la pantalla que cayó al scorer
 * de siempre sin servidor pasa a la salida, y a la salida se suma la tarjeta que le traspasaron a este teléfono
 * (sin remontar las que ya están ni mover el hoyo: `ScorerDeLaSalida`).
 * `clasico` (`?clasico=1`): el scorer de una tarjeta, sin preguntar nada.
 */
export function useSalidaDelAnotador(codigo: string, clasico: boolean): SalidaDelScorer {
  const [salida, setSalida] = useState<SalidaDelScorer>(() => (clasico ? { modo: 'clasico' } : { modo: 'resolviendo' }))
  const salidaRef = useRef(salida)
  useEffect(() => {
    if (clasico) { salidaRef.current = { modo: 'clasico' }; setSalida(salidaRef.current); return }
    let vigente = true
    let enVuelo = false
    let reintentar = true
    // Llegó la señal (o la pestaña) con una pregunta en vuelo: se vuelve a preguntar al terminar esa, para que una
    // primera respuesta «sin servidor» no deje la pantalla en el clásico hasta el próximo cambio de pestaña.
    let pendiente = false
    // Sin usuario: leer la sesión puede tardar hasta 8 s sin señal y la copia abre al tiro. Si la sesión resulta de
    // otro usuario, `aplicarResolucion` la descarta (con señal, el servidor manda igual).
    const copia = leerSalidaDeCopa(codigo, null)
    if (copia) {
      salidaRef.current = desdeLaCopia(copia)
      setSalida(salidaRef.current)
    }
    const preguntar = (inicial: boolean) => {
      if (enVuelo) { if (!inicial) pendiente = true; return }
      if (!inicial && !reintentar) return
      enVuelo = true
      void resolverSalidaDelAnotador(createClient(), codigo).then(r => {
        enVuelo = false
        if (!vigente) return
        if (r.modo === 'salida') guardarSalidaDeCopa(r.salida)
        else if (r.modo === 'clasico') olvidarSalidaDeCopa(codigo)
        const siguiente = aplicarResolucion(salidaRef.current, r, inicial, copia)
        reintentar = siguiente.reintentar
        if (siguiente.salida !== salidaRef.current) {
          salidaRef.current = siguiente.salida
          setSalida(siguiente.salida)
        }
        if (pendiente) { pendiente = false; preguntar(false) }
      })
    }
    preguntar(true)
    const alConectar = () => preguntar(false)
    const alVolver = () => { if (document.visibilityState === 'visible') preguntar(false) }
    window.addEventListener('online', alConectar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vigente = false
      window.removeEventListener('online', alConectar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [codigo, clasico])
  return salida
}
