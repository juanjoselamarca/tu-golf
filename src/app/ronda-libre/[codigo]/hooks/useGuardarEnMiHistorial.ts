'use client'

/**
 * "Guardar en mi historial" en la ronda terminada.
 *
 * Desde el 01-oct-2026 cada finalizador guarda SÓLO la tarjeta de quien finaliza
 * (`esMiTarjeta`): una ronda no entra al historial de otra persona sin su
 * confirmación. Este es ese camino: el jugador con cuenta cuya tarjeta quedó fuera
 * (la ronda la cerró otro, p. ej. el anotador del grupo) la guarda él mismo.
 * Mismo guardado que los finalizadores (`guardarTarjetaEnHistorial`), idempotente
 * por el índice único de `metadata.ronda_libre_jugador_id`.
 *
 * `vistaPrevia`: la tarjeta tal como va a quedar en el historial (misma función pura
 * que el guardado, `tarjetaParaHistorial`), con los hoyos estimados por WHS
 * (concedidos, ganados sin terminar, no jugados) para marcarlos en "Resumen de tu
 * ronda". Mientras la tarjeta no está guardada, el jugador puede corregirlos
 * (`corregir`): la corrección viaja como su score real y deja de ser estimado.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { addToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { isSharedBallFormat } from '@/golf/formats'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import type { HoyoEstimado } from '@/golf/core/ajuste-whs'
import { tarjetaParaHistorial } from '@/golf/ronda-libre/tarjeta-para-historial'
import { equipoQueJuega } from '@/golf/ronda-libre/equipos-de-club'
import { tarjetaPropiaParaElHistorial } from '@/golf/ronda-libre/tarjeta-propia-por-guardar'
import { buildHolesArr } from '@/lib/ronda/match'
import { limitarGolpes } from '@/golf/ronda-libre/golpes-por-hoyo'
import { golpesHastaElRetiro } from '@/golf/formats/personalizado/retiro'
import {
  guardarTarjetaEnHistorial,
  fetchTarjetaCuentaParaEstadisticas,
  tarjetaYaEnMiHistorial,
  recalcularIndiceGolfers,
  actualizarNivelDelJugador,
  avisarAlCoachRondaNueva,
  esTarjetaDeRondaDescartada,
} from '@/lib/data/ronda-libre-finalizar'
import { AVISO_RONDA_NO_EXISTE, AVISO_YA_NO_ESTAS_EN_LA_RONDA_TERMINADA } from '@/components/ronda/finalizar-copy'
import { confirmarRondaBorrada } from '@/lib/data/ronda-libre-estado'
import type { RondaLibre } from '@/types/ronda'
import type { Equipo } from '../types'

/** `guardado` = ya está en el historial (guardada en esta sesión o antes, p. ej. por el finalizador). */
type Estado = 'oculto' | 'disponible' | 'guardando' | 'guardado'

export interface VistaPreviaTarjeta {
  /** Golpes como van al historial: los anotados + los estimados (+ las correcciones). */
  scores: Record<number, number>
  /** Hoyos estimados por WHS, tal como salieron de la tarjeta anotada (no cambian al corregir). */
  estimados: HoyoEstimado[]
  /** Golpes que el jugador corrigió en un hoyo estimado. */
  correcciones: Record<number, number>
}

export function useGuardarEnMiHistorial(input: {
  ronda: RondaLibre | null
  isFinished: boolean
  currentUserId: string | null | undefined
  parMap: Record<number, number>
  siMap: Record<number, number>
  /** Handicap que PUNTÚA por jugador (`loadRondaLibre`): decide el match. */
  courseHcpMap: Record<string, number>
  /** Course handicap COMPLETO por jugador: el ajuste WHS de los hoyos sin terminar. */
  courseHcpCompletoMap: Record<string, number>
  sinIndice: readonly string[]
  equipos: Equipo[]
  /**
   * Timba libre: jugador → hoyo desde el que se retiró (`VistaDelJuego.retiros`, de `GET /juego`). Lo anotado desde
   * ahí no va al historial (igual que al cerrar desde el scorer). `null` = todavía no se saben (el juego no cargó):
   * no se ofrece guardar, para no guardar golpes que el juego no cuenta. Sin Timba: `{}` (por defecto).
   */
  retiros?: Readonly<Record<string, number>> | null
}): {
  estado: Estado
  guardar: () => Promise<void>
  vistaPrevia: VistaPreviaTarjeta | null
  corregir: (hoyo: number, golpes: number) => void
} {
  const { ronda, isFinished, currentUserId, parMap, siMap, courseHcpMap, courseHcpCompletoMap, sinIndice, equipos, retiros = {} } = input
  const miJugador = ronda?.ronda_libre_jugadores.find(j => !!currentUserId && j.user_id === currentUserId) ?? null
  const [estado, setEstado] = useState<Estado>('oculto')
  const [correcciones, setCorrecciones] = useState<Record<number, number>>({})

  const equipo = ronda && miJugador && isSharedBallFormat(ronda.formato_juego)
    ? equipoQueJuega(equipos, miJugador.id)
    : undefined
  // Fuente única con el scorer (`tarjetaPropiaParaElHistorial`): no se ofrece la de un equipo de club (va solo por
  // estructura: no jugó esa tarjeta), skins (el CHECK de historical_rounds la rechaza: «reintentar» para siempre) ni
  // una tarjeta sin golpes.
  const noSeOfrece = !ronda || tarjetaPropiaParaElHistorial(ronda, currentUserId, equipos) === null
  const hoyos = useMemo(() => (ronda ? hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes ?? 18) : []), [ronda])
  const retiradoDesde = (miJugador && retiros?.[miJugador.id]) ?? null
  const misScores = useMemo(
    () => golpesHastaElRetiro((equipo?.scores ?? miJugador?.scores ?? {}) as Record<string | number, number>, retiradoDesde, hoyos),
    [equipo, miJugador, retiradoDesde, hoyos],
  )

  const base = useMemo(() => {
    if (!ronda || !miJugador) return null
    return tarjetaParaHistorial({
      ronda, jugadorId: miJugador.id, scores: misScores,
      scoresPorJugador: Object.fromEntries(ronda.ronda_libre_jugadores.map(j => [j.id, j.scores ?? {}])),
      hoyos, parMap, hoyosConSi: buildHolesArr(parMap, siMap),
      handicapDeJuegoPorJugador: courseHcpMap, courseHcpPorJugador: courseHcpCompletoMap, sinIndice: new Set(sinIndice),
    })
  }, [ronda, miJugador, misScores, hoyos, parMap, siMap, courseHcpMap, courseHcpCompletoMap, sinIndice])

  const vistaPrevia = useMemo<VistaPreviaTarjeta | null>(() => {
    if (!base) return null
    const scores: Record<number, number> = {}
    for (const [k, v] of Object.entries(base.scores)) if (typeof v === 'number' && v >= 1) scores[Number(k)] = v
    // Sólo correcciones de hoyos estimados (igual que el guardado): si un hoyo corregido
    // pasa a tener golpes anotados, la corrección ya no aplica y no se muestra.
    const vigentes: Record<number, number> = {}
    for (const e of base.estimados) if (correcciones[e.hoyo] != null) vigentes[e.hoyo] = correcciones[e.hoyo]
    return { scores: { ...scores, ...vigentes }, estimados: base.estimados, correcciones: vigentes }
  }, [base, correcciones])

  const corregir = useCallback((hoyo: number, golpes: number) => {
    if (!Number.isInteger(golpes)) return
    // Mismo rango que el scorer (fuente única `golpes-por-hoyo`).
    setCorrecciones(prev => ({ ...prev, [hoyo]: limitarGolpes(golpes) }))
  }, [setCorrecciones])

  const miJugadorId = miJugador?.id ?? null
  const rondaId = ronda?.id ?? null
  const retirosListos = retiros != null
  useEffect(() => {
    if (!isFinished || !miJugadorId || !rondaId || !retirosListos || noSeOfrece) { setEstado('oculto'); return }
    let vivo = true
    const supabase = createClient()
    void Promise.all([fetchTarjetaCuentaParaEstadisticas(supabase, rondaId), tarjetaYaEnMiHistorial(supabase, miJugadorId)]).then(([cuenta, ya]) => {
      if (!vivo) return
      // Tarjeta de un torneo que no afecta estadísticas: no hay nada que guardar, el botón no aparece.
      if (cuenta === false) { setEstado('oculto'); return }
      // Lectura fallida (null, p. ej. sin señal): se ofrece igual. El guardado es idempotente
      // (`duplicada` se maneja) y vuelve a preguntar por el torneo; ocultarlo dejaría la ronda fuera del historial para siempre.
      setEstado(ya === true ? 'guardado' : 'disponible')
    })
    return () => { vivo = false }
  }, [isFinished, miJugadorId, rondaId, retirosListos, noSeOfrece])

  const guardar = useCallback(async () => {
    if (!ronda || !miJugador || !currentUserId || estado !== 'disponible' || noSeOfrece) return
    setEstado('guardando')
    const supabase = createClient()
    // Misma fila que guarda el finalizador: `guardarTarjetaEnHistorial` resuelve match
    // play ("Ganó 3&2"), el ajuste WHS de los hoyos sin terminar y el equipo.
    const resultado = await guardarTarjetaEnHistorial(supabase, {
      ronda,
      jugador: miJugador,
      userId: currentUserId,
      scores: misScores,
      // Sólo la tarjeta del índice: el match se calcula con lo anotado en cancha.
      correcciones,
      scoresPorJugador: Object.fromEntries(ronda.ronda_libre_jugadores.map(j => [j.id, j.scores ?? {}])),
      hoyos,
      parMap,
      ratingsPorTee: new Map(),
      retiradoDesde,
    })
    // P0001: la ronda o el jugador no están. Borrada: «Esta ronda ya no existe». Viva o cerrada: lo sacaron de la
    // ronda (borrado del torneo o retiro) y reintentar fallaría siempre. En los dos casos el botón se va. Sin señal
    // no se sabe: error normal, se puede reintentar.
    const veredicto = esTarjetaDeRondaDescartada(resultado) ? await confirmarRondaBorrada(supabase, ronda.codigo) : null
    if (veredicto === 'ronda_borrada') {
      // La ronda ya no existe (descartada o borrada): no hay dónde guardarla, el botón se va.
      addToast({ ...AVISO_RONDA_NO_EXISTE, type: 'info' })
      setEstado('oculto')
      return
    }
    if (veredicto === 'ronda_viva' || veredicto === 'ronda_cerrada') {
      if (resultado.status === 'error') void captureError(resultado.error, { context: 'ronda-terminada.guardar-en-mi-historial', meta: { codigo: ronda.codigo, veredicto } })
      addToast({ ...AVISO_YA_NO_ESTAS_EN_LA_RONDA_TERMINADA, type: 'error', duration: 8000 })
      setEstado('oculto')
      return
    }
    if (resultado.status === 'error') {
      // Sin señal para confirmar el P0001 no hay nada que reportar: es la red, no un error del guardado.
      if (veredicto !== 'sin_senal') void captureError(resultado.error, { context: 'ronda-terminada.guardar-en-mi-historial', meta: { codigo: ronda.codigo } })
      addToast({ title: 'No pudimos guardar la ronda', message: 'Intenta de nuevo en un momento.', type: 'error' })
      setEstado('disponible')
      return
    }
    // Tarjeta de un torneo que no afecta estadísticas (el botón no debía estar): no se guardó, no se celebra, se va.
    if (resultado.status === 'no_cuenta') {
      setEstado('oculto')
      return
    }
    // Nada que guardar: no se celebra ni se recalcula el índice sobre un historial que no cambió.
    if (resultado.status === 'sin_hoyos') {
      addToast({ title: 'Sin hoyos anotados', message: 'Esta tarjeta no tiene golpes para guardar.', type: 'info' })
      setEstado('oculto')
      return
    }
    if (resultado.status === 'duplicada') {
      void captureError(new Error('historical_rounds duplicada'), { context: 'ronda-terminada.guardar-en-mi-historial.duplicada', level: 'info', meta: { codigo: ronda.codigo } })
      // Si el primer intento venció el plazo y el INSERT llegó después, nadie recalculó.
      void recalcularIndiceGolfers(supabase, currentUserId, { context: 'ronda-terminada.calcular_indice', level: 'warning' })
      void actualizarNivelDelJugador(supabase, currentUserId).catch(() => {})
      addToast({ title: 'Esta tarjeta ya estaba registrada', type: 'info' })
      setEstado('guardado')
      return
    }
    if (resultado.id) avisarAlCoachRondaNueva(resultado.id)
    void recalcularIndiceGolfers(supabase, currentUserId, { context: 'ronda-terminada.calcular_indice', level: 'warning' })
    void actualizarNivelDelJugador(supabase, currentUserId).catch(() => {})
    addToast({ title: 'Ronda guardada en tu historial', type: 'success' })
    setEstado('guardado')
  }, [ronda, miJugador, currentUserId, estado, misScores, correcciones, hoyos, parMap, retiradoDesde, noSeOfrece, setEstado])

  return { estado, guardar, vistaPrevia, corregir }
}
