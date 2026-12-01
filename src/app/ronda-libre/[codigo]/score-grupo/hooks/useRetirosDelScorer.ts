'use client'

import { useCallback, useMemo, useState } from 'react'
import { isSharedBallFormat, isTeamFormat } from '@/golf/formats'
import { estaRetiradoEn } from '@/golf/formats/personalizado/retiro'
import { desdeDelRetiroEnTorneo, retirosDeLaTarjetaDeTorneo } from '@/golf/ronda-libre/retiros-de-torneo'
import type { ScoresDeTarjeta } from '@/golf/ronda-libre/tarjeta-historica'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { captureError } from '@/lib/error-tracking'
import { addToast } from '@/hooks/useToast'
import type { JugadorParaRetiro, TimbaDelScorer } from './useTimbaDelScorer'

const SIN_RETIROS: Readonly<Record<string, number>> = {}

/** Lo que la hoja de retiro necesita de quien se va (`HojaDeRetiro`): un jugador o una pareja. */
export type QuienSeRetira = Pick<JugadorParaRetiro, 'id' | 'nombre' | 'desdeSiSeVa' | 'hoyosParaElegir' | 'conGolpesDesde'>

export interface EntradaDeRetiros {
  /** Timba o Skins: los retiros de `GET /juego` (`useTimbaDelScorer`). null fuera de un juego con plata. */
  timba: Pick<TimbaDelScorer, 'retiros' | 'jugadoresParaRetiro'> | null
  /** Tarjeta de torneo con sus inscritos (null = no es de torneo; undefined = no se sabe todavía). */
  torneo: TorneoDeLaTarjetaEnElScorer | null | undefined
  formato: string | null | undefined
  esMatchPlay: boolean
  jugadores: ReadonlyArray<{ id: string; nombre: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  equipos: ReadonlyArray<{ id: string; nombre: string; jugadorIds: string[]; scores: ScoresDeTarjeta }>
  ordenHoyos: readonly number[]
}

function conEquipos<T extends { id: string }>(lista: readonly T[] | undefined, retirados: Readonly<Record<string, number>>): ReadonlyArray<{ id: string }> | undefined {
  const nuevos = Object.keys(retirados).filter(id => !(lista ?? []).some(e => e.id === id))
  return nuevos.length === 0 ? lista : [...(lista ?? []), ...nuevos.map(id => ({ id }))]
}

/** Retiros que aplica el scorer y a quién se le ofrece retirarse. Pura (testeable). */
export function retirosDelScorer(input: EntradaDeRetiros): {
  retiros: Readonly<Record<string, number>>
  equiposRetirados: Readonly<Record<string, number>>
  deTorneo: boolean
  paraRetirar: QuienSeRetira[]
} {
  const { timba, torneo, formato, ordenHoyos } = input
  if (timba) {
    return { retiros: timba.retiros, equiposRetirados: SIN_RETIROS, deTorneo: false, paraRetirar: timba.jugadoresParaRetiro }
  }
  // Match play (Ryder): un retiro pierde el match. Runbook: el anotador da los hoyos que faltan con «Gana el hoyo» y el
  // match se cierra solo; un WD no va «al fondo» de una copa. Mejor bola: su tarjeta no tiene el número vacío (LB-16).
  const individual = !isTeamFormat(formato)
  if (!torneo?.inscritos || !torneo.torneoId || input.esMatchPlay || !(individual || isSharedBallFormat(formato))) {
    return { retiros: SIN_RETIROS, equiposRetirados: SIN_RETIROS, deTorneo: false, paraRetirar: [] }
  }
  const compiten = new Set(torneo.inscritos.filter(i => i.fuera == null).map(i => i.jugadorRondaId))
  const fuera = new Set(torneo.inscritos.filter(i => i.fuera != null).map(i => i.jugadorRondaId))
  const r = retirosDeLaTarjetaDeTorneo({
    fuera, ordenHoyos, scores: input.scores, jugadores: individual ? input.jugadores : [], equipos: individual ? [] : input.equipos,
  })
  // A quién se ofrece «Se retiró»: al que compite y tiene algún hoyo por anotar (la pareja: con todos sus miembros compitiendo).
  const candidatos = individual
    ? input.jugadores.filter(j => compiten.has(j.id)).map(j => ({ id: j.id, nombre: j.nombre, scores: input.scores[j.id] }))
    : input.equipos.filter(e => e.jugadorIds.length > 0 && e.jugadorIds.every(id => compiten.has(id))).map(e => ({ id: e.id, nombre: e.nombre, scores: e.scores }))
  const paraRetirar: QuienSeRetira[] = []
  for (const c of candidatos) {
    const desde = desdeDelRetiroEnTorneo(c.scores, ordenHoyos)
    if (desde != null) paraRetirar.push({ id: c.id, nombre: c.nombre, desdeSiSeVa: desde, hoyosParaElegir: [desde], conGolpesDesde: [] })
  }
  return { retiros: r.jugadores, equiposRetirados: r.equipos, deTorneo: true, paraRetirar }
}

/**
 * Retiros del scorer de grupo, UNA fuente para la Timba/Skins (`GET /juego`) y la tarjeta de torneo (el WD de la
 * inscripción, frente D2 del LB Open). `retiros` (jugadores) y `equiposRetirados` (pareja de bola compartida) los leen
 * el paso de hoyo, «Siguiente», el tablero y el cierre: el retirado no frena ni se rellena con par.
 */
export function useRetirosDelScorer(input: EntradaDeRetiros & {
  /** Equipos que el cierre / «Siguiente» no rellenan (`useParAutomaticoDelCelular`): se les suman las parejas retiradas. */
  sinParAutomatico: ReadonlyArray<{ id: string }> | undefined
  noConfirmanElHoyo: ReadonlyArray<{ id: string }> | undefined
  /** Timba: `marcas.retirar`. En torneo no se usa (va a `/api/game`, `withdraw_player` / `reinstate_player`). */
  retirarEnLaTimba: (jugadorId: string, desde: number | null) => Promise<boolean>
  recargar: () => Promise<unknown>
}) {
  const { timba, torneo, formato, esMatchPlay, jugadores, scores, equipos, ordenHoyos, retirarEnLaTimba, recargar } = input
  const calc = useMemo(
    () => retirosDelScorer({ timba, torneo, formato, esMatchPlay, jugadores, scores, equipos, ordenHoyos }),
    [timba, torneo, formato, esMatchPlay, jugadores, scores, equipos, ordenHoyos],
  )
  // La pareja retirada no se confirma ni se rellena con par: entra a las listas de equipos que no se tocan.
  const { sinParAutomatico, noConfirmanElHoyo } = input
  const sinPar = useMemo(() => conEquipos(sinParAutomatico, calc.equiposRetirados), [sinParAutomatico, calc.equiposRetirados])
  // `noConfirmanElHoyo` undefined = «los mismos que sinPar» (`useTeamScoreSave`): se respeta.
  const noConfirman = useMemo(
    () => (noConfirmanElHoyo == null ? undefined : conEquipos(noConfirmanElHoyo, calc.equiposRetirados)),
    [noConfirmanElHoyo, calc.equiposRetirados],
  )
  const [pedido, setPedido] = useState<string | null>(null)
  const [enCurso, setEnCurso] = useState(false)

  const cambiarEnTorneo = useCallback(async (id: string, accion: 'withdraw_player' | 'reinstate_player'): Promise<boolean> => {
    // La tarjeta de un jugador o las de los miembros de la pareja → sus inscripciones (`players.id`).
    const tarjetas = equipos.find(e => e.id === id)?.jugadorIds ?? [id]
    const playerIds = tarjetas.map(t => torneo?.inscritos?.find(i => i.jugadorRondaId === t)?.playerId).filter((p): p is string => !!p)
    const titulo = accion === 'withdraw_player' ? 'No se guardó el retiro' : 'No se deshizo el retiro'
    if (!torneo?.torneoId || playerIds.length === 0 || playerIds.length !== tarjetas.length) {
      addToast({ type: 'error', title: titulo, message: 'Recarga la tarjeta e intenta de nuevo.', duration: 6000 })
      return false
    }
    setEnCurso(true)
    try {
      const res = await fetch('/api/game', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: accion, tournament_id: torneo.torneoId, player_ids: playerIds }),
      })
      if (!res.ok) {
        const definitivo = res.status === 403 || res.status === 409
        addToast({
          type: 'error', title: titulo, duration: 6000,
          message: definitivo ? 'Solo quien anota la tarjeta o el organizador puede hacerlo, con el torneo abierto.' : 'Revisa la señal e intenta de nuevo.',
        })
        return false
      }
      await recargar()
      return true
    } catch (e) {
      void captureError(e, { context: 'scorer.retiro-torneo', meta: { accion } })
      addToast({ type: 'error', title: titulo, message: 'Revisa la señal e intenta de nuevo.', duration: 6000 })
      return false
    } finally {
      setEnCurso(false)
    }
  }, [equipos, torneo, recargar])

  const confirmar = useCallback((id: string, desde: number) => {
    setPedido(null)
    if (calc.deTorneo) void cambiarEnTorneo(id, 'withdraw_player')
    else void retirarEnLaTimba(id, desde)
  }, [calc.deTorneo, cambiarEnTorneo, retirarEnLaTimba])

  const deshacer = useCallback((id: string) => {
    if (calc.deTorneo) void cambiarEnTorneo(id, 'reinstate_player')
    else void retirarEnLaTimba(id, null)
  }, [calc.deTorneo, cambiarEnTorneo, retirarEnLaTimba])

  /** Desde qué hoyo no juega (jugador o pareja) si `hoyo` ya es parte de su retiro; si no, undefined. */
  const retiradoEn = useCallback((id: string, hoyo: number): number | undefined => {
    const desde = calc.retiros[id] ?? calc.equiposRetirados[id]
    return estaRetiradoEn(desde, hoyo, ordenHoyos) ? desde : undefined
  }, [calc, ordenHoyos])

  return {
    ...calc,
    sinParAutomatico: sinPar,
    noConfirmanElHoyo: noConfirman,
    retiradoEn,
    /** El botón de la tarjeta: solo con un hoyo calculado desde el que se va (la Timba elige otro en su hoja). */
    ofrece: (id: string) => calc.paraRetirar.some(q => q.id === id && q.desdeSiSeVa != null),
    pedido: pedido ? calc.paraRetirar.find(q => q.id === pedido) ?? null : null,
    pedir: setPedido,
    cancelar: () => setPedido(null),
    confirmar,
    deshacer,
    enCurso,
  }
}
