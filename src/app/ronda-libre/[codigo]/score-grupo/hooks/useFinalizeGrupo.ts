'use client'

import { useCallback, useRef, useState } from 'react'
import type React from 'react'
import { useNavegarDelMotor, type NavegarDelMotor } from './navegar-del-motor'
import { createClient } from '@/lib/supabase'
import { addToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { finalizarRondaLibre } from '@/lib/data/ronda-libre-scores'
import { conPlazoCancelable } from '@/lib/red/con-timeout'
import { clienteConSenal } from '@/lib/red/cliente-con-senal'
import { PLAZO_CARGA_SCORER_MS } from '@/lib/data/ronda-libre-scorer'
import { descartarRondaLibre, esCierreQueNoCerroLaTarjeta, esRechazoDeTarjetaAjena, esRechazoDelCierre, esRechazoPorFaltaDeHandicap, esRechazoPorTardiosUsados, RONDA_ERRCODE } from '@/lib/data/ronda-libre-cierre'
import {
  esRondaCerrada,
  fetchEstadoRondaLibre,
  RONDA_NO_EXISTE,
  guardarTarjetaEnHistorial,
  recalcularIndiceGolfers,
  actualizarNivelDelJugador,
  avisarAlCoachRondaNueva,
  esTarjetaDeRondaDescartada,
  type RatingsPorTee,
} from '@/lib/data/ronda-libre-finalizar'
import { haptic } from '@/lib/ronda/helpers'
import { AVISO_FALTA_HANDICAP_DE_UN_EQUIPO, AVISO_FINALIZAR_SIN_SERVIDOR, AVISO_MARCAS_SIN_ENVIAR, AVISO_RONDA_NO_EXISTE, AVISO_GRUPO_CAMBIO, AVISO_YA_NO_ESTAS_EN_LA_RONDA, AVISO_RONDA_YA_FINALIZADA, AVISO_FINALIZAR_OTRO_ANOTADOR, AVISO_FINALIZAR_SIN_SESION, AVISO_FINALIZAR_TARDIOS_USADOS } from '@/components/ronda/finalizar-copy'
import { limpiarCopiaLocalDeRonda, cerrarCopiaLocalAlFinalizar } from '@/lib/ronda/score-storage'
import { marcarRespaldosDeRondaCerrada } from '@/lib/ronda/respaldo-local'
import { confirmarRondaBorrada } from '@/lib/data/ronda-libre-estado'
import type { ResultadoEnvio } from './useGrupoScoreSave'
import type { HandicapDeEquipo } from './useHandicapDeEquipo'
import { compuertaDelAnotador, resolverEnvioDelCierre, subirDrivesAntesDeCerrar, type AnotadorDelCierre } from './cierre-compartido'
import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { anotaSinSerJugador } from '@/golf/ronda-libre/anotador-de-equipo'
import { esMiTarjeta } from '@/golf/ronda-libre/permisos'
import { equipoQueJuega, vaSoloPorEstructura } from '@/golf/ronda-libre/equipos-de-club'
import { completarHoyosSinMarcarConPar, completarEquiposSinMarcarConPar } from '@/golf/ronda-libre/tarjeta-historica'
import { cruceDeLlaveSinTerminar, hoyosQueNoSeRellenan } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import type { CierreDelCruce } from '@/golf/ronda-libre/cierre-del-cruce'
import { tarjetaVaAlHistorial } from '@/golf/formats/skins/clave'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { resultadoAlCerrarLaTarjeta } from '@/lib/torneo/match-en-la-copa'
import { cruceDeLlavePorConfirmar, type TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import type { FueraPorJugador } from '@/golf/formats/skins/fuera-del-hoyo'
import type { MatchResult } from '@/golf/formats/match-play'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { RondaLibre } from '@/types/ronda'

/**
 * Qué cierre está en curso. Finalizar, descartar y «Terminar mi equipo» se excluyen (P0 24-nov): descartar con
 * «Finalizando…» borraba la ronda en pleno cierre, que caía en RONDA_NOT_FOUND. Es un ref y no el state: dos toques del
 * mismo tick ven el state viejo y correrían los dos. Queda tomado mientras navega (la pantalla se va); cualquier otra
 * salida lo suelta.
 */
export type CierreEnCurso = 'finalizar' | 'descartar' | 'terminar' | null

export interface FinalizeGrupo {
  finalizeRound: () => Promise<void>
  finalizing: boolean
  /** La tarjeta propia quedó fuera del historial en el último Finalizar: la ronda cerrada va a la ronda terminada. */
  historialPendiente: boolean
  /** Hoja de confirmación abierta: queda así hasta que la persona decide. */
  confirmFinalize: boolean
  setConfirmFinalize: React.Dispatch<React.SetStateAction<boolean>>
  discardRound: () => Promise<void>
  discarding: boolean
  /** El servidor dijo que esta ronda ya no se descarta (P0002 o P0003 'ronda con tarjetas guardadas'): no se ofrece más. */
  descarteCerrado: boolean
  showDiscardConfirm: boolean
  setShowDiscardConfirm: React.Dispatch<React.SetStateAction<boolean>>
  /** El ref de exclusión (`CierreEnCurso`), para que «Terminar mi equipo» lo comparta. */
  cierreEnCurso: React.MutableRefObject<CierreEnCurso>
}

/**
 * Finalizar / descartar desde el scorer de GRUPO: rellena con par los hoyos
 * sin marcar DE LA RONDA (todas las tarjetas), guarda, escribe en el historial
 * SÓLO la tarjeta de quien anota (`esMiTarjeta`; idempotente),
 * recalcula índice y nivel sin bloquear, y cierra la ronda por la capa de
 * datos. El acceso a datos es el MISMO que usa el scorer individual
 * (`@/lib/data/ronda-libre-finalizar`).
 */
export function useFinalizeGrupo(input: {
  ronda: RondaLibre | null
  codigo: string
  /**
   * El torneo de la tarjeta (`useRondaGrupoData`). Un match de copa (LB-I) termina en su match en la copa; null o
   * undefined (ronda libre, no se sabe), en el resultado de la ronda de siempre.
   */
  torneo?: TorneoDeLaTarjetaEnElScorer | null
  /** Hoyos de la ronda en orden de juego — la misma lista que navega la página. */
  hoyos: readonly number[]
  scores: Record<string, Record<number, number>>
  setScores: React.Dispatch<React.SetStateAction<Record<string, Record<number, number>>>>
  parMap: Record<number, number>
  teamEquipos: EquipoDelScorer[]
  /** Bola compartida: completa con par los hoyos sin score del equipo (`useTeamScoreSave`). */
  completarEquiposConPar: (equipos: EquipoDelScorer[], hoyos: readonly number[], sinPar?: ReadonlyArray<{ id: string }>) => EquipoDelScorer[]
  /** Match play de la ronda (`useMatchPlayState`, A = primer jugador); `null` en otros formatos. */
  matchResult: MatchResult | null
  /**
   * Tarjeta de un cruce de llave: cómo queda al cerrar (`useCierreDelCruce`, la misma que la hoja y el freno). Sin él y
   * con `torneo.esCruceDeLlave`, el match en pantalla decide y no se confirma ningún hoyo.
   */
  cruce?: CierreDelCruce | null
  /**
   * Quién anota (sesión del teléfono, `useRondaGrupoData`). Antes se pedía `getUser()` al
   * servidor: con Auth caído volvía null y la ronda se cerraba SIN la tarjeta del marcador.
   */
  authUserId: string | null
  /** Skins: hoyos con X de cada tarjeta. Nunca se rellenan con par (la X es un valor anotado, sin golpes). */
  fuera?: FueraPorJugador
  /**
   * Respalda y envía todo lo pendiente (jugadores y equipos) — `useGrupoScoreSave.saveAllScores`.
   * Finalizar no clasifica errores por su cuenta: usa los de este envío (P0001 confirmado con la
   * ronda, rechazos que descartan, P0002, sin respuesta).
   */
  enviarPendientes: (
    overrideScores?: Record<string, Record<number, number>>,
    opciones?: { reintentarRechazados?: boolean },
  ) => Promise<ResultadoEnvio>
  /**
   * Timba libre: retiros (sus hoyos no se rellenan con par) y el reenvío de los puntos especiales. Con marcas sin
   * enviar NO se cierra: después de cerrar la RPC las rechaza (P0002) y el juego quedaría sin esos puntos.
   */
  /** Timba libre (solo entonces): retiros, envío de marcas y el hoyo en pantalla (el único que se rellena con par). */
  timba?: { retiros: Readonly<Record<string, number>>; enviarMarcas: () => Promise<boolean>; hoyoEnPantalla: number }
  /** Tarjeta de torneo: los WD (`useRetirosDelScorer`). Sus hoyos desde el retiro no se rellenan con par. */
  retirosDelTorneo?: Readonly<Record<string, number>>
  /**
   * Skins: el reenvío de sus puntos especiales (sin retiros ni relleno de la Timba). Igual que en la Timba, con
   * marcas sin enviar NO se cierra.
   */
  enviarMarcas?: () => Promise<boolean>
  /** Neto con equipos de club: sin el hándicap de alguno no se cierra; se pide (`useHandicapDeEquipo.pedirSiFalta`). */
  handicap?: Pick<HandicapDeEquipo, 'pedirSiFalta'>
  /** Relee la ronda (el rechazo por falta de hándicap llegó con lo local atrasado: así aparece el equipo que falta). */
  recargar?: () => Promise<void>
  /**
   * Tarjeta de torneo con un anotador (`compuertaDelAnotador`): el turno pintado en pantalla y cómo releer el anotador
   * si cambió. Sin esto, la compuerta usa el turno de la ronda cargada.
   */
  anotadorDeLaTarjeta?: AnotadorDelCierre
  /** Salida de la pantalla (`useNavegarDelMotor`): la copa decide si cerrar esta tarjeta saca al anotador. */
  navegar?: NavegarDelMotor
}): FinalizeGrupo {
  const { ronda, codigo, hoyos, scores, setScores, parMap, teamEquipos, completarEquiposConPar, matchResult, authUserId, enviarPendientes, timba, fuera } = input
  const retiros = timba?.retiros ?? input.retirosDelTorneo
  const navegar = useNavegarDelMotor(input.navegar)

  const [finalizing, setFinalizing] = useState(false)
  const [confirmFinalize, setConfirmFinalize] = useState(false)
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  // Finalizar, descartar y «Terminar mi equipo» se excluyen (`CierreEnCurso`).
  const cierreEnCurso = useRef<CierreEnCurso>(null)

  // El servidor dijo que esta ronda ya no se descarta (cerrada o con una tarjeta en un historial): no se ofrece más.
  const [descarteCerrado, setDescarteCerrado] = useState(false)
  /**
   * La tarjeta propia no entró al historial en el último Finalizar (Fable LB-I P1-1). Con la ronda ya cerrada, la
   * redirección de la página va a la ronda terminada («Guardar en mi historial»), no al match en la copa.
   */
  const [historialPendiente, setHistorialPendiente] = useState(false)

  const discardRound = useCallback(async () => {
    if (!ronda || discarding || descarteCerrado || cierreEnCurso.current) return
    cierreEnCurso.current = 'descartar'
    setDiscarding(true)
    setShowDiscardConfirm(false)
    haptic(30)
    let descartada = false
    try {
      // noExiste: un intento anterior ya la borró y la respuesta se perdió. Es un descarte hecho.
      const { error, noExiste, cerrada } = await descartarRondaLibre(createClient(), codigo)
      if (error && !noExiste) {
        if (cerrada) setDescarteCerrado(true)
        addToast({ type: 'error', title: 'No se descartó la ronda', message: error, duration: 5000 })
        return
      }
      descartada = true
      limpiarCopiaLocalDeRonda(codigo)
      navegar('/dashboard?discarded=1', { motivo: 'descartada' })
    } finally {
      if (!descartada) {
        cierreEnCurso.current = null
        setDiscarding(false)
      }
    }
  }, [ronda, discarding, descarteCerrado, codigo, navegar])

  const finalizeRound = async () => {
    if (!ronda || finalizing || cierreEnCurso.current) return
    if (!confirmFinalize) {
      // Neto con un equipo de club sin su hándicap: el resultado neto no existe. Se pide antes de la hoja.
      if (input.handicap?.pedirSiFalta(teamEquipos)) return
      setConfirmFinalize(true)
      haptic([20, 50, 20])
      return
    }
    // Se cierra la hoja: si no hay servidor, el aviso pide volver a tocar Finalizar.
    setConfirmFinalize(false)
    cierreEnCurso.current = 'finalizar'
    setFinalizing(true)
    setHistorialPendiente(false)
    haptic(30)
    // Mientras navega al resultado el botón sigue en "Finalizando" (no se toca dos veces). Cualquier otra
    // salida, incluida una excepción, lo libera: la pantalla nunca queda en "Finalizando" para siempre (y
    // la redirección de ronda cerrada de la página, que espera a Finalizar, puede seguir).
    const nav = { navegando: false }
    try {
      await finalizarUnaVez(ronda, nav)
    } catch (e) {
      void captureError(e instanceof Error ? e : new Error(String(e)), { context: 'score_grupo_finalize.excepcion', meta: { codigo } })
      addToast({ ...AVISO_FINALIZAR_SIN_SERVIDOR, type: 'error', duration: 7000 })
    } finally {
      if (!nav.navegando) {
        cierreEnCurso.current = null
        setFinalizing(false)
      }
    }
  }

  const finalizarUnaVez = async (ronda: RondaLibre, nav: { navegando: boolean }): Promise<void> => {
    const irA = (destino: string) => {
      nav.navegando = true
      navegar(destino, { motivo: 'cierre' })
    }
    const supabase = createClient()
    // Sin identidad o sin servidor no se cierra nada (caída 04-oct-2026): se avisa y se reintenta.
    const avisarSinServidor = () => addToast({ ...AVISO_FINALIZAR_SIN_SERVIDOR, type: 'error', duration: 7000 })
    if (!authUserId) { avisarSinServidor(); return }
    // Scramble / foursome siempre tienen equipos: si no están, no cargaron. Cerrar
    // dejaría el historial sin hoyos.
    if (isSharedBallFormat(ronda.formato_juego) && teamEquipos.length === 0) { avisarSinServidor(); return }
    // Guard: verificar que la ronda no fue finalizada por otro dispositivo/organizador
    let estado: string | null
    try {
      // Vencida, la lectura se cancela de verdad (el fetch se corta) y se avisa «sin servidor».
      estado = await conPlazoCancelable(s => fetchEstadoRondaLibre(clienteConSenal(supabase, s), codigo), PLAZO_CARGA_SCORER_MS)
    } catch {
      avisarSinServidor()
      return
    }
    if (estado === RONDA_NO_EXISTE) {
      addToast({ ...AVISO_RONDA_NO_EXISTE, type: 'info' })
      limpiarCopiaLocalDeRonda(codigo)
      irA('/dashboard')
      return
    }
    // Sin estado no hay respuesta del servidor: más abajo se rellenan hoyos con par,
    // y eso no se hace a ciegas.
    if (estado === null) { avisarSinServidor(); return }
    // Tarjeta de torneo que cambió de anotador (o volvió con otro turno): no se rellena, ni se envía, ni va al historial.
    const ctxCompuerta = {
      ...input.anotadorDeLaTarjeta, authUserId, turnoPintado: input.anotadorDeLaTarjeta?.turnoPintado, avisarSinServidor,
    }
    const compuerta = await compuertaDelAnotador(supabase, ronda, ctxCompuerta)
    if (compuerta === 'corta') return
    // Ya cerrada (otro dispositivo, el organizador o el ganador del match): igual que el individual,
    // no se reescriben golpes ni se vuelve a cerrar, pero la tarjeta propia SÍ va al historial
    // (idempotente) y se recalcula el índice: el mismo camino que si se cierra entre la lectura y el envío.
    // Lo que no subió sale del banner YA (no después del historial, que puede fallar o tardar) y se guarda.
    let rondaYaCerrada = esRondaCerrada(estado)
    if (rondaYaCerrada) {
      addToast({ ...AVISO_RONDA_YA_FINALIZADA, type: 'info' })
      marcarRespaldosDeRondaCerrada(codigo)
    }

    // Lo que dice el envío de Finalizar (`resolverEnvioDelCierre`): con `cerrada` (P0002) la tarjeta sigue al historial.
    const resolverEnvio = (envio: ResultadoEnvio) => resolverEnvioDelCierre(envio, { ronda, teamEquipos, codigo, avisarSinServidor })

    // Bug fix 30-abr-2026: si el último hoyo se jugó en par y el usuario no
    // tap +/-, el state queda undefined (la UI mostraba par como placeholder
    // visual, dándole sensación de registrado). goToNextHole sí auto-rellena
    // con par, pero en el último hoyo no hay siguiente. Detectar todos los
    // hoyos sin marcar y completarlos con par antes de persistir.
    // Sólo los hoyos DE ESTA RONDA: una de 9 desde el 10 no recibe hoyos 1..9.
    // Scramble / foursome (#602): la tarjeta que se anota es la del EQUIPO; las
    // individuales están vacías y NO se inventan con par (antes se guardaban 9-18
    // golpes falsos por jugador y el último hoyo del equipo quedaba sin score).
    const bolaCompartida = isSharedBallFormat(ronda.formato_juego)
    // Match sin terminar y no se sabe si es un cruce de llave (torneo sin leer, copia local vieja): rellenarlo con par
    // podría decidir un cruce. No se cierra; se relee y se reintenta (Fable v1 P1-1). Con la ronda YA cerrada (otro
    // dispositivo, el organizador) no hay nada que decidir ni que cerrar, pero salir dejaba sin guardar el historial
    // propio (Fable v2, «Faltó ver» 5): se guarda como un cruce sin terminar, sin inventar ningún hoyo.
    const crucePorConfirmar = isMatchPlayFormat(ronda.formato_juego) && matchResult?.isFinished !== true && cruceDeLlavePorConfirmar(input.torneo)
    if (crucePorConfirmar && !rondaYaCerrada) {
      avisarSinServidor()
      void input.recargar?.()
      return
    }
    const cruce = input.cruce
      ?? (input.torneo?.esCruceDeLlave === true || crucePorConfirmar ? { sinTerminar: cruceDeLlaveSinTerminar(true, matchResult), hoyoConfirmado: undefined, reciben: [] } : null)
    const filledScores: typeof scores = { ...scores }
    if (!bolaCompartida) {
      for (const j of ronda.ronda_libre_jugadores) {
        // Match play: los hoyos que el rival concedió y los posteriores a decidirse el
        // match no se jugaron: no se inventan con par (el historial los estima con par neto).
        // Timba y Skins (`esJuegoConPlata`): solo el hoyo en pantalla si alguien ya lo anotó (el resto sin score es "no
        // jugó": un par inventado decidiría un hoyo con plata) y nunca desde el retiro. Lo decide el formato, no el
        // llamador: sin `timba.hoyoEnPantalla` no se rellena ninguno.
        // Cruce de una llave sin terminar (`cruce`): ninguno salvo el último hoyo en pantalla que se confirma; queda sin
        // terminar y lo decide el comité. La misma entrada que la hoja (`useGrupoScoreboard`).
        const noRellenar = hoyosQueNoSeRellenan({
          matchResult, jugadores: ronda.ronda_libre_jugadores, jugadorId: j.id, retiros, ordenHoyos: hoyos,
          esTimba: timba != null || esJuegoConPlata(ronda.formato_juego), hoyoEnPantalla: timba?.hoyoEnPantalla, scores, fuera,
          cruce,
        })
        const { scores: completos, rellenados } = completarHoyosSinMarcarConPar(filledScores[j.id] ?? {}, hoyos, parMap, noRellenar)
        if (rellenados.length > 0) filledScores[j.id] = completos
      }
    }
    let equiposFinales = teamEquipos
    if (rondaYaCerrada) {
      // Cerrada: el relleno con par es sólo para la tarjeta del historial; no se respalda ni se envía
      // (quedaría como pendiente y subiría con par si la ronda se reabre).
      if (bolaCompartida) equiposFinales = completarEquiposSinMarcarConPar(teamEquipos, hoyos, parMap).equipos
    } else {
      if (bolaCompartida) equiposFinales = completarEquiposConPar(teamEquipos, hoyos)
      else setScores(filledScores)
      // UN envío con la clasificación del scorer: respalda y marca pendiente todo (también las tarjetas
      // que el servidor rechazó antes), y P0001 se confirma con la ronda. Sin servidor (o sesión vencida)
      // lo pendiente sigue: no se cierra a medias (caída 04-oct-2026).
      const envio = resolverEnvio(await enviarPendientes(bolaCompartida ? undefined : filledScores, { reintentarRechazados: true }))
      if (envio === 'corta') return
      rondaYaCerrada = envio === 'cerrada'
      const enviarMarcas = timba?.enviarMarcas ?? input.enviarMarcas
      if (enviarMarcas && !(await enviarMarcas())) {
        addToast({ ...AVISO_MARCAS_SIN_ENVIAR, type: 'error', duration: 8000 })
        haptic([30, 60, 30])
        return
      }
      await subirDrivesAntesDeCerrar(supabase, codigo, 'score_grupo_finalize_drives')
      // La compuerta otra vez, justo antes del historial: el envío y las marcas tardan varios segundos con mala señal, y
      // si en ese rato el organizador usó tardíos (o cambió el anotador), el historial guardaría la pantalla vieja y el
      // reintento la dejaría (`duplicada` conserva la primera). Solo lee en tarjetas de torneo con un anotador.
      if (!rondaYaCerrada && (await compuertaDelAnotador(supabase, ronda, ctxCompuerta)) === 'corta') return
    }

    // Historial: SÓLO la tarjeta de quien anota (`esMiTarjeta`, P0 01-oct-2026).
    // Antes se insertaba la de cada jugador con cuenta: la RLS de historical_rounds
    // (own_rounds) rechazaba las ajenas y la ronda NUNCA se cerraba. Los demás con
    // cuenta la guardan con "Guardar en mi historial" en la ronda terminada.
    const anotador = { id: authUserId }
    const ratingsPorTee: RatingsPorTee = new Map()
    // Skins: la tarjeta no va al historial (spec «Cierre de una ronda de skins»: el CHECK de historical_rounds la
    // rechaza y quedaría en «reintentar» para siempre; un hoyo con X no tiene golpes y su ajuste WHS no está resuelto).
    const vaAlHistorial = tarjetaVaAlHistorial(ronda.formato_juego)
    for (const j of vaAlHistorial ? ronda.ronda_libre_jugadores : []) {
      if (!esMiTarjeta(j, anotador?.id)) continue
      // Ronda de equipos de club: el anotador va en el primer equipo solo por estructura, no jugó esa tarjeta.
      // No va a su historial, no mueve su índice ni se le avisa al coach.
      if (vaSoloPorEstructura(equiposFinales, j.id)) continue
      try {
        // Para Scramble/Foursome: usar score del equipo (es el score real de la ronda)
        let playerScores: Record<string | number, number> = filledScores[j.id] ?? {}
        if (bolaCompartida) {
          const equipoDelJugador = equipoQueJuega(equiposFinales, j.id)
          if (equipoDelJugador) playerScores = equipoDelJugador.scores
        }
        const guardado = await guardarTarjetaEnHistorial(supabase, {
          ronda, jugador: j, userId: j.user_id, scores: playerScores, scoresPorJugador: filledScores,
          hoyos, parMap, ratingsPorTee, retiradoDesde: retiros?.[j.id],
        })
        // No jugó ningún hoyo, o la tarjeta es de un torneo que no afecta estadísticas: no entró al historial, no se
        // recalcula el índice ni se anuncia nada.
        if (guardado.status === 'sin_hoyos' || guardado.status === 'no_cuenta') continue
        if (guardado.status === 'duplicada') {
          // Ya guardada (el jugador la finalizó desde su teléfono, o reintento):
          // queda la primera. Se registra para poder auditar si difieren. El índice se
          // recalcula igual: si el primer intento venció el plazo, nadie lo recalculó.
          void captureError(new Error('historical_rounds duplicada'), { context: 'score_grupo_finalize_historical.duplicada', level: 'info', meta: { codigo, jugadorId: j.id } })
        }
        if (guardado.status === 'error' && esTarjetaDeRondaDescartada(guardado)) {
          // P0001: la ronda o el jugador no están. Sólo con la ronda borrada de verdad (la descartaron
          // mientras se guardaba) no queda ronda que cerrar ni tarjeta que reintentar. Sin señal: no se limpia
          // nada, se reintenta. Viva o cerrada: al marcador lo sacaron de la ronda (borrado del torneo o
          // retiro); mover de grupo no da P0001 (sigue el mismo id). Reintentar falla igual.
          const veredicto = await confirmarRondaBorrada(supabase, codigo)
          if (veredicto === 'ronda_borrada') {
            addToast({ ...AVISO_RONDA_NO_EXISTE, type: 'info' })
            limpiarCopiaLocalDeRonda(codigo)
            irA('/dashboard')
            return
          }
          if (veredicto === 'sin_senal') { avisarSinServidor(); return }
          captureError(guardado.error, { context: 'score_grupo_finalize_historical', meta: { codigo, jugadorId: j.id, veredicto } })
          // Viva y a cargo del scorer (creó o administra la ronda): al recargar entra igual, su fila ya no está y
          // el cierre sale. Si no (anotaba como jugador, o la ronda ya está cerrada), no hay nada que recargar.
          const sigueACargo = veredicto === 'ronda_viva' && anotaSinSerJugador(ronda, authUserId)
          addToast({ ...(sigueACargo ? AVISO_GRUPO_CAMBIO : AVISO_YA_NO_ESTAS_EN_LA_RONDA), type: 'error', duration: 8000 })
          return
        }
        if (guardado.status === 'error') {
          // Sólo puede fallar la tarjeta PROPIA (las ajenas ya no se insertan). El botón se libera para
          // reintentar; con la ronda cerrada también se puede desde la ronda terminada ("Guardar en mi
          // historial"), adonde lleva la redirección de ronda cerrada de la página: con `historialPendiente`
          // va ahí aunque la tarjeta sea de un match de copa (la copa no ofrece guardarla).
          captureError(guardado.error, { context: 'score_grupo_finalize_historical' })
          setHistorialPendiente(true)
          addToast({ type: 'error', title: 'Error guardando tu tarjeta', message: 'Tus scores están seguros. Intenta de nuevo.', duration: 5000 })
          return
        }

        // Recalcular índice y nivel del jugador (non-blocking). El error del
        // RPC se reporta (antes se descartaba con `.then(() => {})`): el RPC
        // es SECURITY DEFINER sin `EXCEPTION WHEN OTHERS`, así que lo que
        // falle en la BD llega hasta acá.
        // Tarjeta propia nueva: el coach aprende de la ronda, igual que en el individual.
        if (guardado.status === 'insertada' && guardado.id) avisarAlCoachRondaNueva(guardado.id)
        void recalcularIndiceGolfers(supabase, j.user_id, {
          context: 'score_grupo_finalize.calcular_indice',
          level: 'warning',
          meta: { codigo, userId: j.user_id },
        })
        void actualizarNivelDelJugador(supabase, j.user_id).catch(() => {})
      } catch { /* no bloquear finalización si falla un jugador */ }
    }

    // Cerrada por otro: no se vuelve a cerrar (si la reabrieron entre medio, se cerraría con golpes que no
    // subieron y se borrarían). Los respaldos ya se marcaron arriba.
    if (rondaYaCerrada) { irA(resultadoAlCerrarLaTarjeta(codigo, input.torneo)); return }

    // Finalizar ronda
    const { error: updateErr } = await finalizarRondaLibre(supabase, codigo, {
      jugadorId: ronda.ronda_libre_jugadores[0]?.id, selloTardios: input.anotadorDeLaTarjeta?.selloPintado,
    })
    if (esRechazoPorTardiosUsados(updateErr)) {
      // El organizador usó tardíos entre la 2ª compuerta (antes del historial) y este cierre: no cerró. Se repinta y se
      // vuelve a finalizar. Si la tarjeta propia ya entró al historial, quedó con los valores de antes del uso y el
      // reintento da `duplicada` (queda la primera): se registra para auditarla. Si lo usó durante el envío, el envío
      // pudo pisar lo usado (residual documentado en la migración 20261207100000).
      void captureError(new Error('finalizar_ronda_libre rechazado: tardíos usados'), {
        level: 'warning', context: 'score_grupo_finalize.tardios_usados', meta: { codigo },
      })
      addToast({ ...AVISO_FINALIZAR_TARDIOS_USADOS, type: 'info', duration: 7000 })
      haptic([30, 60, 30])
      void input.anotadorDeLaTarjeta?.alUsarseTardios?.()
      return
    }
    if (esRechazoPorFaltaDeHandicap(updateErr)) {
      // No cerró: falta el hándicap de un equipo de club. Si este teléfono ya ve cuál, se abre la hoja; si lo que
      // veía estaba atrasado, se avisa y se relee la ronda para que aparezca «Poner hándicap» en ese equipo. Nunca se
      // navega a «terminada». Los golpes ya subieron: con el número escrito, volver a tocar Finalizar cierra.
      if (!input.handicap?.pedirSiFalta(teamEquipos)) {
        addToast({ ...AVISO_FALTA_HANDICAP_DE_UN_EQUIPO, type: 'error', duration: 8000 })
        void input.recargar?.()
      }
      return
    }
    if (esCierreQueNoCerroLaTarjeta(updateErr)) {
      // Tarjeta de torneo: la anota otro (el cambio llegó entre la compuerta y el cierre) o se venció la sesión. La
      // ronda sigue en curso: no se navega a «terminada» ni se reporta como error (es el flujo del cambio de anotador).
      if (esRechazoDeTarjetaAjena(updateErr)) {
        addToast({ ...AVISO_FINALIZAR_OTRO_ANOTADOR, type: 'info', duration: 7000 })
        input.anotadorDeLaTarjeta?.alCambiarElAnotador()
      } else {
        addToast({ ...AVISO_FINALIZAR_SIN_SESION, type: 'error', duration: 8000 })
      }
      return
    }
    if (updateErr && !esRechazoDelCierre(updateErr)) {
      // Sin una respuesta firme (sin red, plazo vencido, 5xx) no sabemos si cerró: no se
      // navega a "terminada" en falso. Reintentar es seguro: el historial es idempotente
      // y el cierre devuelve P0002 si ya cerró.
      captureError(updateErr, { context: 'score_grupo_finalize_update_estado', level: 'warning' })
      avisarSinServidor()
      return
    }
    // Cerrada por este finalizar: la copia del grupo ya subió entera y se borra; los respaldos sin subir
    // del scorer individual se marcan (no se borran). Cerrada por otro (P0002): lo pendiente se guarda.
    if (!updateErr) cerrarCopiaLocalAlFinalizar(codigo)
    else if (updateErr.code === RONDA_ERRCODE.FINALIZED) marcarRespaldosDeRondaCerrada(codigo)
    if (updateErr) {
      // Respuesta firme del servidor (ya cerrada, sin permiso): no hay nada que reintentar.
      captureError(updateErr, { context: 'score_grupo_finalize_update_estado' })
    }
    irA(resultadoAlCerrarLaTarjeta(codigo, input.torneo))
  }

  return { finalizeRound, finalizing, historialPendiente, confirmFinalize, setConfirmFinalize, discardRound, discarding, descarteCerrado, showDiscardConfirm, setShowDiscardConfirm, cierreEnCurso }
}
