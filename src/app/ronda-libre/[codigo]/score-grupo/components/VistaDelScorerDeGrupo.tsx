'use client'

import { useRouter } from 'next/navigation'
import { marcarEquipoTomado } from '@/lib/ronda/equipos-tomados'
import { BrandedLoading } from '@/components/ronda/BrandedLoading'
import { ScorerMessageScreen } from '@/components/ronda/ScorerMessageScreen'
import { ConfirmarFinalizarHoja } from '@/components/ronda/ConfirmarFinalizarHoja'
import { hojaFinalizarGrupo, hojaTerminarEquipo, TEXTO_TARJETA_COMPLETA_EQUIPO } from '@/components/ronda/finalizar-copy'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'
import { getYardajeForTee } from '@/types/ronda'
import { isTeamFormat, isSharedBallFormat } from '@/golf/formats'
import { puedeDescartarRonda, origenSegunSuTorneo } from '@/golf/ronda-libre/permisos'
import { nombreDelCreador } from '@/golf/ronda-libre/anotador-de-equipo'
import { hayPendientes } from '@/lib/ronda/score-storage'
import { BestBallTeamCard } from './BestBallTeamCard'
import { GrupoScorerHeader } from './GrupoScorerHeader'
import { HoleProgressRow } from './HoleProgressRow'
import { GrupoHoleInfoRow } from './GrupoHoleInfoRow'
import { CompartirEnJuego } from '@/components/ronda/CompartirEnJuego'
import { DENSIDAD_SCORER, FILAS_QUE_ESCONDEN_LINEA_EXTRA } from '@/components/ronda/scorer-densidad'
import { SharedBallTeamCard } from './SharedBallTeamCard'
import { PlayerScoreCard } from './PlayerScoreCard'
import { PieDelScorerGrupo } from './PieDelScorerGrupo'
import { DiscardRoundModal } from './DiscardRoundModal'
import { ConexionScorerBanner } from './ConexionScorerBanner'
import { useSalirDelScorer } from '../hooks/useSalirDelScorer'
import { useCompartirDelScorer } from '../hooks/useCompartirDelScorer'
import { EstadoDelGuardado, envioDeTarjeta } from './EstadoDelGuardado'
import { ElegirEquipo } from './ElegirEquipo'
import { EquiposDeOtroCelular } from './EquiposDeOtroCelular'
import { DejarEsteEquipo } from './DejarEsteEquipo'
import { entregaDeLaTarjeta } from '../hooks/useAnotadorVigente'
import { TarjetaEnOtroTelefono } from './TarjetaEnOtroTelefono'
import { HandicapDeEquipoSheet } from './HandicapDeEquipoSheet'
import { teeDelJugador } from '@/golf/ronda-libre/tee-del-jugador'
import { tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { llevaHandicapDeClub } from '@/golf/ronda-libre/equipos-de-club'
import { FUERA_DEL_HOYO } from '@/golf/formats/skins/motor'
import { EditarSkinsDelScorer } from './EditarSkinsDelScorer'
import { PestanasDeLaTimba, PANEL_DE_PESTANA, ETIQUETAS_DE_EQUIPOS } from '../../components/timba/PestanasDeLaTimba'
import { TablaEnVivoDelScorer } from './TablaEnVivoDelScorer'
import { PanelDelJuego } from '../../components/timba/PanelDelJuego'
import { PuntosEspecialesDelHoyo } from '../../components/PuntosEspecialesDelHoyo'
import { RetiroDeJugadores } from '../../components/timba/RetiroDeJugadores'
import { HojaDeRetiro } from '../../components/timba/HojaDeRetiro'
import { BotonSeRetiro, DETALLE_RETIRO_TORNEO, FilaDelRetirado } from './RetiroEnLaTarjeta'
import { AvisoMarcasRechazadas } from '../../components/timba/AvisoMarcasRechazadas'
import { resultadoDelMatchDecidido } from '@/golf/ronda-libre/match-de-la-ronda'
import type { MotorDeTarjeta } from '../hooks/useMotorDeTarjeta'
import { AyudaGanaElHoyo, TarjetaDelMatchEnJuego, algunoRecibeGolpeEnElHoyo, necesitaAyudaGanaElHoyo } from './copa/MatchDeLaSalida'
import { LeyendaDeGolpes } from './copa/FilaDeJugadorDelMatch'

/** Padding superior del panel Juego: el encabezado fijo de la tabla sube lo mismo para pegarse al borde. */
const PADDING_PANEL_JUEGO_PX = 16

/** Pantalla del scorer de grupo: pinta el estado de UNA tarjeta (`useMotorDeTarjeta`). Sin lógica propia. */
export function VistaDelScorerDeGrupo({ motor }: { motor: MotorDeTarjeta }) {
  const {
    codigo, ronda, loading, loadError, eleccion, anotador, conexion, tarjeta, pendienteDeEnvio, sesionPerdida, rondaCerrada,
    holeData, maxThru, currentHole, setCurrentHole, modoLabel, anotadorNombre, totalHoles,
    conPuntosEspeciales, timba, conPestanas, pestana, setPestana, esTimba, esSkins, enTablaEnVivo,
    teamEquipos, equiposDeOtroCelular, torneo, parMap, holeDataMap, playerHcp, playerDisplayHcp, sinIndice,
    finalizing, cerrando, congelada, repintando, marcarInteraccion, retiro, nav, ordenHoyos, currentHoleIdx, isLastHole,
    hoyoCompleto, hoyoConGolpe, par, muestraGolpesPorHoyo, maxStrokesOnHole, unCelularPorEquipo, liberaEsteCelular,
    valorSkins, authUserId, scores, fueraSkins, recargar, saveAllScores, bestBall, jugadores, modoJuego, formatoJuego,
    anotar, anotarEquipo, totalesDeEquipo, foursomeInvertido, toggleFoursomeInvertido, drivesDe, freno, paso, handicap,
    getPlayerTotal, holesWithScores, getDotHcp, isMatchPlay, matchResult, strokesEnHoyo, siAllocByHole, showNetStableford,
    hoyoDadoDe, hoyosSinAnotar, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba,
    hoyosPorMarcar, cruceSinTerminar, cruceQuedoEnElHoyo, matchDeLaHoja, canFinalize, siguienteConDrive, cerrarSiNoFrena,
    terminar, finalizeRound, confirmFinalize, setConfirmFinalize, confirmarTerminar, setConfirmarTerminar,
    descarteCerrado, showDiscardConfirm, setShowDiscardConfirm, discarding, discardRound,
  } = motor
  // La flecha de salir lleva a la portada del evento (LB Open); si no es de uno, a la ronda.
  const router = useRouter()
  const salirA = useSalirDelScorer(codigo, torneo?.torneoId)
  // Compartir: en un torneo, el evento (o el torneo); en una ronda libre, la ronda.
  const compartir = useCompartirDelScorer(codigo, torneo, { unCelularPorEquipo })

  // Match play de dos (ronda libre, o una tarjeta de copa con ?clasico=1): la tarjeta del match (pantalla 9), sin totales.
  const tarjetaDeMatch = isMatchPlay && jugadores.length === 2 && !isTeamFormat(formatoJuego)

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

  // «Sin conexión» abajo en las TRES pestañas (en Scorecard, sobre la barra; en Leaderboard / Juego, al pie): al aparecer
  // achica el panel por abajo y no mueve los + / − (arriba los empujaba ~55 px en pleno toque); y montado siempre, para que el banner global (fijo arriba, sobre
  // el encabezado) siga callado también en Leaderboard / Juego (Fable #1000 v2 P2-1).
  const avisoDeConexion = (
    <ConexionScorerBanner conexion={conexion} codigo={codigo} sesionPerdida={sesionPerdida} />
  )

  return (
    <div className="scorer-pantalla" style={{ background: theme.bg, height: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column', userSelect: 'none' }}>


      <GrupoScorerHeader
        currentHole={currentHole}
        modoLabel={modoLabel}
        anotadorNombre={anotadorNombre}
        maxThru={maxThru}
        totalHoles={totalHoles}
        onExit={() => router.push(salirA)}
        theme={theme}
        estadoDeGuardado={<EstadoDelGuardado tarjetas={[envioDeTarjeta(motor)]} />}
      />

      {conPuntosEspeciales && <AvisoMarcasRechazadas lineas={timba.lineasRechazadas} onEntendido={timba.marcas.descartarRechazadas} />}
      {conPestanas && (
        <div style={{ padding: `${DENSIDAD_SCORER.franjaPy} 8px 0` }}>
          <PestanasDeLaTimba activa={pestana} onCambiar={setPestana} etiquetas={esTimba ? undefined : ETIQUETAS_DE_EQUIPOS} />
        </div>
      )}

      {enTablaEnVivo && ronda ? (
        <>
        <div id={PANEL_DE_PESTANA('juego')} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: '12px 8px', minHeight: 0 }}>
          <TablaEnVivoDelScorer
            ronda={ronda} propios={teamEquipos} ajenos={equiposDeOtroCelular} torneo={torneo}
            parMap={parMap} holeDataMap={holeDataMap} playerHcp={playerHcp} playerDisplayHcp={playerDisplayHcp} sinIndice={sinIndice}
          />
        </div>
        {avisoDeConexion}
        </>
      ) : esTimba && pestana === 'juego' ? (
        <>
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
        {avisoDeConexion}
        </>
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
        showNetStableford={muestraGolpesPorHoyo && !tarjetaDeMatch}
        maxStrokes={maxStrokesOnHole}
        // Un celular: anota por todo el grupo, solo se invita a seguir. Un celular por equipo: también a anotar el suyo.
        accion={<CompartirEnJuego de={compartir.de} enlaces={compartir.enlaces} color={theme.textFaint} />}
        theme={theme}
        skins={esSkins ? valorSkins : undefined}
      />

      {/* Player columns — scrollable main area */}
      <div
        id={conPestanas ? PANEL_DE_PESTANA('tarjeta') : undefined}
        role={conPestanas ? 'tabpanel' : undefined}
        style={{ flex: 1, overflowY: 'auto', padding: `${DENSIDAD_SCORER.panelPy} 8px`, minHeight: 0 }}
        {...nav.swipeHandlers}
      >
        {/* Con 4 filas o más, en pantalla baja se esconde la línea extra de cada tarjeta (`DENSIDAD_SCORER.lineaExtra`). */}
        <div data-muchas-filas={jugadores.length >= FILAS_QUE_ESCONDEN_LINEA_EXTRA || undefined} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {esSkins && (
            <EditarSkinsDelScorer
              ronda={ronda} vista={timba.vistaSkins} userId={authUserId} enElHoyoDeSalida={currentHole === ordenHoyos[0]}
              scores={scores} fuera={fueraSkins} onGuardado={() => { void recargar(); void timba.recargar() }}
            />
          )}
          {/* Best Ball — 1 score por jugador, agrupados por equipo */}
          {bestBall && teamEquipos.map((equipo) => (
            <BestBallTeamCard
              key={equipo.id}
              equipo={equipo}
              jugadores={jugadores}
              scores={scores}
              playerHcp={playerHcp}
              playerDisplayHcp={playerDisplayHcp}
              sinIndice={sinIndice}
              playerDotHcps={bestBall.playerDotHcps}
              modoJuego={modoJuego}
              currentHole={currentHole}
              par={par}
              strokeIndex={holeData.stroke_index}
              parMap={parMap}
              strokeIndexByHole={bestBall.strokeIndexByHole}
              totalHoles={totalHoles}
              hoyos={ordenHoyos}
              onIncrement={(jid) => anotar(jid, 1)}
              onDecrement={(jid) => anotar(jid, -1)}
              theme={theme}
            />
          ))}

          {/* Team scoring for Scramble/Foursome */}
          {isSharedBallFormat(formatoJuego) && teamEquipos.length > 0 && teamEquipos.map(equipo => retiro.retiradoEn(equipo.id, currentHole) != null ? (
            <FilaDelRetirado key={equipo.id} nombre={equipo.nombre} desde={retiro.retiradoEn(equipo.id, currentHole) as number} deTorneo descalificado={retiro.descalificado(equipo.id)} onDeshacer={() => retiro.deshacer(equipo.id)} ocupado={retiro.enCurso || cerrando} />
          ) : (
            <SharedBallTeamCard
              accion={!cerrando && !congelada && retiro.ofrece(equipo.id) ? <BotonSeRetiro nombre={equipo.nombre} disabled={retiro.enCurso} onClick={() => retiro.pedir(equipo.id)} /> : undefined}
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
              faltaGolpe={paso.faltaGolpe(equipo.id)}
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
          {tarjetaDeMatch && <TarjetaDelMatchEnJuego motor={motor} alTocar={marcarInteraccion} theme={theme} />}
          {tarjetaDeMatch && algunoRecibeGolpeEnElHoyo(motor) && <LeyendaDeGolpes theme={theme} />}
          {tarjetaDeMatch && necesitaAyudaGanaElHoyo(motor) && <AyudaGanaElHoyo theme={theme} />}
          {!isTeamFormat(formatoJuego) && !tarjetaDeMatch && jugadores.map(j => (esTimba || retiro.deTorneo) && retiro.retiradoEn(j.id, currentHole) != null ? (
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
              sinIndice={sinIndice.includes(j.id)}
              dotHcp={getDotHcp(j.id)}
              golpesEnHoyo={isMatchPlay ? (h: number) => strokesEnHoyo(j.id, h) : undefined}
              siAllocByHole={siAllocByHole}
              ordenHoyos={ordenHoyos}
              holeDataMap={holeDataMap}
              totalHoles={totalHoles}
              modoJuego={modoJuego}
              formatoJuego={formatoJuego}
              tablaStableford={tablaStablefordDeLaRonda(ronda)}
              showNetStableford={showNetStableford}
              muestraGolpes={muestraGolpesPorHoyo}
              onChange={(delta) => anotar(j.id, delta)}
              fuera={fueraSkins?.[j.id]}
              onFueraDelHoyo={esSkins ? () => anotar(j.id, FUERA_DEL_HOYO) : undefined}
              faltaGolpe={paso.faltaGolpe(j.id)} noSeJuega={paso.noSeJuega(j.id)} hoyoDado={hoyoDadoDe(j.id)}
              theme={theme}
              accion={(esTimba || retiro.deTorneo) && !cerrando && !congelada && retiro.ofrece(j.id) ? (
                <BotonSeRetiro nombre={j.nombre} disabled={timba.marcas.retirando || retiro.enCurso}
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

      {avisoDeConexion}

      {/* Aviso sobre la barra (tarjeta completa o, en match play decidido, el resultado) + Anterior / Siguiente / Finalizar. */}
      <PieDelScorerGrupo
        matchResult={matchResult} jugadores={jugadores} hoyoSiguiente={ordenHoyos[currentHoleIdx + 1]}
        tarjetaCompleta={hoyosSinAnotar === 0 && hoyosSinJugarTimba.length === 0}
        textoTarjetaCompleta={unCelularPorEquipo ? TEXTO_TARJETA_COMPLETA_EQUIPO : undefined}
        irAlHoyo={setCurrentHole}
        currentHoleIdx={currentHoleIdx}
        hoyoAnterior={ordenHoyos[currentHoleIdx - 1]}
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
          {...hojaFinalizarGrupo({ esTimba, esSkins, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba, hoyosPorMarcar, resultadoMatch: resultadoDelMatchDecidido(matchDeLaHoja, jugadores), cruceSinTerminar, quedoEnElHoyo: cruceQuedoEnElHoyo })}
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
          en una tarjeta de torneo (la crea el organizador; el RPC nunca la descarta) ni cuando el servidor ya dijo que
          esta ronda no se descarta (`descarteCerrado`). En «Leaderboard» no va: quedaba
          solo bajo la tabla y se leía como el botón principal (usuario sintético 27-nov). */}
      {puedeDescartarRonda(ronda, authUserId, origenSegunSuTorneo(torneo)) && !descarteCerrado && !enTablaEnVivo && (
        <DiscardRoundModal
          showConfirm={showDiscardConfirm}
          setShowConfirm={setShowDiscardConfirm}
          discarding={discarding}
          bloqueado={congelada}
          onDiscard={discardRound}
        />
      )}
    </div>
  )
}
