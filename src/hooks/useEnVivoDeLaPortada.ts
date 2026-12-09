'use client'

// Lo que la portada del evento muestra de cada torneo en juego (el marcador de la copa, quién lidera las parejas): el
// mismo `/live` público y cacheado del en vivo (polling, nunca Realtime: incidente Leones 04-oct).
//
// Lo último que se supo de cada torneo queda en memoria del navegador (por slug): al volver atrás a la portada la
// tarjeta se pinta al tiro con ese dato y el polling lo renueva. Antes cada vuelta partía de cero y el marcador del
// Ryder era dos cajas grises hasta que respondía `/live` (simulación 09-dic: parecía que se había borrado el resultado).

import { useRef, useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo, type ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import { armadoMostrado, esArmadoMasViejo } from '@/lib/data/tournaments/frescura-en-vivo'

/** Respuestas que deciden lo que se muestra. `transient` no: con o sin dato previo, se espera al próximo ciclo. `sin-sesion`
 *  sí (el `/live` del torneo público no la pide: reintentar no la arregla y dejaría el hueco para siempre). */
const RESPUESTA_DEFINITIVA: ReadonlySet<ResultadoTorneoEnVivo['status']> = new Set<ResultadoTorneoEnVivo['status']>(['ok', 'not_found', 'error', 'sin-sesion'])
/** Fallos pasajeros seguidos (≈ 45 s a 15 s el ciclo) tras los que se suelta el hueco: un `/live` que falla siempre no deja
 *  dos barras grises toda la jornada. Si después llega el dato, se pinta igual. */
export const FALLOS_PASAJEROS_HASTA_SOLTAR = 3

/**
 * Lo guardado no sirve pasado este tiempo: con `/live` caído al volver, la tarjeta mostraría bajo «EN VIVO» un marcador
 * de hace media hora como si fuera de ahora (revisión Fable 09-dic). Pasado el plazo se vuelve al hueco hasta que responda.
 */
export const VIGENCIA_DE_LO_GUARDADO_MS = 5 * 60_000

interface Guardado {
  /** El armado (`null` = respondió sin dato). */
  data: TorneoEnVivo | null
  /** Cuándo llegó (reloj del navegador). */
  recibidoEn: number
  /** Se leyó con el torneo ya terminado: solo eso puede pintarse como resultado final. */
  final: boolean
}

/** Lo último definitivo de cada torneo, por slug. Vive mientras la pestaña viva. */
const ultimoConocido = new Map<string, Guardado>()

/** Solo para pruebas: cada prueba parte sin nada guardado. */
export function olvidarLoUltimoDelEnVivo(): void {
  ultimoConocido.clear()
}

/** Lo guardado que se puede pintar al montar: vigente y, con el torneo terminado, leído ya terminado (un marcador de
 *  media ronda no se pinta como el final). */
function guardadoUsable(slug: string, final: boolean, ahora: number): Guardado | null {
  const g = ultimoConocido.get(slug)
  if (!g || ahora - g.recibidoEn > VIGENCIA_DE_LO_GUARDADO_MS) return null
  if (final && !g.final) return null
  return g
}

export interface EnVivoDeLaPortada {
  /** El último armado bueno (`null` sin dato). */
  data: TorneoEnVivo | null
  /** Hubo ya una respuesta definitiva (o se soltó el hueco tras fallos seguidos): sin ella, la tarjeta reserva el lugar. */
  respondio: boolean
}

/** `final`: el torneo ya terminó: se lee hasta tener una respuesta definitiva y ahí para el polling. */
export function useEnVivoDeLaPortada(slug: string, { final = false }: { final?: boolean } = {}): EnVivoDeLaPortada {
  const [inicial] = useState(() => ({ slug, guardado: guardadoUsable(slug, final, Date.now()) }))
  // El dato va con su slug: si la misma tarjeta pasa a otro torneo sin remontarse, no muestra el del anterior.
  const [estado, setEstado] = useState<{ slug: string; data: TorneoEnVivo | null }>({ slug, data: inicial.guardado?.data ?? null })
  const [respondio, setRespondio] = useState(false)
  // Solo una respuesta definitiva corta el polling de un torneo terminado: rendirse ante fallos pasajeros (que sí suelta
  // el hueco) no puede dejar fijo un dato que no es el final.
  const [definitivo, setDefinitivo] = useState(false)
  const pasajerosSeguidos = useRef(0)
  // Nunca hacia atrás: el CDN puede servir un armado anterior al que ya se muestra (como el en vivo y la tabla del scorer).
  const armadoEnPantalla = useRef<number | null>(inicial.guardado?.data?.armadoEn ?? null)
  useLivePoll(async () => {
    const res = await loadTorneoEnVivo(slug)
    if (res.status === 'ok') {
      if (!esArmadoMasViejo(armadoEnPantalla.current, res.data?.armadoEn)) {
        armadoEnPantalla.current = armadoMostrado(armadoEnPantalla.current, res.data?.armadoEn)
        setEstado({ slug, data: res.data })
        ultimoConocido.set(slug, { data: res.data, recibidoEn: Date.now(), final })
      }
    } else if (RESPUESTA_DEFINITIVA.has(res.status) && !ultimoConocido.has(slug)) {
      ultimoConocido.set(slug, { data: null, recibidoEn: Date.now(), final })
    }
    pasajerosSeguidos.current = res.status === 'transient' ? pasajerosSeguidos.current + 1 : 0
    if (RESPUESTA_DEFINITIVA.has(res.status)) setDefinitivo(true)
    if (RESPUESTA_DEFINITIVA.has(res.status) || pasajerosSeguidos.current >= FALLOS_PASAJEROS_HASTA_SOLTAR) setRespondio(true)
  }, { intervalMs: INTERVALO_TORNEO_S * 1000, enabled: !(final && definitivo) })
  const conGuardado = inicial.slug === slug && inicial.guardado !== null
  return { data: estado.slug === slug ? estado.data : null, respondio: respondio || conGuardado }
}
