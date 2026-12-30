'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavegarDelMotor, type OpcionesDelMotor } from './navegar-del-motor'
import { useRefreshOnResume } from '@/hooks/ronda/useRefreshOnResume'
import { useHoleNavigation } from '@/hooks/ronda/useHoleNavigation'
import { useResumenAlDejarElHoyo } from '@/hooks/ronda/useResumenAlDejarElHoyo'
import { useBeforeUnloadWarning } from '@/hooks/ronda/useBeforeUnloadWarning'
import { type Jugador } from '@/types/ronda'
import { isSharedBallFormat } from '@/golf/formats'
import { liberaEquipos } from '@/golf/ronda-libre/anotador-de-equipo'
import { haptic } from '@/lib/ronda/helpers'
import { saveGroupScores, hayPendientes } from '@/lib/ronda/score-storage'
import { useFrenoPorDrive } from './useFrenoPorDrive'
import { useRondaGrupoData } from './useRondaGrupoData'
import { useEnviarAlReconectar } from './useEnviarAlReconectar'
import { useParAutomaticoDelCelular } from './useParAutomaticoDelCelular'
import { usePasoDeHoyo } from './usePasoDeHoyo'
import { useHoyoDado } from './useHoyoDado'
import { useAnotadorDeEquipo } from './useAnotadorDeEquipo'
import { useAnotadorVigente } from './useAnotadorVigente'
import { useTarjetaDeVuelta } from './useTarjetaDeVuelta'
import { useGrupoScoreSave } from './useGrupoScoreSave'
import { useTeamScoreSave } from './useTeamScoreSave'
import { useDrivesDelScorer } from './useDrivesDelScorer'
import { useFinalizeGrupo } from './useFinalizeGrupo'
import { useTerminarEquipo } from './useTerminarEquipo'
import { useHandicapDeEquipo } from './useHandicapDeEquipo'
import { useIrAlResultadoSiCerrada } from './useIrAlResultadoSiCerrada'
import { useMatchPlayState } from '../../hooks/useMatchPlayState'
import { useCierreDelCruce } from '../../hooks/useCierreDelCruce'
import { useGrupoScoreboard } from './useGrupoScoreboard'
import { accionesDeLaTarjeta, cerrarSinFrenos, tarjetaCongelada } from './tarjeta-congelada'
import { esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { esFormatoSkins } from '@/golf/formats/skins/clave'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { FUERA_DEL_HOYO } from '@/golf/formats/skins/motor'
import { useValorDelHoyoSkins } from './useValorDelHoyoSkins'
import { useTimbaDelScorer } from './useTimbaDelScorer'
import { type PestanaDeLaTimba } from '../../components/timba/PestanasDeLaTimba'
import { scorerConPestanas } from '../components/TablaEnVivoDelScorer'
import { useRetirosDelScorer } from './useRetirosDelScorer'
import { useRetomarConLosRetiros } from './useRetomarConLosRetiros'
import { useReleerSiCambianLosJugadoresDelSkins } from './useReleerSiCambianLosJugadoresDelSkins'
import { golpesAlConfirmarElHoyo } from './relleno-del-hoyo'
import { origenSegunSuTorneo } from '@/golf/ronda-libre/permisos'

const SIN_JUGADORES: Jugador[] = []

/**
 * Motor de una tarjeta de grupo (`ronda_libre` con `codigo`): carga, guardado, cola sin señal, turno del anotador,
 * hoyo en pantalla, retiros, timba, cierre. Sin render: la vista es `VistaDelScorerDeGrupo`. Un motor por código:
 * quien lo monte con otro `codigo` lo monta de cero (key), para no mezclar golpes entre rondas.
 */
export function useMotorDeTarjeta(codigo: string, opciones: OpcionesDelMotor = {}) {
  const navegar = useNavegarDelMotor(opciones.navegar)

  const {
    ronda, loading, loadError, currentHole, setCurrentHole,
    scores, setScores, scoresRef, fuera, setFuera, fueraRef, parMap, holeDataMap, playerHcp, playerDisplayHcp, sinIndice,
    teamEquipos, setTeamEquipos, anotadorNombre, authUserId, conexion, golpesSinSubir,
    unCelularPorEquipo, equiposDeOtroCelular, eleccion, recargar, recargarTrasDejarEquipo, torneo,
    turnoPintado, selloPintado, repintando, repintarDesdeElServidor,
  } = useRondaGrupoData(codigo, opciones)
  // Un celular por equipo: elegir equipo, liberar uno de otro celular y no pisar nunca lo suyo.
  const anotador = useAnotadorDeEquipo({ codigo, recargar, recargarTrasDejarEquipo, navegar })
  const porCelular = useMemo(
    () => unCelularPorEquipo ? { ajenos: equiposDeOtroCelular, alPerderEquipo: () => { void recargar() } } : undefined,
    [unCelularPorEquipo, equiposDeOtroCelular, recargar],
  )
  // Un celular por equipo: solo el creador libera equipos (y nadie finaliza: cada uno termina su equipo). En cualquier
  // otra ronda, sin cambio.
  const liberaEsteCelular = !ronda || liberaEquipos(ronda, [...teamEquipos, ...equiposDeOtroCelular], authUserId)

  // Al volver de background (WhatsApp, etc.), forzar re-render para que la UI
  // no se quede frozen por WebSockets muertos (post-mortem 30-ago-2026).
  const [, forceUpdate] = useState(0)
  useRefreshOnResume(useCallback(() => forceUpdate(n => n + 1), []))

  // Hoyos de la ronda en orden de juego (fuente única: hoyosDeLaRonda) + navegación.
  const nav = useHoleNavigation({
    hoyoInicio: ronda?.hoyo_inicio ?? 1,
    totalHoles: ronda?.holes ?? 18,
    currentHole,
    setCurrentHole,
  })
  const { ordenHoyos, currentHoleIdx, isLastHole } = nav

  // Skins: la X («Fuera del hoyo») vive aparte de los golpes. Fuera del skins no hay tecla ni mapa.
  const esSkins = esFormatoSkins(ronda?.formato_juego)
  const fueraDelHoyo = useMemo(() => (esSkins ? { setFuera, fueraRef } : undefined), [esSkins, setFuera, fueraRef])
  const fueraSkins = esSkins ? fuera : undefined
  // Tarjeta de torneo con un anotador: si el organizador la pasa a otro teléfono, este deja de anotar.
  const tarjeta = useAnotadorVigente({ ronda, codigo, userId: authUserId, turnoPintado })
  const anotadorDeLaTarjeta = useMemo(
    () => ({ estado: tarjeta.estado, alCambiarElAnotador: tarjeta.releer, turno: tarjeta.turno }),
    [tarjeta.estado, tarjeta.releer, tarjeta.turno],
  )
  // Los cierres (Finalizar / Terminar) leen el anotador antes de cerrar y comparan con el turno y el sello pintados.
  const anotadorDelCierre = { turnoPintado, selloPintado, alCambiarElAnotador: tarjeta.releer, alUsarseTardios: () => repintarDesdeElServidor('tardios') }
  // Se la devolvieron (A→B→A, por turno) o el organizador usó tardíos (sello): repinta desde el servidor antes de seguir.
  useTarjetaDeVuelta({
    estado: tarjeta.estado, turno: tarjeta.turno, turnoPintado, repintando, hayPendientes: hayPendientes(codigo), repintar: repintarDesdeElServidor,
    sello: tarjeta.selloTardios, selloPintado,
  })
  const { saveStatus, guardados, hasUnsaved, setHasUnsaved, handleScoreChange, saveAllScores, programarEnvio, enviarYa, pendienteDeEnvio, rondaCerrada, rondaNoExiste, sesionPerdida, rechazoFirmeVigente } =
    useGrupoScoreSave({ ronda, codigo, setScores, scoresRef, parMap, teamEquipos, unCelularPorEquipo: porCelular, fueraDelHoyo, alFaltarUnJugador: recargar, anotador: anotadorDeLaTarjeta })
  // La ronda se borró mientras se anotaba: el guardado ya avisó y limpió la copia local.
  useEffect(() => {
    if (rondaNoExiste) navegar('/dashboard', { motivo: 'borrada' })
  }, [rondaNoExiste, navegar])
  // Con servidor (al abrir o al reconectar), enviar lo que quedó sólo en el teléfono.
  useEnviarAlReconectar({ loading, conexion, hasUnsaved, golpesSinSubir, enviar: saveAllScores })
  // Match play: mismo cálculo que el scorer individual y el historial (`matchDeLaRonda`).
  const { isMatchPlay, matchResult } = useMatchPlayState({ ronda, scores, holeDataMap, playerHcp })
  const jugadores = ronda?.ronda_libre_jugadores ?? SIN_JUGADORES
  // Un resumen por hoyo para quienes siguen la ronda (no uno por guardado): al dejar el hoyo, con lo pendiente enviado.
  useResumenAlDejarElHoyo({ codigo, activo: !loading && !rondaCerrada, currentHoleIdx, enviarPendiente: enviarYa, jugadorId: jugadores[0]?.id, sinEnviar: pendienteDeEnvio })
  // Timba libre: puntos, marcas y retiros (todo de GET /juego). En un skins, solo sus puntos especiales. Fuera de
  // los dos no pide nada.
  const esTimba = esFormatoPersonalizado(ronda?.formato_juego)
  // Timba y Skins (`esJuegoConPlata`): puntos especiales, retiros y cierre sin pares inventados. Una sola fuente.
  const conPuntosEspeciales = esJuegoConPlata(ronda?.formato_juego)
  const [pestana, setPestana] = useState<PestanaDeLaTimba>('tarjeta')
  // Timba y bola compartida (scramble, foursome): «Scorecard» / «Leaderboard» arriba (Juanjo, 26-nov). Best ball no:
  // sus golpes viven por jugador en `scores` y la tabla del espectador los lee de la ronda cargada (revisión Fable).
  const conPestanas = scorerConPestanas(ronda?.formato_juego, esTimba)
  const enTablaEnVivo = conPestanas && !esTimba && pestana === 'juego'
  const timba = useTimbaDelScorer({
    codigo, activo: conPuntosEspeciales, conexion, jugadores, scores, firma: String(guardados),
    // Sin par conocido no se inventa: el greenie (solo par 3) no se ofrece.
    currentHole, ordenHoyos, par: parMap[currentHole], fuera: fueraSkins,
  })
  const parAutomatico = useParAutomaticoDelCelular({ codigo, unCelularPorEquipo, ronda, teamEquipos, equiposDeOtroCelular, authUserId })
  // Retiros (Timba/Skins y WD de una tarjeta de torneo, frente D2): no frenan ni se rellenan con par. Una sola fuente.
  const retiro = useRetirosDelScorer({ timba: conPuntosEspeciales ? timba : null, torneo, formato: ronda?.formato_juego, esMatchPlay: isMatchPlay,
    jugadores, scores, equipos: teamEquipos, ordenHoyos, retirarEnLaTimba: timba.marcas.retirar, recargar, ...parAutomatico })
  // `noConfirmanElHoyo` llega resuelto (undefined = sinPar ya aplicado en `equiposQueNoSeTocan`): una sola regla.
  const { sinParAutomatico, noConfirmanElHoyo } = retiro
  // Cruce de una llave: cómo queda al cerrar (el último hoyo confirmado, sin terminar o no). Lo mismo para la hoja, el
  // freno y el cierre.
  const cruce = useCierreDelCruce({ esCruceDeLlave: torneo?.esCruceDeLlave === true, ronda, scores, holeDataMap, playerHcp, parMap, ordenHoyos,
    hoyoEnPantalla: currentHole, matchResult, retiros: retiro.retiros, fuera: fueraSkins })
  const { handleTeamScoreChange, confirmarHoyo, completarEquiposConPar, foursomeInvertido, toggleFoursomeInvertido } =
    useTeamScoreSave({ codigo, parMap, teamEquipos, setTeamEquipos, setHasUnsaved, programarEnvio, enviarYa, sinParAutomatico, noConfirmanElHoyo })
  // Skins editado en otro lado: la vista trae los jugadores nuevos y la ronda en pantalla, los viejos → se relee.
  useReleerSiCambianLosJugadoresDelSkins({ vista: esSkins ? timba.vistaSkins : null, jugadores: ronda?.ronda_libre_jugadores, recargar })
  // «Vale N skins»: el mismo cálculo que la tabla en vivo, con los mismos retiros.
  const valorSkins = useValorDelHoyoSkins({ ronda: esSkins ? ronda : null, scores, fuera: fueraSkins, retiros: esSkins ? timba.retiros : undefined, currentHole })
  // Con un retirado, el hoyo de la carga no sabe del retiro: al llegar los retiros, el scorer va al hoyo que falta.
  // Abrir "Finalizar" a propósito NO cuenta como interacción: si el salto llega con la hoja abierta, la hoja se
  // recalcula con el mismo estado que usará finalizeRound (el hoyo que de verdad falta), que es lo correcto.
  const { marcarInteraccion } = useRetomarConLosRetiros({
    ronda, listo: !loading, scores, equipos: teamEquipos, currentHole, setCurrentHole,
    // Timba/Skins: cuando llega GET /juego. Torneo: el WD de los inscritos (llega con la carga; undefined = no se sabe).
    retiros: conPuntosEspeciales ? (timba.juego.estado === 'ok' ? timba.retiros : null) : retiro.deTorneo ? retiro.retiros : null,
    equiposRetirados: retiro.equiposRetirados,
  })
  // Equipos de club en neto: el hándicap del club se escribe en la ronda; cerrar lo exige.
  const handicap = useHandicapDeEquipo({ ronda, codigo, authUserId, setTeamEquipos, recargar })
  const { finalizeRound, finalizing, historialPendiente, confirmFinalize, setConfirmFinalize, discardRound, discarding, descarteCerrado, showDiscardConfirm, setShowDiscardConfirm, cierreEnCurso } =
    useFinalizeGrupo({ handicap, recargar, torneo, anotadorDeLaTarjeta: anotadorDelCierre, navegar,
      ronda, codigo, hoyos: ordenHoyos, scores, setScores, parMap, teamEquipos, completarEquiposConPar, matchResult, cruce,
      authUserId, enviarPendientes: saveAllScores, fuera: fueraSkins, retirosDelTorneo: retiro.deTorneo ? retiro.retiros : undefined,
      // Timba y Skins: al cerrar no se inventan pares (solo el hoyo en pantalla, si alguien lo anotó) ni desde un retiro.
      timba: conPuntosEspeciales ? { retiros: timba.retiros, enviarMarcas: timba.marcas.enviarPendientes, hoyoEnPantalla: currentHole } : undefined,
    })
  // Un celular por equipo: «Terminar mi equipo» en vez de Finalizar (la ronda se cierra sola con el último equipo).
  const { terminar, terminando, confirmarTerminar, setConfirmarTerminar } = useTerminarEquipo({
    ronda, codigo, hoyos: ordenHoyos, teamEquipos, authUserId, hoyoEnPantalla: currentHole,
    // `par` es el del hoyo en pantalla (`useGrupoScoreboard`, más abajo): se lee al tocar, no al renderizar.
    confirmarHoyoEnPantalla: () => confirmarHoyo(currentHole, par), completarEquiposConPar, enviarPendientes: saveAllScores, cierreEnCurso, recargar,
    handicap, anotadorDeLaTarjeta: anotadorDelCierre, navegar,
  })
  const cerrando = finalizing || terminando
  // La tarjeta ya no es de este teléfono: con la ronda cerrada se queda en su pantalla (dice qué no entró).
  useIrAlResultadoSiCerrada({
    rondaCerrada, finalizing: cerrando || tarjeta.estado !== 'anota', codigo, torneo, historialPendiente, ronda, userId: authUserId, scores, equipos: teamEquipos, navegar,
  })
  // Con el aviso de sesión, "Iniciar sesión" navega a propósito y los golpes quedan en el teléfono: sin advertencia.
  useBeforeUnloadWarning(hasUnsaved && !sesionPerdida)
  // Mientras se finaliza o se descarta, o mientras cambia quién anota un equipo: ni golpes, ni finalizar, ni descartar (`tarjetaCongelada`).
  const congelada = tarjetaCongelada({ finalizing, discarding, anotadorEnCurso: anotador.enCurso, terminando, repintando })
  // Drives del scramble (solo los equipos que los anotan; en el resto, nada cambia).
  const drivesDe = useDrivesDelScorer({
    codigo, drivesMinimo: ronda?.drives_minimo ?? null, teamEquipos, setTeamEquipos, ordenHoyos, currentHole, conexion, deshabilitado: congelada, turnoPintado,
  })

  const board = useGrupoScoreboard({
    ronda, jugadores, scores, parMap, holeDataMap, playerHcp, equipos: teamEquipos, ordenHoyos, currentHole, isLastHole, matchResult,
    retiros: retiro.retiros, equiposRetirados: retiro.equiposRetirados, sinParAutomatico, fuera: fueraSkins, cruce,
  })
  const {
    totalHoles, par, holeData, modoJuego, formatoJuego, modoLabel, showNetStableford,
    siAllocByHole, getDotHcp, holesWithScores, maxThru, canFinalize, hoyosPorMarcar, hoyosSinAnotar, cruceSinTerminar, cruceQuedoEnElHoyo, matchDeLaHoja, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba, getPlayerTotal, maxStrokesOnHole, strokesEnHoyo, bestBall,
    hoyoCompleto, hoyoConGolpe, muestraGolpesPorHoyo, totalesDeEquipo,
  } = board


  /**
   * Confirma el hoyo en pantalla sin avanzar: bola compartida → `confirmarHoyo`; individuales → par a quien falte
   * (`golpesAlConfirmarElHoyo`), respaldo local y envío en segundo plano. Hoyo fuera de la ronda: no hace nada.
   */
  const confirmarHoyoEnPantalla = async (): Promise<void> => {
    if (!ronda || currentHoleIdx < 0) return
    if (isSharedBallFormat(formatoJuego)) {
      // Confirma el valor en pantalla (`confirmarHoyo`): los equipos que este celular confirma sin golpes en el hoyo → par.
      await confirmarHoyo(currentHole, par)
      return
    }
    const updatedScores = golpesAlConfirmarElHoyo({
      formato: formatoJuego, jugadores, scores, hoyo: currentHole, par, retiros: retiro.retiros, ordenHoyos, fuera: fueraSkins, matchResult,
    })
    setScores(updatedScores)
    setHasUnsaved(true)
    saveGroupScores(codigo, updatedScores)
    // Respaldo local ya hecho (arriba): se avanza SIN esperar al servidor. Caída
    // del 04-oct-2026: con la base respondiendo en 20-80 s, "Siguiente" quedaba
    // congelado minutos. El envío sigue en segundo plano y se reintenta solo.
    void saveAllScores(updatedScores)
  }

  const pasarAlSiguienteHoyo = async () => {
    if (!ronda) return
    haptic(30)
    // Hoyo fuera de la ronda: sólo se mueve al primero de la ronda, sin rellenar ni guardar.
    if (currentHoleIdx < 0) { nav.advanceHole(); return }
    await confirmarHoyoEnPantalla()
    nav.advanceHole()
  }
  // Golpes y «Siguiente» pasan por la tarjeta congelada (finalizando o cambiando quién anota): ver `accionesDeLaTarjeta`.
  const { anotar, anotarEquipo, siguiente: goToNextHole } = accionesDeLaTarjeta({
    congelada, marcarInteraccion, pasarAlSiguienteHoyo,
    anotarJugador: (jugadorId, delta) => handleScoreChange(jugadorId, currentHole, delta),
    anotarEquipo: (equipoId, delta) => handleTeamScoreChange(equipoId, currentHole, delta),
  })
  const freno = useFrenoPorDrive({
    equipos: teamEquipos, noConfirmanElHoyo, drivesDe, activo: !congelada && !rondaCerrada, currentHole, setCurrentHole, ordenHoyos,
  })
  // Tarjeta de torneo: el cierre frena en los hoyos que nadie confirmó. Sin saber (sin red ni copia) = torneo: conservador, aceptado.
  const paso = usePasoDeHoyo({ esTarjetaDeTorneo: origenSegunSuTorneo(torneo) !== 'suelta', activo: !congelada && !rondaCerrada, currentHole, setCurrentHole, formato: formatoJuego, equipos: teamEquipos,
    noConfirmanElHoyo, sinParAutomatico, jugadores, scores, retiros: retiro.retiros, ordenHoyos, fuera: fueraSkins, matchResult, cruce })
  const hoyoDadoDe = useHoyoDado( // match de 2: «Gana el hoyo» (Regla 3.2b)
    { codigo, matchResult, currentHole, jugadores, scoresRef, setScores, setHasUnsaved, enviar: saveAllScores, congelada, marcarInteraccion })
  const siguienteConDrive = () => freno.frenaEnPantalla() ? undefined : goToNextHole()
  const cerrarSiNoFrena = (cerrar: () => Promise<unknown>, alFrenar?: () => void) => cerrarSinFrenos([paso.frenaAlCerrar, freno.frenaAlCerrar], () => { void cerrar() }, alFrenar)

  return {
    codigo, ronda, loading, loadError, eleccion, anotador, conexion, tarjeta, pendienteDeEnvio, sesionPerdida, rondaCerrada, rechazoFirmeVigente,
    holeData, maxThru, saveStatus, hasUnsaved, currentHole, setCurrentHole, modoLabel, anotadorNombre, totalHoles,
    conPuntosEspeciales, timba, conPestanas, pestana, setPestana, esTimba, esSkins, enTablaEnVivo,
    teamEquipos, equiposDeOtroCelular, torneo, parMap, holeDataMap, playerHcp, playerDisplayHcp, sinIndice,
    finalizing, cerrando, congelada, repintando, marcarInteraccion, retiro, nav, ordenHoyos, currentHoleIdx, isLastHole,
    hoyoCompleto, hoyoConGolpe, par, muestraGolpesPorHoyo, maxStrokesOnHole, unCelularPorEquipo, liberaEsteCelular,
    valorSkins, authUserId, scores, fueraSkins, recargar, saveAllScores, bestBall, jugadores, modoJuego, formatoJuego,
    anotar, anotarEquipo, totalesDeEquipo, foursomeInvertido, toggleFoursomeInvertido, drivesDe, freno, paso, handicap,
    getPlayerTotal, holesWithScores, getDotHcp, isMatchPlay, matchResult, strokesEnHoyo, siAllocByHole, showNetStableford,
    hoyoDadoDe, hoyosSinAnotar, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba,
    hoyosPorMarcar, cruceSinTerminar, cruceQuedoEnElHoyo, matchDeLaHoja, canFinalize, siguienteConDrive, cerrarSiNoFrena, confirmarHoyoEnPantalla,
    terminar, finalizeRound, confirmFinalize, setConfirmFinalize, confirmarTerminar, setConfirmarTerminar,
    descarteCerrado, showDiscardConfirm, setShowDiscardConfirm, discarding, discardRound,
  }
}

/** Todo lo que una tarjeta de grupo expone a su vista (y, en la copa, al contenedor que monta un motor por ronda). */
export type MotorDeTarjeta = ReturnType<typeof useMotorDeTarjeta>
