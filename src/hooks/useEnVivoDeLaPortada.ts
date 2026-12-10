'use client'

// Lo que la portada del evento muestra de cada torneo en juego (el marcador de la copa, quién lidera las parejas): el
// mismo `/live` público y cacheado del en vivo (polling, nunca Realtime: incidente Leones 04-oct).
//
// Lo último que se supo de cada torneo queda en memoria del navegador (por slug): al volver atrás a la portada la
// tarjeta se pinta al tiro con ese dato y el polling lo renueva. Antes cada vuelta partía de cero y el marcador del
// Ryder era dos cajas grises hasta que respondía `/live` (simulación 09-dic: parecía que se había borrado el resultado).

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { torneoSinEmpezar } from '@/golf/tournament-status'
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
 * de hace media hora como si fuera de ahora (revisión Fable 09-dic). Pasado el plazo se suelta (no se pinta nada) hasta que responda. Un resultado final no caduca: no es un dato viejo.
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
  if (!g) return null
  if (final) return g.final ? g : null
  if (ahora - g.recibidoEn > VIGENCIA_DE_LO_GUARDADO_MS) return null
  return g
}

export interface EnVivoDeLaPortada {
  /** El último armado bueno (`null` sin dato). */
  data: TorneoEnVivo | null
  /** Hubo ya una respuesta definitiva (o se soltó el hueco tras fallos seguidos): sin ella, la tarjeta reserva el lugar. */
  respondio: boolean
  /** La última consulta no llegó (sin señal) y lo que se ve es de antes: la tarjeta dice de qué hora es. */
  sinSenal: boolean
  /** Cuándo llegó lo que se ve (ms del navegador); null sin dato. */
  recibidoEn: number | null
}

/** `final`: el torneo ya terminó: se lee hasta tener el armado terminado y ahí para el polling. `antes`: el torneo no
 *  ha empezado (el 0 a 0 y los puntos en juego): sigue consultando y, cuando el armado dice que ya empezó, recarga la
 *  portada (`router.refresh`) para que pase a «en juego»; nunca se queda congelada en el 0 a 0. La tarjeta se remonta por torneo (`key`), así que el slug no cambia en vida del hook. */
export function useEnVivoDeLaPortada(slug: string, { final = false, antes = false }: { final?: boolean; antes?: boolean } = {}): EnVivoDeLaPortada {
  const [inicial] = useState(() => guardadoUsable(slug, final, Date.now()))
  const [data, setData] = useState<TorneoEnVivo | null>(inicial?.data ?? null)
  const [respondio, setRespondio] = useState(false)
  const [sinSenal, setSinSenal] = useState(false)
  const [recibidoEnVisible, setRecibidoEnVisible] = useState<number | null>(inicial?.recibidoEn ?? null)
  // Para el polling de un torneo terminado solo el armado YA terminado (o que el torneo no exista): no el prop, porque
  // el CDN puede servir hasta ~40 s un armado de antes del cierre (revisión Fable 09-dic), ni un `error` (portal
  // cautivo del wifi del club), que solo suelta el hueco.
  const [definitivo, setDefinitivo] = useState(false)
  const pasajerosSeguidos = useRef(0)
  const router = useRouter()
  const yaRecargo = useRef(false)
  // Nunca hacia atrás: el CDN puede servir un armado anterior al que ya se muestra (como el en vivo y la tabla del scorer).
  const armadoEnPantalla = useRef<number | null>(inicial?.data?.armadoEn ?? null)
  // Cuándo llegó lo que está en pantalla: con el teléfono en el bolsillo y sin señal al volver, pasado el plazo se
  // suelta en vez de seguir mostrando bajo «EN VIVO» un marcador de hace media hora.
  const recibidoEn = useRef<number | null>(inicial?.recibidoEn ?? null)
  // Lo que está en pantalla es el resultado final (leído terminado): no caduca.
  const enPantallaEsFinal = useRef(final && inicial?.final === true)
  useLivePoll(async () => {
    const res = await loadTorneoEnVivo(slug)
    const ahora = Date.now()
    const armadoFinal = res.status === 'ok' && res.data?.tournament?.live === false
    if (res.status === 'ok') {
      if (!esArmadoMasViejo(armadoEnPantalla.current, res.data?.armadoEn)) {
        armadoEnPantalla.current = armadoMostrado(armadoEnPantalla.current, res.data?.armadoEn)
        recibidoEn.current = ahora
        enPantallaEsFinal.current = final && armadoFinal
        setData(res.data)
        setRecibidoEnVisible(ahora)
        ultimoConocido.set(slug, { data: res.data, recibidoEn: ahora, final: final && armadoFinal })
      }
    } else {
      if (RESPUESTA_DEFINITIVA.has(res.status) && !ultimoConocido.has(slug)) {
        ultimoConocido.set(slug, { data: null, recibidoEn: ahora, final: false })
      }
      if (!enPantallaEsFinal.current && recibidoEn.current != null && ahora - recibidoEn.current > VIGENCIA_DE_LO_GUARDADO_MS) {
        recibidoEn.current = null
        setData(null)
        setRecibidoEnVisible(null)
      }
    }
    setSinSenal(res.status === 'transient')
    pasajerosSeguidos.current = res.status === 'transient' ? pasajerosSeguidos.current + 1 : 0
    if (res.status === 'not_found' || (!antes && armadoFinal)) setDefinitivo(true)
    // Por jugar y el armado ya no está sin empezar: la portada (servidor) decide el estado nuevo de la tarjeta.
    if (antes && res.status === 'ok' && res.data?.tournament && !torneoSinEmpezar(res.data.tournament.status) && !yaRecargo.current) {
      yaRecargo.current = true
      router.refresh()
    }
    if (RESPUESTA_DEFINITIVA.has(res.status) || pasajerosSeguidos.current >= FALLOS_PASAJEROS_HASTA_SOLTAR) setRespondio(true)
  }, { intervalMs: INTERVALO_TORNEO_S * 1000, enabled: !((final || antes) && definitivo) })
  return { data, respondio: respondio || inicial !== null, sinSenal: sinSenal && data !== null, recibidoEn: recibidoEnVisible }
}
