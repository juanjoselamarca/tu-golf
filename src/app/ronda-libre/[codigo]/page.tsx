'use client'

import { useEffect, useMemo, useReducer, useState, Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { copyToClipboard } from '@/lib/clipboard'
import { setActiveRondaSession } from '@/components/LiveRoundIndicator'
import { getNotifPrefs } from '@/lib/push-notifications'
import { useSpectatorNotification } from '@/hooks/ronda/useSpectatorNotification'
import type { SpectatorPlayer } from '@/lib/round-notifications'
import { buildSpectatorPlayers } from '@/golf/notifications/spectator-players'
// isFollowingRound removed — button always visible with state toggle (Instagram pattern)
import { FollowRoundButton } from '@/components/ronda/FollowRoundButton'
import { NotifConfirmationToast } from '@/components/ronda/NotifConfirmationToast'
import { buildTimelineEvents } from '@/lib/ronda/helpers'
import { buildMyHighlights } from '@/lib/ronda/round-highlights'
import { SITE_URL } from '@/lib/site-url'
import { imagenDeEquipos, imagenDelMatch, imagenIndividual } from '@/lib/ronda/imagen-de-la-ronda'
import { useCompartirResultado } from '@/components/share/useCompartirResultado'
import { buildLeaderboard, mostrarCopiarLink, mostrarVerMisEstadisticas, rondaTieneDatos } from '@/lib/ronda/leaderboard'
import { TEAM_FORMAT_KEYS, isSharedBallFormat } from '@/golf/formats'
import { anotaLaRonda } from '@/golf/ronda-libre/permisos'
import { unCelularPorEquipo } from '@/golf/ronda-libre/anotador-de-equipo'
import { participantesDeLaRonda } from '@/golf/ronda-libre/equipos-de-club'
import { buildMatchResult } from '@/lib/ronda/match'
import { rankTeams } from '@/lib/ronda/team-ranking'
import { idsSinIndice } from '@/lib/data/ronda-libre-live-api'
import { buildShareText } from '@/lib/ronda/share'

import { RoundHighlights } from '@/components/ronda/RoundHighlights'
import { HoyosEstimados } from '@/components/ronda/HoyosEstimados'
// NotifBanner replaced by FollowRoundButton (Sep 2026)

import { fechaDeLaRonda } from '@/lib/ronda/fecha-de-la-ronda'
import { useRondaLibreLive, INTERVALO_EN_VIVO_S } from './hooks/useRondaLibreLive'
import { AvisoSoloBruto } from '@/app/torneo/[slug]/components/AvisoSoloBruto'
import { etiquetaDeLaTarjeta } from '@/lib/data/tournaments/vista-publica'
import { formatLabel, type FormatoJuego, type ModoJuego } from '@/golf/core/rules'
import { useGWI } from './hooks/useGWI'
import { formatoTieneGWI, hayGWIParaMostrar } from '@/golf/stats/gwi'
import { useViewer } from './hooks/useViewer'

import { LoadingView, FetchErrorView, NotFoundView } from './components/RondaStates'
import { RondaHeader } from './components/RondaHeader'
import { MatchPlayWinner } from './components/MatchPlayWinner'
import { Button } from '@/components/ui/Button'
import { MatchPlayCard } from './components/MatchPlayCard'
// CourseInfoCard eliminado — su info ahora vive en RondaHeader (fix inbox cd5583d9)
import { TeamLeaderboards } from './components/TeamLeaderboards'
import { IndividualLeaderboard } from './components/IndividualLeaderboard'
import { GwiPanel } from './components/GwiPanel'
import { RecentTimeline } from './components/RecentTimeline'
import { RefreshStatus } from '@/components/RefreshStatus'
import { CompartirEnVivo } from './components/CompartirEnVivo'
import { AdminInfoBanner, PostRondaLinks, AdminScoringBar, PlayerScoringBar, TeamScoringBar, CorregirTarjetaBar, PieFijo } from './components/FooterBars'
import { LiveStyles } from './components/LiveStyles'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { useGuardarEnMiHistorial } from './hooks/useGuardarEnMiHistorial'
import { GuardarEnMiHistorial } from './components/GuardarEnMiHistorial'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { TimbaEnVivo } from './components/timba/TimbaEnVivo'
import { SkinsEnVivo } from './components/skins/SkinsEnVivo'
import { EditarSkins } from './components/skins/EditarSkins'
import { puedeEditarElSkins } from './hooks/useEditarSkins'
import { useTimbaDeLaRonda } from './hooks/useTimbaDeLaRonda'
import { hoyosCerradosDeLaRonda } from '@/golf/ronda-libre/hoyos-cerrados-del-grupo'
import { useOfreceAnotarMiEquipo } from './hooks/useOfreceAnotarMiEquipo'
import { conPuntosPropios, tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { AYUDA_CREADOR_FALTA_QUE_TERMINEN, textoFaltaQueTerminen } from '@/components/ronda/finalizar-copy'
import InvitacionACrear from '@/components/ronda/InvitacionACrear'
import { LIVE_ROUND_TITLE } from '@/golf/share/copy'
import { nombreDeLaCanchaDeLaRonda } from '@/golf/courses/club-oficial'

function RondaLibrePageContent() {
  const params = useParams()
  const searchParams = useSearchParams()
  const codigo = params.codigo as string
  const finishedParam = searchParams.get('finished') === 'true'

  // UI state local.
  const [expanded, setExpanded] = useState<string | null>(null)
  const [justFollowed, setJustFollowed] = useState(false)
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const { compartir, hoja: hojaDeCompartir } = useCompartirResultado(codigo)
  const [, forceRender] = useReducer((x: number) => x + 1, 0)

  // Datos + live engine + GWI + identidad del espectador.
  const gwi = useGWI(codigo)
  const live = useRondaLibreLive(codigo, gwi.refetch)
  const { isAnonymous, currentUserId } = useViewer()

  const {
    ronda: rondaLive, parMap, siMap, courseHcpMap, courseHcpCompletoMap, hcpAMostrar, sinIndice, equipos,
    loading, notFound, fetchError, role,
    countdown, timeSinceUpdate, retry, vistaVisor,
  } = live
  // Regla canónica `vistaPublica`: con el neto público degradado (`soloBruto`, una falla permanente; con o sin
  // sesión) toda la pantalla se arma en `vistaVisor.modo`/`formato` (clasificación bruta: tabla, compartir, ganador).
  // La cabecera sigue diciendo la modalidad real.
  const ronda = rondaLive && vistaVisor?.soloBruto
    ? { ...rondaLive, modo_juego: vistaVisor.modo, formato_juego: vistaVisor.formato }
    : rondaLive

  // Track de la ronda activa para el indicador live.
  useEffect(() => {
    if (role === 'espectador' && ronda && !esRondaCerrada(ronda.estado) && !isAnonymous) {
      setActiveRondaSession(codigo, ronda.course_name)
    }
  }, [role, ronda, isAnonymous, codigo])

  /* ── Derivados (null-safe para que los hooks de abajo siempre se llamen) ── */
  const isFinished = finishedParam || esRondaCerrada(ronda?.estado)
  // Timba libre y Skins: el juego se pide una vez (GET /juego) para la pestaña Juego, el resultado y los retiros.
  const timba = useTimbaDeLaRonda(codigo, ronda, currentUserId)
  const guardarHistorial = useGuardarEnMiHistorial({
    // Guardar es del visor con sesión confirmada por /hcp (`vistaVisor` null; fuera de la Timba los handicaps son los
    // de /live); si no (sin cuenta, /hcp caído o neto degradado), no se ofrece: la tarjeta necesita los handicaps.
    ronda: vistaVisor ? null : rondaLive, isFinished: esRondaCerrada(rondaLive?.estado), currentUserId, parMap, siMap,
    courseHcpMap, courseHcpCompletoMap, sinIndice, equipos, retiros: timba.retiros,
  })
  // Un solo dorado sólido por vista (DESIGN.md §5): mientras falte guardar, guardar es la acción principal.
  const shareVariant = guardarHistorial.estado === 'disponible' || guardarHistorial.estado === 'guardando' ? 'nav' : 'commit'
  const compitenSoloEnGross = idsSinIndice(ronda?.ronda_libre_jugadores ?? [], hcpAMostrar)
  const leaderboard = ronda
    ? buildLeaderboard({
        jugadores: ronda.ronda_libre_jugadores,
        holes: ronda.holes,
        hoyoInicio: ronda.hoyo_inicio,
        parMap, siMap, courseHcpMap,
        modoJuego: ronda.modo_juego,
        formatoJuego: ronda.formato_juego,
        tablaStableford: tablaStablefordDeLaRonda(ronda),
        sinIndice: compitenSoloEnGross,
      })
    : []

  // ── Hooks que deben ejecutarse ANTES de los guards (React #310) ──
  // Jugadores del aviso con la misma fuente que el push del servidor. Son arrays nuevos en
  // cada render: la clave estable evita que la notificación del espectador se
  // re-dispare si los puntajes no cambiaron.
  const totalHoles = ronda?.holes ?? 18
  const spectatorPlayersRaw: SpectatorPlayer[] = ronda
    ? buildSpectatorPlayers({ formato: ronda.formato_juego, totalHoles, leaderboard })
    : []
  const spectatorKey = JSON.stringify(spectatorPlayersRaw)
  const spectatorPlayers: SpectatorPlayer[] = useMemo(
    () => spectatorPlayersRaw,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- spectatorPlayersRaw se sigue vía spectatorKey
    [spectatorKey]
  )
  // Formato real (no el de `vistaVisor`): el mismo que cuenta el push del servidor.
  const hoyosCerrados = rondaLive
    ? hoyosCerradosDeLaRonda({
        formato: rondaLive.formato_juego, hoyoInicio: rondaLive.hoyo_inicio, holes: totalHoles,
        jugadores: rondaLive.ronda_libre_jugadores, equipos, retiros: timba.retiros,
      })
    : 0
  useSpectatorNotification({
    codigo,
    courseName: ronda?.course_name ?? '',
    players: spectatorPlayers,
    totalHoles,
    hoyosCerrados,
    isFinished: isFinished,
    formato: ronda?.formato_juego ?? null,
  })
  // «Anotar mi equipo» o, con su equipo terminado, «Corregir mi tarjeta» (un celular por equipo): con sesión, sin anotar
  // la ronda entera, en curso.
  const miEquipo = useOfreceAnotarMiEquipo({
    rondaId: ronda?.id ?? null,
    ronda,
    codigo,
    userId: currentUserId,
    activo: !!ronda && !esRondaCerrada(ronda.estado) && !isAnonymous && !!currentUserId
      && !anotaLaRonda(ronda, currentUserId) && unCelularPorEquipo(ronda, equipos),
    equipos,
  })

  /* ── Guards ── */
  if (loading) return <LoadingView />
  if (fetchError && !ronda) return <FetchErrorView onRetry={retry} />
  if (notFound || !ronda) return <NotFoundView codigo={codigo} />

  /* ── Derivados (ronda garantizado no-null) ── */
  const fechaDisplay = fechaDeLaRonda(ronda.fecha)
  const isEnCurso = !esRondaCerrada(ronda.estado)
  const hasCourse = Object.keys(parMap).length > 0
  const isNetoMode = ronda.modo_juego === 'neto'
  const timelineEvents = buildTimelineEvents(ronda.ronda_libre_jugadores, ronda.holes, parMap)
  const mr = buildMatchResult(ronda, parMap, siMap, courseHcpMap)

  const isAdmin = anotaLaRonda(ronda, currentUserId)
  const isAdminRound = !!ronda.admin_mode
  // Un celular por equipo: con sesión, puede ir a anotar su equipo quien ya anota uno o si queda alguno libre (el
  // scorer le pide elegirlo y confirmar).
  const celularPorEquipo = unCelularPorEquipo(ronda, equipos)
  const adminPlayerName = isAdminRound
    ? ronda.ronda_libre_jugadores.find(j => j.user_id === ronda.admin_user_id)?.nombre ?? 'El admin'
    : null
  const isTeamFormat = TEAM_FORMAT_KEYS.includes(ronda.formato_juego)
  // Ranking de equipos (fix 128): el cuadro ganador de modalidades por equipos
  // muestra el equipo ganador, no el jugador top del leaderboard individual.
  const teamRanking = isTeamFormat
    ? rankTeams({
        equipos,
        jugadores: ronda.ronda_libre_jugadores,
        parMap, siMap, courseHcpMap,
        holes: ronda.holes,
        hoyoInicio: ronda.hoyo_inicio,
        formato: ronda.formato_juego,
        modo: ronda.modo_juego,
      })
    : []
  // Fuente única "¿hay puntajes para mostrar?" — cubre scores individuales
  // (individual/best_ball) y de equipo (scramble/foursome) con la misma cuenta de
  // hoyos de la ronda que usan el cuadro ganador y la imagen (`teamRanking`).
  // Antes vivía como 3 predicados inconsistentes inline. No depende del orden.
  const hayDatos = rondaTieneDatos(leaderboard, teamRanking)

  // Highlights del jugador autenticado (null si no jugó o no está en la ronda).
  const myHighlights = currentUserId
    ? buildMyHighlights(ronda.ronda_libre_jugadores, currentUserId, parMap, ronda.holes, hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes))
    : null

  /* ── Share handlers ── */
  const shareUrl = `${SITE_URL}/ronda-libre/${codigo}`
  // Lo que se comparte (texto e imagen) dice el club con su nombre oficial.
  const cancha = nombreDeLaCanchaDeLaRonda(ronda.course_name, ronda.ficha ?? null)
  const rondaACompartir = { ...ronda, course_name: cancha }
  const shareText = buildShareText({ ronda: rondaACompartir, leaderboard, equipos: teamRanking, parMap, siMap, courseHcpMap, isFinished: !isEnCurso })
  const handleCopy = async () => {
    if (await copyToClipboard(shareUrl)) { setCopied(true); setTimeout(() => setCopied(false), 2000) }
  }
  // En juego se manda solo el link (los scores de una imagen quedan viejos); terminada, además la imagen.
  const compartirEnVivo = () => compartir({ payload: { title: LIVE_ROUND_TITLE, text: shareText, url: shareUrl }, imagen: null })
  // La imagen y la tabla del resultado salen de acá. En juego no hay: con `?finished=true` (cerré mi tarjeta) los demás
  // pueden seguir jugando.
  const base = { ronda: rondaACompartir, fecha: fechaDisplay, hcpAMostrar }
  const resultadoIndividual = isEnCurso ? null : imagenIndividual({ ...base, leaderboard, parMap })
  const resultadoDeEquipos = isEnCurso || !isTeamFormat ? null : imagenDeEquipos({ ...base, equipos: teamRanking })
  const compartirResultado = () => {
    if (isEnCurso) return compartirEnVivo()
    const imagen = mr
      ? imagenDelMatch({ ...base, jugadores: ronda.ronda_libre_jugadores, match: mr })
      : isTeamFormat ? resultadoDeEquipos : resultadoIndividual
    return compartir({ payload: { title: `${cancha} — Golfers+`, text: shareText, url: shareUrl }, imagen })
  }

  // El mismo predicado que corta el polling y habilita guardar (`useTimbaDeLaRonda`, `useGuardarEnMiHistorial`).
  const timbaFinalizada = esRondaCerrada(ronda.estado)
  // Timba o Skins: su resultado es propio (`esJuegoConPlata`); ningún ranking, ganador ni momento de golpes va.
  const juegoPropio = timba.esTimba || timba.esSkins
  const hayTabla = !!(isTeamFormat ? resultadoDeEquipos : resultadoIndividual) && !juegoPropio
  const vistaSkins = timba.juegoSkins.estado === 'ok' ? timba.juegoSkins.vista : null
  const skinsEnVivo = timba.esSkins && (
    <SkinsEnVivo
      juego={timba.juegoSkins}
      onReintentar={timba.recargar}
      jugadores={ronda.ronda_libre_jugadores}
      hoyoInicio={ronda.hoyo_inicio}
      holes={ronda.holes}
      finalizada={timbaFinalizada}
      cancha={cancha}
      fecha={fechaDisplay}
      hcpAMostrar={hcpAMostrar}
      onCompartir={compartir}
      url={shareUrl}
      compartirPrincipal={shareVariant === 'commit'}
      editar={vistaSkins && ronda.creador_id && (
        <EditarSkins
          visible={puedeEditarElSkins({ userId: currentUserId, creadorId: ronda.creador_id, vista: vistaSkins, jugadores: ronda.ronda_libre_jugadores })}
          codigo={codigo}
          creadorId={ronda.creador_id}
          jugadores={ronda.ronda_libre_jugadores}
          orden={vistaSkins.jugadorIds}
          courseId={ronda.course_id}
          recorridos={ronda.recorridos}
          teeGlobal={ronda.tees}
          pozoPorJugador={vistaSkins.pozoPorJugador ?? 0}
          onGuardado={() => { retry(); timba.recargar() }}
        />
      )}
    />
  )
  const timbaEnVivo = timba.esTimba && (
    <TimbaEnVivo
      juego={timba.juego}
      onReintentar={timba.recargar}
      jugadores={ronda.ronda_libre_jugadores}
      hoyoInicio={ronda.hoyo_inicio}
      holes={ronda.holes}
      finalizada={timbaFinalizada}
      cancha={cancha}
      url={shareUrl}
      compartirPrincipal={shareVariant === 'commit'}
    />
  )

  const resumenDeMiRonda = (
    <>
      {/* RoundHighlights — solo para el jugador autenticado */}
      {/* Total y tira con la tarjeta como va al historial (hoyos estimados WHS incluidos y
          rayados); mejor/peor y desglose, sólo con los hoyos realmente jugados. */}
      {/* Skins: con X la tarjeta no tiene golpes en todos los hoyos (y no va al historial): un total diría otra cosa. */}
      {isFinished && myHighlights && !timba.esSkins && (
        <RoundHighlights
          data={myHighlights.data}
          scores={guardarHistorial.vistaPrevia?.scores ?? myHighlights.scores}
          parMap={parMap}
          totalHoles={ronda.holes}
          hoyos={hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)}
          hoyosEstimados={guardarHistorial.vistaPrevia?.estimados.map(e => e.hoyo)}
        />
      )}

      {/* Ya en el historial: los hoyos estimados se ven solos, con el enlace para corregirlos allá. */}
      {isFinished && myHighlights && guardarHistorial.vistaPrevia && guardarHistorial.estado === 'guardado' && (
        <HoyosEstimados
          estimados={guardarHistorial.vistaPrevia.estimados}
          scores={guardarHistorial.vistaPrevia.scores}
          parMap={parMap}
          correcciones={guardarHistorial.vistaPrevia.correcciones}
          editable={false}
          onCorregir={guardarHistorial.corregir}
          historialHref="/perfil/historial"
        />
      )}
    </>
  )
  const guardarMiRonda = (
    <>
      {/* Pegado a "tu ronda": si queda abajo del feed nadie lo ve y la ronda "desaparece" del historial.
          Los hoyos estimados van DENTRO de la misma superficie: corregir y guardar son una unidad. */}
      {isFinished && (
        <GuardarEnMiHistorial estado={guardarHistorial.estado} onGuardar={() => { void guardarHistorial.guardar() }}>
          {myHighlights && guardarHistorial.vistaPrevia && (
            <HoyosEstimados
              incrustado
              estimados={guardarHistorial.vistaPrevia.estimados}
              scores={guardarHistorial.vistaPrevia.scores}
              parMap={parMap}
              correcciones={guardarHistorial.vistaPrevia.correcciones}
              editable={guardarHistorial.estado === 'disponible'}
              onCorregir={guardarHistorial.corregir}
              historialHref={null}
            />
          )}
        </GuardarEnMiHistorial>
      )}
    </>
  )

  return (
    <div style={{ background: 'var(--bg)', flex: '1 0 auto', fontFamily: 'DM Sans, sans-serif' }}>
      <RondaHeader
        codigo={codigo}
        isFinished={isFinished}
        isEnCurso={isEnCurso}
        courseName={cancha}
        fechaDisplay={fechaDisplay}
        holes={ronda.holes}
        timeSinceUpdate={timeSinceUpdate}
        // Decisión 5 (#509): en la vista bruta, "<Formato real> · Clasificación bruta";
        // nunca "Stroke Play Neto" encima de una tabla gross, ni "bruta" sobre un neto (copa sin sesión, #1037).
        formatoDisplay={conPuntosPropios(vistaVisor
          ? etiquetaDeLaTarjeta(vistaVisor, (rondaLive ?? ronda).formato_juego as FormatoJuego, (rondaLive ?? ronda).modo_juego as ModoJuego)
          : formatLabel((rondaLive ?? ronda).formato_juego, (rondaLive ?? ronda).modo_juego), rondaLive ?? ronda)}
        participantes={participantesDeLaRonda(ronda.ronda_libre_jugadores.map(j => j.id), equipos)}
      />

      {/* Cerrada, la tabla va pegada al encabezado. */}
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: `${hayTabla && !vistaVisor?.soloBruto ? 0 : 20}px 16px 20px` }}>

        {!hayTabla && isAdminRound && !isAdmin && currentUserId && adminPlayerName && (
          <AdminInfoBanner adminPlayerName={adminPlayerName} />
        )}

        {timba.esTimba && timbaFinalizada && timbaEnVivo}
        {timba.esSkins && timbaFinalizada && skinsEnVivo}

        {isFinished && ronda.formato_juego === 'match_play' && ronda.ronda_libre_jugadores.length === 2 && mr && (
          <MatchPlayWinner ronda={ronda} mr={mr} onShare={() => { void compartirResultado() }} shareVariant={shareVariant} />
        )}

        {!hayTabla && <>{resumenDeMiRonda}{guardarMiRonda}</>}

        {isEnCurso && role === 'espectador' && (
          <div style={{ marginBottom: '12px' }}>
            <FollowRoundButton
              codigo={codigo}
              courseName={ronda.course_name}
              players={spectatorPlayers}
              totalHoles={totalHoles}
              hoyosCerrados={hoyosCerrados}
              formato={ronda.formato_juego}
              onFollowChange={(f) => { if (f) setJustFollowed(true) }}
            />
          </div>
        )}
        {justFollowed && <NotifConfirmationToast type="spectator" />}

        {/* La Timba no muestra la tabla bruta: sus puntos, también los de /juego/publico, ya vienen en su modalidad.
            El espectador sin cuenta ve el neto (28-dic): en bruto solo queda el neto que no se pudo armar, sin CTA. */}
        {vistaVisor?.soloBruto && !juegoPropio && <AvisoSoloBruto volverA={`/ronda-libre/${codigo}`} error />}

        {ronda.formato_juego === 'match_play' && leaderboard.length === 2 && mr && (
          <MatchPlayCard ronda={ronda} mr={mr} courseHcpMap={courseHcpMap} hcpAMostrar={hcpAMostrar} />
        )}

        {/* Timba libre: el juego son puntos (GET /juego), no golpes; los rankings de golpes darían un ganador falso.
            Finalizada, el resultado va arriba (es lo que el grupo vino a ver). */}
        {juegoPropio ? (!timbaFinalizada && (timba.esTimba ? timbaEnVivo : skinsEnVivo)) : (<>
        {isTeamFormat && (
          <TeamLeaderboards
            ronda={ronda}
            equipos={equipos}
            parMap={parMap}
            siMap={siMap}
            courseHcpMap={courseHcpMap}
            hcpAMostrar={hcpAMostrar}
            fechaDisplay={fechaDisplay}
            expandedTeam={expandedTeam}
            onToggleTeam={(id) => setExpandedTeam(prev => prev === id ? null : id)}
            // En vivo y con el neto a la vista: si este visor ve la ronda en bruto (`vistaVisor.soloBruto`), un % del
            // gross de una competencia neta diría otro ganador (revisión Fable #894).
            enVivo={!isFinished && !vistaVisor?.soloBruto}
            resultado={resultadoDeEquipos}
          />
        )}

        {/* En scramble/foursome los scores viven en el equipo: la tabla individual
            mostraría todos en "—/0-18". Se oculta; la clasificación es la de equipos. */}
        {!isSharedBallFormat(ronda.formato_juego) && (
          <IndividualLeaderboard
            ronda={ronda}
            leaderboard={leaderboard}
            isNetoMode={isNetoMode}
            sinNeto={!!vistaVisor?.sinNeto}
            hasCourse={hasCourse}
            parMap={parMap}
            siMap={siMap}
            courseHcpMap={courseHcpMap}
            hcpAMostrar={hcpAMostrar}
            fechaDisplay={fechaDisplay}
            expanded={expanded}
            onToggleExpand={(id) => setExpanded(prev => prev === id ? null : id)}
            resultado={resultadoIndividual}
            destacaAlGanador={!isTeamFormat}
          />
        )}

        {/* Cerrada, la tabla va primero (es lo que abre el link); lo propio, pegado debajo y antes del feed. */}
        {hayTabla && (<>
          <div style={{ marginBottom: '12px' }}>
            <Button variant={shareVariant} fullWidth onClick={() => { void compartirResultado() }}>Compartir resultado</Button>
          </div>
          {guardarMiRonda}
          {resumenDeMiRonda}
        </>)}
        </>)}

        {/* Scramble: el % de ganar es el propio de equipos (GwiScramble, en la tabla; solo con 2 equipos). */}
        {/* Neto degradado: la tabla va en bruto y el GWI (calculado en el servidor, en neto) contaría otra ronda. */}
        {ronda.formato_juego !== 'match_play' && ronda.formato_juego !== 'scramble' && formatoTieneGWI(ronda.formato_juego) && !isFinished && !vistaVisor?.soloBruto && hayGWIParaMostrar(gwi.jugadores) && (
          <GwiPanel ronda={ronda} jugadores={gwi.jugadores} results={gwi.results} />
        )}

        {/* Timba libre y Skins: los momentos son golpes y el juego son puntos o skins (rediseño C+, 18-nov): no van.
            Scramble/foursome: tampoco (los golpes son del equipo; el espectador mira la tabla y el % de ganar — Juanjo, 25-nov). */}
        {!juegoPropio && !isSharedBallFormat(ronda.formato_juego) && timelineEvents.length > 0 && (
          <RecentTimeline
            ronda={ronda}
            timelineEvents={timelineEvents}
            parMap={parMap}
            siMap={siMap}
            courseHcpMap={courseHcpMap}
            isFinished={isFinished}
            timeSinceUpdate={timeSinceUpdate}
          />
        )}

        {!isFinished && <RefreshStatus countdown={countdown} maxCountdown={INTERVALO_EN_VIVO_S} onRefresh={retry} />}

        {/* UN primario + ghost "Copiar link". Cerrada, se comparte desde la tabla del resultado (o el cuadro del match, o el
            resultado de la Timba o Skins, que también espera el cierre). */}
        {isEnCurso && !(isFinished && mr) && <CompartirEnVivo onCompartir={() => { void compartirEnVivo() }} />}

        {mostrarCopiarLink(hayDatos, hasCourse) && (
          <button
            onClick={handleCopy}
            aria-label="Copiar enlace de la ronda"
            style={{
              width: '100%', padding: '12px', marginBottom: '12px',
              background: 'transparent', border: 'none', cursor: 'pointer',
              color: 'var(--brand-on-bg)', fontWeight: 600, fontSize: '14px', minHeight: '44px',
            }}
          >
            {copied ? '✓ Link copiado' : 'Copiar link'}
          </button>
        )}

        {isFinished && mostrarVerMisEstadisticas(isAnonymous ? null : currentUserId, ronda.ronda_libre_jugadores) && (
          <PostRondaLinks />
        )}
      </div>

      <InvitacionACrear />

      <PieFijo>
        {isAdmin && isEnCurso && <AdminScoringBar codigo={codigo} />}

        {/* Jugador autenticado (no admin) en ronda individual en curso → enlace al scorer */}
        {!isAdmin && !isAdminRound && !celularPorEquipo && isEnCurso && !isAnonymous && currentUserId &&
          ronda.ronda_libre_jugadores.some(j => j.user_id === currentUserId) && (
          <PlayerScoringBar codigo={codigo} />
        )}

        {miEquipo.ofrece && (miEquipo.corrige
          ? <CorregirTarjetaBar
              onCorregir={() => { void miEquipo.corregir() }} corrigiendo={miEquipo.corrigiendo}
              faltan={textoFaltaQueTerminen(miEquipo.faltanPorTerminar)}
              ayuda={miEquipo.puedeLiberarlos ? AYUDA_CREADOR_FALTA_QUE_TERMINEN : null}
            />
          : <TeamScoringBar codigo={codigo} />)}

      </PieFijo>

      {hojaDeCompartir}
      <LiveStyles />
    </div>
  )
}

export default function RondaLibrePage() {
  return (
    <Suspense fallback={<LoadingView />}>
      <RondaLibrePageContent />
    </Suspense>
  )
}
