'use client'

import { addToast } from '@/hooks/useToast'
import { marcarEquipoTomado } from '@/lib/ronda/equipos-tomados'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { BrandedLoading } from '@/components/ronda/BrandedLoading'
import { ScorerMessageScreen } from '@/components/ronda/ScorerMessageScreen'
import { AvisoNoMolestar } from '@/components/ronda/AvisoNoMolestar'
import { AvisoTarjetaCompleta } from '@/components/ronda/AvisoTarjetaCompleta'
import { ConfirmarFinalizarHoja } from '@/components/ronda/ConfirmarFinalizarHoja'
import { hojaFinalizarSkins, hojaFinalizarTimba, hojaTerminarEquipo, textoConfirmarFinalizar, TEXTO_TARJETA_COMPLETA_EQUIPO } from '@/components/ronda/finalizar-copy'
import { useScorerPageView } from '@/hooks/ronda/useScorerPageView'
import { claveAvisoAntesDeEmpezar, claveAvisoRondaLibre } from '@/hooks/ronda/useAvisoNoMolestar'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'
import { useRefreshOnResume } from '@/hooks/ronda/useRefreshOnResume'
import { useHoleNavigation } from '@/hooks/ronda/useHoleNavigation'
import { useBeforeUnloadWarning } from '@/hooks/ronda/useBeforeUnloadWarning'
import { getYardajeForTee, type Jugador } from '@/types/ronda'
import { isTeamFormat, isSharedBallFormat } from '@/golf/formats'
import { puedeDescartarRonda } from '@/golf/ronda-libre/permisos'
import { jugadoresQueSiguienteRellena } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { liberaEquipos, nombreDelCreador } from '@/golf/ronda-libre/anotador-de-equipo'
import { haptic } from '@/lib/ronda/helpers'
import { saveGroupScores, hayPendientes } from '@/lib/ronda/score-storage'
import { BestBallTeamCard } from './components/BestBallTeamCard'
import { GrupoScorerHeader } from './components/GrupoScorerHeader'
import { HoleProgressRow } from './components/HoleProgressRow'
import { GrupoHoleInfoRow } from './components/GrupoHoleInfoRow'
import { CompartirEnJuego } from '@/components/ronda/CompartirEnJuego'
import { enlacesDeRondaLibre } from '@/components/ronda/OpcionesParaCompartir'
import { SharedBallTeamCard } from './components/SharedBallTeamCard'
import { useFrenoPorDrive } from './hooks/useFrenoPorDrive'
import { PlayerScoreCard } from './components/PlayerScoreCard'
import { GrupoNavBar } from './components/GrupoNavBar'
import { DiscardRoundModal } from './components/DiscardRoundModal'
import { ConexionScorerBanner } from './components/ConexionScorerBanner'
import { BarraDeGuardado } from './components/BarraDeGuardado'
import { useGuardarParaSinSenal } from '@/hooks/useGuardarParaSinSenal'
import { ElegirEquipo } from './components/ElegirEquipo'
import { EquiposDeOtroCelular } from './components/EquiposDeOtroCelular'
import { DejarEsteEquipo } from './components/DejarEsteEquipo'
import { useRondaGrupoData } from './hooks/useRondaGrupoData'
import { useEnviarAlReconectar } from './hooks/useEnviarAlReconectar'
import { useParAutomaticoDelCelular } from './hooks/useParAutomaticoDelCelular'
import { usePasoDeHoyo } from './hooks/usePasoDeHoyo'
import { useHoyoDado } from './hooks/useHoyoDado'
import { useAnotadorDeEquipo } from './hooks/useAnotadorDeEquipo'
import { entregaDeLaTarjeta, useAnotadorVigente } from './hooks/useAnotadorVigente'
import { TarjetaEnOtroTelefono } from './components/TarjetaEnOtroTelefono'
import { useTarjetaDeVuelta } from './hooks/useTarjetaDeVuelta'
import { useGrupoScoreSave } from './hooks/useGrupoScoreSave'
import { useTeamScoreSave } from './hooks/useTeamScoreSave'
import { useDrivesDelScorer } from './hooks/useDrivesDelScorer'
import { useFinalizeGrupo } from './hooks/useFinalizeGrupo'
import { useTerminarEquipo } from './hooks/useTerminarEquipo'
import { useHandicapDeEquipo } from './hooks/useHandicapDeEquipo'
import { HandicapDeEquipoSheet } from './components/HandicapDeEquipoSheet'
import { useIrAlResultadoSiCerrada } from './hooks/useIrAlResultadoSiCerrada'
import { useMatchPlayState } from '../hooks/useMatchPlayState'
import { useGrupoScoreboard } from './hooks/useGrupoScoreboard'
import { accionesDeLaTarjeta, cerrarSinFrenos, tarjetaCongelada } from './hooks/tarjeta-congelada'
import { teeDelJugador } from '@/golf/ronda-libre/tee-del-jugador'
import { llevaHandicapDeClub } from '@/golf/ronda-libre/equipos-de-club'
import { esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { esFormatoSkins } from '@/golf/formats/skins/clave'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { FUERA_DEL_HOYO } from '@/golf/formats/skins/motor'
import { useValorDelHoyoSkins } from './hooks/useValorDelHoyoSkins'
import { useTimbaDelScorer } from './hooks/useTimbaDelScorer'
import { EditarSkinsDelScorer } from './components/EditarSkinsDelScorer'
import { PestanasDeLaTimba, PANEL_DE_PESTANA, ETIQUETAS_DE_EQUIPOS, type PestanaDeLaTimba } from '../components/timba/PestanasDeLaTimba'
import { TablaEnVivoDelScorer, scorerConPestanas } from './components/TablaEnVivoDelScorer'
import { PanelDelJuego } from '../components/timba/PanelDelJuego'
import { PuntosEspecialesDelHoyo } from '../components/PuntosEspecialesDelHoyo'
import { RetiroDeJugadores } from '../components/timba/RetiroDeJugadores'
import { HojaDeRetiro } from '../components/timba/HojaDeRetiro'
import { BotonSeRetiro, DETALLE_RETIRO_TORNEO, FilaDelRetirado } from './components/RetiroEnLaTarjeta'
import { useRetirosDelScorer } from './hooks/useRetirosDelScorer'
import { useRetomarConLosRetiros } from './hooks/useRetomarConLosRetiros'
import { useReleerSiCambianLosJugadoresDelSkins } from './hooks/useReleerSiCambianLosJugadoresDelSkins'
import { AvisoMarcasRechazadas } from '../components/timba/AvisoMarcasRechazadas'

const SIN_JUGADORES: Jugador[] = []
/** Padding superior del panel Juego: el encabezado fijo de la tabla sube lo mismo para pegarse al borde. */
const PADDING_PANEL_JUEGO_PX = 16

/* ── Main ── */
/**
 * Un scorer por ronda: con otro `codigo` se monta de cero (key). Sin la key, refs y estado de la ronda anterior
 * (cargada, eligiendo, golpes, equipos) sobrevivirían al cambio y la carga nueva mezclaría golpes entre rondas.
 */
export default function ScoreGrupoPage() {
  const codigo = useParams().codigo as string
  return <ScorerDeGrupo key={codigo} />
}

function ScorerDeGrupo() {
  const params = useParams()
  const router = useRouter()
  const codigo = params.codigo as string
  useScorerPageView('/score-grupo', codigo)
  // Sin señal tras una recarga (pestaña descartada en la cancha): el scorer abre igual (`public/sw-sin-senal.js`).
  useGuardarParaSinSenal()

  const {
    ronda, loading, loadError, currentHole, setCurrentHole,
    scores, setScores, scoresRef, fuera, setFuera, fueraRef, parMap, holeDataMap, playerHcp, playerDisplayHcp,
    teamEquipos, setTeamEquipos, anotadorNombre, authUserId, conexion, golpesSinSubir,
    unCelularPorEquipo, equiposDeOtroCelular, eleccion, recargar, recargarTrasDejarEquipo, torneo,
    turnoPintado, repintando, repintarDesdeElServidor,
  } = useRondaGrupoData(codigo)
  // Un celular por equipo: elegir equipo, liberar uno de otro celular y no pisar nunca lo suyo.
  const anotador = useAnotadorDeEquipo({ codigo, recargar, recargarTrasDejarEquipo })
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
  // Los cierres (Finalizar / Terminar) leen el anotador antes de cerrar y comparan con el turno pintado.
  const anotadorDelCierre = { turnoPintado, alCambiarElAnotador: tarjeta.releer }
  // Se la devolvieron (A→B→A, por turno): repinta desde el servidor (lo que anotó el otro) antes de seguir anotando.
  useTarjetaDeVuelta({
    estado: tarjeta.estado, turno: tarjeta.turno, turnoPintado, repintando, hayPendientes: hayPendientes(codigo), repintar: repintarDesdeElServidor,
  })
  const { saveStatus, guardados, hasUnsaved, setHasUnsaved, pendingScoreConfirm, handleScoreChange, saveAllScores, programarEnvio, enviarYa, pendienteDeEnvio, rondaCerrada, rondaNoExiste, sesionPerdida } =
    useGrupoScoreSave({ ronda, codigo, currentHole, setScores, scoresRef, parMap, teamEquipos, unCelularPorEquipo: porCelular, fueraDelHoyo, alFaltarUnJugador: recargar, anotador: anotadorDeLaTarjeta })
  // La ronda se borró mientras se anotaba: el guardado ya avisó y limpió la copia local.
  useEffect(() => {
    if (rondaNoExiste) router.push('/dashboard')
  }, [rondaNoExiste, router])
  // Con servidor (al abrir o al reconectar), enviar lo que quedó sólo en el teléfono.
  useEnviarAlReconectar({ loading, conexion, hasUnsaved, golpesSinSubir, enviar: saveAllScores })
  // Match play: mismo cálculo que el scorer individual y el historial (`matchDeLaRonda`).
  const { isMatchPlay, matchResult } = useMatchPlayState({ ronda, scores, holeDataMap, playerHcp })
  const jugadores = ronda?.ronda_libre_jugadores ?? SIN_JUGADORES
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
    useFinalizeGrupo({ handicap, recargar, torneo, anotadorDeLaTarjeta: anotadorDelCierre,
      ronda, codigo, hoyos: ordenHoyos, scores, setScores, parMap, teamEquipos, completarEquiposConPar, matchResult,
      authUserId, enviarPendientes: saveAllScores, fuera: fueraSkins, retirosDelTorneo: retiro.deTorneo ? retiro.retiros : undefined,
      // Timba y Skins: al cerrar no se inventan pares (solo el hoyo en pantalla, si alguien lo anotó) ni desde un retiro.
      timba: conPuntosEspeciales ? { retiros: timba.retiros, enviarMarcas: timba.marcas.enviarPendientes, hoyoEnPantalla: currentHole } : undefined,
    })
  // Un celular por equipo: «Terminar mi equipo» en vez de Finalizar (la ronda se cierra sola con el último equipo).
  const { terminar, terminando, confirmarTerminar, setConfirmarTerminar } = useTerminarEquipo({
    ronda, codigo, hoyos: ordenHoyos, teamEquipos, authUserId, hoyoEnPantalla: currentHole,
    // `par` es el del hoyo en pantalla (`useGrupoScoreboard`, más abajo): se lee al tocar, no al renderizar.
    confirmarHoyoEnPantalla: () => confirmarHoyo(currentHole, par), completarEquiposConPar, enviarPendientes: saveAllScores, cierreEnCurso, recargar,
    handicap, anotadorDeLaTarjeta: anotadorDelCierre,
  })
  const cerrando = finalizing || terminando
  // La tarjeta ya no es de este teléfono: con la ronda cerrada se queda en su pantalla (dice qué no entró).
  useIrAlResultadoSiCerrada({
    rondaCerrada, finalizing: cerrando || tarjeta.estado !== 'anota', codigo, torneo, historialPendiente, ronda, userId: authUserId, scores, equipos: teamEquipos,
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
    retiros: retiro.retiros, equiposRetirados: retiro.equiposRetirados, sinParAutomatico, fuera: fueraSkins,
  })
  const {
    totalHoles, par, holeData, modoJuego, formatoJuego, modoLabel, showNetStableford,
    siAllocByHole, getDotHcp, holesWithScores, maxThru, canFinalize, hoyosPorMarcar, hoyosSinAnotar, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba, getPlayerTotal, maxStrokesOnHole, strokesEnHoyo,
    hoyoCompleto, hoyoConGolpe, muestraGolpesPorHoyo, totalesDeEquipo,
  } = board

  const pasarAlSiguienteHoyo = async () => {
    if (!ronda) return
    haptic(30)
    // Hoyo fuera de la ronda: sólo se mueve al primero de la ronda, sin rellenar ni guardar.
    if (currentHoleIdx < 0) { nav.advanceHole(); return }

    if (isSharedBallFormat(formatoJuego)) {
      // Confirma el valor en pantalla (`confirmarHoyo`): los equipos que este celular confirma sin golpes en el hoyo → par.
      await confirmarHoyo(currentHole, par)
    } else {
      // Auto-fill ALL players who don't have a score for the current hole with par
      const updatedScores = { ...scores }
      const aRellenar = jugadoresQueSiguienteRellena({
        formato: formatoJuego, jugadores, scores: updatedScores, hoyo: currentHole, retiros: retiro.retiros, ordenHoyos, fuera: fueraSkins,
      })
      for (const id of aRellenar) updatedScores[id] = { ...(updatedScores[id] ?? {}), [currentHole]: par }
      setScores(updatedScores)
      setHasUnsaved(true)
      saveGroupScores(codigo, updatedScores)

      // Respaldo local ya hecho (arriba): se avanza SIN esperar al servidor. Caída
      // del 04-oct-2026: con la base respondiendo en 20-80 s, "Siguiente" quedaba
      // congelado minutos. El envío sigue en segundo plano y se reintenta solo.
      void saveAllScores(updatedScores)
    }

    // NOW advance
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
  // Tarjeta de torneo (LB-16): frena sin golpes. Torneo undefined (sin red ni copia) = torneo: conservador, aceptado.
  const paso = usePasoDeHoyo({ esTarjetaDeTorneo: torneo !== null, activo: !congelada && !rondaCerrada, currentHole, setCurrentHole, formato: formatoJuego, equipos: teamEquipos,
    noConfirmanElHoyo, sinParAutomatico, jugadores, scores, retiros: retiro.retiros, ordenHoyos, fuera: fueraSkins, matchResult })
  const hoyoDadoDe = useHoyoDado( // match de 2: «Gana el hoyo» (Regla 3.2b)
    { codigo, matchResult, currentHole, jugadores, scoresRef, setScores, setHasUnsaved, enviar: saveAllScores, congelada, marcarInteraccion })
  const siguienteConDrive = () => { if (!paso.frenaEnPantalla() && !freno.frenaEnPantalla()) void goToNextHole() }
  const cerrarSiNoFrena = (cerrar: () => Promise<unknown>, alFrenar?: () => void) => cerrarSinFrenos([paso.frenaAlCerrar, freno.frenaAlCerrar], () => { void cerrar() }, alFrenar)

  /* ── Render ── */
  if (loading) return <BrandedLoading message="Preparando scorer" variant="dark" />
  if (loadError) return <ScorerMessageScreen message={loadError} codigo={codigo} reload />
  if (eleccion) {
    return (
      <ElegirEquipo
        codigo={codigo}
        courseName={eleccion.ronda.course_name}
        equipos={eleccion.equipos}
        enCurso={anotador.enCurso}
        aviso={anotador.aviso}
        onElegir={(id) => { void anotador.reclamar(id) }}
        conexion={conexion}
      />
    )
  }
  if (!ronda) return <ScorerMessageScreen message="No se pudo cargar la ronda" codigo={codigo} />
  if (tarjeta.estado !== 'anota') {
    const entrega = entregaDeLaTarjeta({ entregando: tarjeta.estado === 'entregando', sinEnviar: pendienteDeEnvio, sesionPerdida, rondaCerrada })
    return <TarjetaEnOtroTelefono codigo={codigo} nombre={tarjeta.nombre} entrega={entrega} entrego={tarjeta.entrego} apartados={tarjeta.apartados} />
  }

  // Admin es quien opera la UI. Si admin es jugador de la ronda, usar su tee.
  // Sino fallback al tee default de la ronda (r.tees).
  const adminPlayer = ronda.ronda_libre_jugadores?.find(p => p.user_id === ronda.admin_user_id)
  const yardaje = getYardajeForTee(holeData, teeDelJugador(adminPlayer, ronda))

  return (
    <div className="scorer-pantalla" style={{ background: theme.bg, height: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column', userSelect: 'none' }}>

      {/* Aviso "No molestar": una vez por ronda (misma clave que el scorer individual) y solo antes del primer hoyo. */}
      <AvisoNoMolestar claveRonda={claveAvisoAntesDeEmpezar(claveAvisoRondaLibre(codigo), maxThru)} />

      <BarraDeGuardado estado={saveStatus} />

      <ConexionScorerBanner conexion={conexion} pendienteDeEnvio={pendienteDeEnvio} codigo={codigo} sesionPerdida={sesionPerdida} />

      <GrupoScorerHeader
        currentHole={currentHole}
        modoLabel={modoLabel}
        courseName={ronda.course_name}
        anotadorNombre={anotadorNombre}
        maxThru={maxThru}
        totalHoles={totalHoles}
        onExit={() => router.push(`/ronda-libre/${codigo}`)}
        theme={theme}
      />

      {conPuntosEspeciales && <AvisoMarcasRechazadas lineas={timba.lineasRechazadas} onEntendido={timba.marcas.descartarRechazadas} />}
      {conPestanas && (
        <div style={{ padding: '8px 8px 0' }}>
          <PestanasDeLaTimba activa={pestana} onCambiar={setPestana} etiquetas={esTimba ? undefined : ETIQUETAS_DE_EQUIPOS} />
        </div>
      )}

      {enTablaEnVivo && ronda ? (
        <div id={PANEL_DE_PESTANA('juego')} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: '12px 8px', minHeight: 0 }}>
          <TablaEnVivoDelScorer
            ronda={ronda} propios={teamEquipos} ajenos={equiposDeOtroCelular} torneo={torneo}
            parMap={parMap} holeDataMap={holeDataMap} playerHcp={playerHcp} playerDisplayHcp={playerDisplayHcp}
          />
        </div>
      ) : esTimba && pestana === 'juego' ? (
        <div id={PANEL_DE_PESTANA('juego')} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: `${PADDING_PANEL_JUEGO_PX}px 12px`, minHeight: 0, userSelect: 'text' }}>
          <PanelDelJuego
            juego={timba.juego}
            nombres={timba.nombres}
            hoyoActual={currentHole}
            encabezadoFijoEn={`-${PADDING_PANEL_JUEGO_PX}px`}
            onReintentar={() => { void timba.recargar() }}
            pie={(
              <RetiroDeJugadores
                jugadores={timba.jugadoresParaRetiro}
                ocupado={timba.marcas.retirando || finalizing}
                onPedirRetiro={id => { marcarInteraccion(); retiro.pedir(id) }}
                onDeshacer={(id) => { void timba.marcas.retirar(id, null) }}
              />
            )}
          />
        </div>
      ) : (
      <>
      <HoleProgressRow
        ordenHoyos={ordenHoyos}
        currentHole={currentHole}
        setCurrentHole={setCurrentHole}
        hoyoCompleto={hoyoCompleto}
        hoyoConGolpe={hoyoConGolpe}
        progressRowRef={nav.progressRowRef}
        theme={theme}
      />

      <GrupoHoleInfoRow
        par={par}
        strokeIndex={holeData.stroke_index}
        yardaje={yardaje}
        showNetStableford={muestraGolpesPorHoyo}
        maxStrokes={maxStrokesOnHole}
        // Un celular: anota por todo el grupo, solo se invita a seguir. Un celular por equipo: también a anotar el suyo.
        accion={<CompartirEnJuego de="ronda" enlaces={enlacesDeRondaLibre(codigo, { conJugar: false, unCelularPorEquipo })} color={theme.textFaint} />}
        theme={theme}
        skins={esSkins ? valorSkins : undefined}
      />

      {/* Player columns — scrollable main area */}
      <div
        id={conPestanas ? PANEL_DE_PESTANA('tarjeta') : undefined}
        role={conPestanas ? 'tabpanel' : undefined}
        style={{ flex: 1, overflowY: 'auto', padding: '12px 8px', minHeight: 0 }}
        {...nav.swipeHandlers}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {esSkins && (
            <EditarSkinsDelScorer
              ronda={ronda} vista={timba.vistaSkins} userId={authUserId} enElHoyoDeSalida={currentHole === ordenHoyos[0]}
              scores={scores} fuera={fueraSkins} onGuardado={() => { void recargar(); void timba.recargar() }}
            />
          )}
          {/* Best Ball — 1 score por jugador, agrupados por equipo */}
          {formatoJuego === 'best_ball' && teamEquipos.length > 0 && (() => {
            // Pre-compute dot HCPs y SI por hoyo (consumidos por el componente y sus helpers)
            const playerDotHcps: Record<string, number> = {}
            for (const j of jugadores) playerDotHcps[j.id] = getDotHcp(j.id)
            const strokeIndexByHole: Record<number, number> = {}
            for (const h of ordenHoyos) strokeIndexByHole[h] = holeDataMap[h]?.stroke_index ?? h
            return teamEquipos.map((equipo) => (
              <BestBallTeamCard
                key={equipo.id}
                equipo={equipo}
                jugadores={jugadores}
                scores={scores}
                playerHcp={playerHcp}
                playerDisplayHcp={playerDisplayHcp}
                playerDotHcps={playerDotHcps}
                modoJuego={modoJuego}
                currentHole={currentHole}
                par={par}
                strokeIndex={holeData.stroke_index}
                parMap={parMap}
                strokeIndexByHole={strokeIndexByHole}
                totalHoles={totalHoles}
                hoyos={ordenHoyos}
                onIncrement={(jid) => anotar(jid, 1)}
                onDecrement={(jid) => anotar(jid, -1)}
                theme={theme}
              />
            ))
          })()}

          {/* Team scoring for Scramble/Foursome */}
          {isSharedBallFormat(formatoJuego) && teamEquipos.length > 0 && teamEquipos.map(equipo => retiro.retiradoEn(equipo.id, currentHole) != null ? (
            <FilaDelRetirado key={equipo.id} nombre={equipo.nombre} desde={retiro.retiradoEn(equipo.id, currentHole) as number} deTorneo descalificado={retiro.descalificado(equipo.id)} onDeshacer={() => retiro.deshacer(equipo.id)} ocupado={retiro.enCurso || cerrando} />
          ) : (
            <SharedBallTeamCard
              accion={!cerrando && !congelada && retiro.ofrece(equipo.id) ? <BotonSeRetiro etiqueta="Se retiró" nombre={equipo.nombre} disabled={retiro.enCurso} onClick={() => retiro.pedir(equipo.id)} /> : undefined}
              key={equipo.id}
              equipo={equipo}
              formatoJuego={formatoJuego}
              modoJuego={modoJuego}
              currentHole={currentHole}
              par={par}
              totales={totalesDeEquipo(equipo.id)}
              foursomeInvertido={foursomeInvertido[equipo.id] ?? false}
              onToggleInvertido={() => toggleFoursomeInvertido(equipo.id)}
              onChange={(delta) => anotarEquipo(equipo.id, delta)}
              drives={drivesDe(equipo)}
              drivesDeshabilitados={congelada}
              faltaDrive={freno.faltaDriveEnHoyo === currentHole && drivesDe(equipo)?.driveDelHoyo == null}
              sinValorPorDefecto={paso.sinValorPorDefecto} faltaGolpe={paso.faltaGolpe(equipo.id)}
              theme={theme}
              // Equipo de club en neto que este celular escribe: el chip abre la hoja del hándicap.
              onHandicap={llevaHandicapDeClub(equipo, modoJuego) && !congelada && handicap.puedeEscribir(equipo)
                ? () => handicap.abrir(equipo) : undefined}
            />
          ))}

          {/* Quien anota un equipo sin ser el creador puede soltarlo (antes sube lo anotado). */}
          {unCelularPorEquipo && !liberaEsteCelular && teamEquipos.map(equipo => (
            <DejarEsteEquipo
              key={`dejar-${equipo.id}`}
              equipo={equipo}
              nombreCreador={nombreDelCreador(ronda)}
              enCurso={anotador.enCurso}
              onDejar={(id, nombre) => {
                void anotador.dejar(id, nombre, async () => {
                  const envio = await saveAllScores()
                  // Cerrada o borrada: la RPC lo dice con su propio aviso.
                  return envio.estado !== 'ronda_abierta' || !hayPendientes(codigo)
                })
              }}
            />
          ))}

          {unCelularPorEquipo && (
            <EquiposDeOtroCelular
              codigo={codigo}
              equipos={equiposDeOtroCelular}
              nombreCreador={nombreDelCreador(ronda)}
              puedeLiberar={liberaEsteCelular}
              // Link a la vista mientras un equipo no tenga celular (también uno tomado con «Anotarlo yo»: es la vuelta atrás).
              hayEquipoSinCelular={liberaEsteCelular && [...teamEquipos, ...equiposDeOtroCelular].some(e => e.anotador_user_id == null)}
              enCurso={anotador.enCurso}
              // Liberar lo pasa a este celular aunque no tenga golpes; se marca solo si la RPC respondió bien (Fable).
              onLiberar={(id, nombre) => { void anotador.liberar(id, nombre, () => marcarEquipoTomado(codigo, id)) }}
              // «Anotarlo yo» (discreto): un equipo que nadie tomó pasa a este celular.
              onTomar={(id) => { marcarEquipoTomado(codigo, id); void recargar() }}
            />
          )}

          {/* Individual scoring (hidden for team scoring formats: scramble, foursome, best_ball) */}
          {!isTeamFormat(formatoJuego) && jugadores.map(j => (esTimba || retiro.deTorneo) && retiro.retiradoEn(j.id, currentHole) != null ? (
            <FilaDelRetirado key={j.id} nombre={j.nombre} desde={retiro.retiradoEn(j.id, currentHole) as number} deTorneo={retiro.deTorneo} descalificado={retiro.descalificado(j.id)}
              onDeshacer={retiro.deTorneo ? () => retiro.deshacer(j.id) : undefined} ocupado={retiro.enCurso || cerrando} />
          ) : (
            <PlayerScoreCard
              key={j.id}
              jugador={j}
              playerScores={scores[j.id]}
              currentHole={currentHole}
              par={par}
              holeData={holeData}
              totals={getPlayerTotal(j.id)}
              played={holesWithScores(j.id)}
              hcp={playerHcp[j.id] ?? 0}
              displayHcp={playerDisplayHcp[j.id]}
              dotHcp={getDotHcp(j.id)}
              golpesEnHoyo={isMatchPlay ? (h: number) => strokesEnHoyo(j.id, h) : undefined}
              siAllocByHole={siAllocByHole}
              ordenHoyos={ordenHoyos}
              holeDataMap={holeDataMap}
              totalHoles={totalHoles}
              modoJuego={modoJuego}
              formatoJuego={formatoJuego}
              showNetStableford={showNetStableford}
              muestraGolpes={muestraGolpesPorHoyo}
              pending={pendingScoreConfirm?.jugadorId === j.id && pendingScoreConfirm?.hole === currentHole}
              onChange={(delta) => anotar(j.id, delta)}
              fuera={fueraSkins?.[j.id]}
              onFueraDelHoyo={esSkins ? () => anotar(j.id, FUERA_DEL_HOYO) : undefined}
              sinValorPorDefecto={paso.sinValorPorDefecto} faltaGolpe={paso.faltaGolpe(j.id)} noSeJuega={paso.noSeJuega(j.id)} hoyoDado={hoyoDadoDe(j.id)}
              theme={theme}
              accion={(esTimba || retiro.deTorneo) && !cerrando && !congelada && retiro.ofrece(j.id) ? (
                <BotonSeRetiro etiqueta={retiro.deTorneo ? 'Se retiró' : 'Retirar'} nombre={j.nombre} disabled={timba.marcas.retirando || retiro.enCurso}
                  onClick={() => { marcarInteraccion(); retiro.pedir(j.id) }} />
              ) : undefined}
            />
          ))}

          {conPuntosEspeciales && (
            <PuntosEspecialesDelHoyo
              hoyo={currentHole}
              grupos={timba.puntosDelHoyo}
              nombres={timba.nombres}
              birdieAutomatico={timba.birdieAutomatico}
              unidad={esSkins ? ' skin' : undefined}
              onAlternar={(jugadorId, puntito) => { if (!finalizing) { marcarInteraccion(); timba.marcas.alternar(jugadorId, puntito, currentHole) } }}
            />
          )}
        </div>
      </div>

      {canFinalize && (
        <AvisoTarjetaCompleta
          completa={hoyosSinAnotar === 0 && hoyosSinJugarTimba.length === 0 && !finalizing}
          enUltimoHoyo={isLastHole}
          texto={unCelularPorEquipo ? TEXTO_TARJETA_COMPLETA_EQUIPO : undefined}
        />
      )}

      <GrupoNavBar
        currentHoleIdx={currentHoleIdx}
        isLastHole={isLastHole}
        canFinalize={canFinalize}
        finalizing={cerrando}
        terminaEquipo={unCelularPorEquipo}
        congelada={congelada}
        actualizando={repintando}
        onPrev={nav.goToPrevHole}
        onNext={siguienteConDrive}
        onFinalize={() => cerrarSiNoFrena(unCelularPorEquipo ? terminar : finalizeRound)}
        theme={theme}
      />
      </>
      )}

      {retiro.pedido && (
        <HojaDeRetiro key={retiro.pedido.id} jugador={retiro.pedido} detalle={retiro.deTorneo ? DETALLE_RETIRO_TORNEO : undefined}
          onConfirmar={(desde) => { marcarInteraccion(); retiro.confirmar(retiro.pedido!.id, desde) }} onCancelar={retiro.cancelar} />
      )}

      {confirmFinalize && (
        <ConfirmarFinalizarHoja
          {...(esTimba
            ? hojaFinalizarTimba({ hoyosSinJugar: hoyosSinJugarTimba, hoyosQueNadieJugo: hoyosNadieJugoTimba, parEnPantalla: parEnPantallaTimba })
            : esSkins
              ? hojaFinalizarSkins({ hoyosSinAnotar: hoyosSinJugarTimba, parEnPantalla: parEnPantallaTimba })
              : { titulo: textoConfirmarFinalizar(hoyosPorMarcar), detalle: undefined })}
          onConfirmar={() => cerrarSiNoFrena(finalizeRound, () => setConfirmFinalize(false))}
          onCancelar={() => setConfirmFinalize(false)}
        />
      )}

      <HandicapDeEquipoSheet h={handicap} />

      {confirmarTerminar && (
        <ConfirmarFinalizarHoja
          {...hojaTerminarEquipo(hoyosPorMarcar)}
          onConfirmar={() => cerrarSiNoFrena(terminar, () => setConfirmarTerminar(false))}
          onCancelar={() => setConfirmarTerminar(false)}
        />
      )}

      {/* Sólo el creador puede descartar (el RPC rechaza al resto con P0003): a los demás no se les ofrece. Tampoco
          cuando el servidor ya dijo que esta ronda no se descarta (`descarteCerrado`). En «Leaderboard» no va: quedaba
          solo bajo la tabla y se leía como el botón principal (usuario sintético 27-nov). */}
      {puedeDescartarRonda(ronda, authUserId) && !descarteCerrado && !enTablaEnVivo && (
        <DiscardRoundModal
          showConfirm={showDiscardConfirm}
          setShowConfirm={setShowDiscardConfirm}
          discarding={discarding}
          bloqueado={congelada}
          onDiscard={discardRound}
        />
      )}

      {/* Animations */}
      <style>{`
        @keyframes savePulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </div>
  )
}
