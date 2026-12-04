'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { leerCampoHandicap } from '@/golf/handicap-index-range'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { useToast } from '@/hooks/useToast'
import { ConfirmModal } from '@/components/ConfirmModal'
import { useTees } from './hooks/useTees'
import { useProfileSearch } from './hooks/useProfileSearch'
import { usePlayers } from './hooks/usePlayers'
import { useGroups, NOTA_GRUPOS_FIJOS } from './hooks/useGroups'
import { desinscribir } from './hooks/desinscribir'
import { useRefrescoDelCierre } from './hooks/useRefrescoDelCierre'
import { useTournamentLifecycle } from './hooks/useTournamentLifecycle'
import { TeesAssignmentSection } from './components/TeesAssignmentSection'
import { TournamentInvitationCard } from './components/TournamentInvitationCard'
import { TorneoDosFormatosCard } from './components/TorneoDosFormatosCard'
import { useTorneoDosFormatos } from './hooks/useTorneoDosFormatos'
import { InscribirPlayerForm, type InscribirMode } from './components/InscribirPlayerForm'
import { CupoSection } from './components/CupoSection'
import { GroupsSection } from './components/GroupsSection'
import { PuntajeDeLaCopaSection } from './components/PuntajeDeLaCopaSection'
import { isMatchPlayFormat, isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { PlayersTable } from './components/PlayersTable'
import { useCategoriaDeInscrito } from './hooks/useCategoriaDeInscrito'
import { useHcpEditor } from '../scoring/hooks/useHcpEditor'
import { firmaDeParejas, useHandicapDeParejas } from './hooks/useHandicapDeParejas'
import { TournamentActionsBar } from './components/TournamentActionsBar'
import { AccionesDeGestion } from './components/AccionesDeGestion'
import { listPlayers, type PlayerRow } from '@/lib/data/tournaments/players'
import { playerGenderOf, resolvePlayerTee } from '@/golf/courses/resolve-player-tee'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { usePestanaDelPanel } from './hooks/usePestanaDelPanel'
import { PestanasDelPanel, idDelPanelDePestana, idDeLaPestana } from './components/PestanasDelPanel'
import { EncabezadoDelPanel } from './components/EncabezadoDelPanel'
import { EnlaceDelPanel, PasoSinContenido } from './components/PiezasDelPaso'
import { RevisarEIniciarSheet } from './components/RevisarEIniciarSheet'
import { useHojaDeInicio } from './hooks/useHojaDeInicio'
import { useHoyosDelTorneo } from './hooks/useHoyosDelTorneo'
import { ResumenDelTorneo } from './components/ResumenDelTorneo'
import { SelectorDeHoyos } from './components/SelectorDeHoyos'
import { TarjetaDelOtroFormato } from './components/TarjetaDelOtroFormato'
import { SelectorDeEquipoDelAlta } from './components/SelectorDeEquipoDelAlta'
import { ladosDeLaCopa } from '@/lib/data/tournaments/copa'

import type { Tournament, Category, Player } from './types'
import { isTeamFormat } from './types'

export type { Player } from './types'

interface Props {
  tournament:     Tournament & { codigo?: string | null }
  initialPlayers: Player[]
  categories:     Category[]
}

export default function JugadoresPanel({ tournament, initialPlayers, categories }: Props) {
  const {
    dropdownRef, search, setSearch, results,
    showResults, setShowResults, selectedProfile, setSelectedProfile,
    reset: resetSearch,
  } = useProfileSearch()

  const { showError } = useToast()
  // A qué equipo/categoría entra el alta (antes fijo en la primera: en el Ryder todo invitado quedaba Junior).
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id || '')
  const [tournamentStatus, setTournamentStatus] = useState(tournament.status)
  const { pestana, irA } = usePestanaDelPanel(tournamentStatus)
  const dosFormatos = useTorneoDosFormatos(tournament.slug, tournamentStatus)
  const hoyos = useHoyosDelTorneo(tournament, tournamentStatus)
  const portada = dosFormatos.vinculo?.compartible ? { slug: dosFormatos.vinculo.slug, nombre: dosFormatos.vinculo.nombre } : null

  // Inscripción: modo búsqueda de perfil existente vs invitado sin cuenta.
  const [mode, setMode] = useState<InscribirMode>('search')
  const [guestName, setGuestName] = useState('')
  const [guestHcp, setGuestHcp] = useState('')
  // Solo el tee TOCADO se guarda como manual: sin tocar nada el invitado hereda el de su categoría o el del torneo
  // (el que se ve marcado) y lo sigue si después cambia de categoría.
  const [guestTee, setGuestTee] = useState<string | null>(null)

  const {
    players, setPlayers, loading,
    fetchPlayers, inscribirPlayer, inscribirGuest, inscribirBatch, withdrawPlayer, disqualifyPlayer,
    confirmModalProps: playersModalProps,
  } = usePlayers({ tournament, categories, initialPlayers })

  const handleInscribir = () => inscribirPlayer(selectedProfile, selectedCat, resetSearch)
  const handleInscribirGuest = () =>
    // El botón solo se habilita con el campo vacío (null) u ok (el número leído).
    inscribirGuest(guestName, leerCampoHandicap(guestHcp).valor, guestTee, selectedCat, () => {
      setGuestName('')
      setGuestHcp('')
      setGuestTee(null)
    })
  const handleInscribirBatch = async (entries: Array<{ name: string; hcp: number | null }>) =>
    inscribirBatch(entries, selectedCat)
  const handleDescalificar = disqualifyPlayer

  const {
    groups, gruposCargados, gruposFijos, notaGruposFijos, newGroupName, setNewGroupName, newGroupTeeTime, setNewGroupTeeTime,
    creatingGroup, teeStartTime, setTeeStartTime, teeInterval, setTeeInterval,
    generatingTees, fetchGroups, handleCreateGroup, handleDeleteGroup,
    handleGenerateTeeTimes, handleAssignPlayer, getPlayerGroupId,
    removePlayerAndRebalance,
  } = useGroups({ tournament, players, tournamentStatus })

  // Antes del inicio: eliminar y rebalancear. En juego: WD, sin tocar los grupos (#810).
  const handleDesinscribir = (playerId: string) =>
    desinscribir({
      playerId,
      status: tournamentStatus,
      grupos: groups,
      retirar: (id) => withdrawPlayer(id, gruposFijos),
      rebalancear: removePlayerAndRebalance,
    }).catch((err) => {
      void captureError(err, { context: 'organizador-jugadores.desinscribir', level: 'error', meta: { playerId } })
      showError('No se pudieron ordenar los grupos', 'Recarga la página y revisa los grupos.')
    })

  const {
    starting, preparandoInicio, closing, opening, allRoundsClosed,
    checkAllRoundsClosed, handleStartTournament,
    aprobadosCount,
    handleOpenInscriptions, handleRevertToDraft,
    handleCancelTournament, handleCloseTournament,
    handleReopenTournament,
    confirmModalProps: lifecycleModalProps,
  } = useTournamentLifecycle({ tournament, players, groups, gruposCargados, setTournamentStatus })

  // Alto de la barra fija de acciones; 180 hasta que se mide (primer paint).
  const [altoBarra, setAltoBarra] = useState(180)

  // Formato de equipos: el grupo de salida ES el equipo (modelo PM 2026-06-02).
  const teamFormat = isTeamFormat(tournament.format)
  const teamSize = tournament.team_config?.size ?? 2

  // Fetch groups with their players
  // Check if all rounds in the latest round_number are closed
  // Initial load of groups + round status
  useEffect(() => {
    fetchGroups()
    if (tournamentStatus === 'in_progress') {
      checkAllRoundsClosed()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, tournamentStatus])
  // En juego, «Cerrar torneo» aparece apenas se finaliza la última tarjeta, sin recargar el panel.
  useRefrescoDelCierre(tournamentStatus === 'in_progress', checkAllRoundsClosed)

  // ───── Tee por jugador (bug #6 inbox; LB Open: en todo torneo, no solo en modo manual) ─────
  // El tee manual del inscrito manda sobre el de su categoría y el del torneo (`resolvePlayerTee`), en cualquier modo:
  // antes de iniciar, la sección aparece siempre que la cancha tenga tees. En juego, solo en modo manual (como antes):
  // la tarjeta ya se armó con el tee de cada uno y cambiarlo ahí no la toca.
  const teesManualMode =
    tournament.tees === 'manual' ||
    (tournament.rounds ?? []).some((r) => r?.tee_assignment_mode === 'manual')
  const tees = useTees({ slug: tournament.slug, courseId: tournament.course_id })
  const categoriaDelAlta = categories.find((c) => c.id === selectedCat) ?? null
  const teeHeredado = resolvePlayerTee({
    playerTeeId: null,
    categoryDefaultTeeColor: categoriaDelAlta?.default_tee_color ?? null,
    tournamentTeesGlobal: tournament.tees ?? null,
    courseTees: tees.courseTees,
    playerGender: playerGenderOf({ categories: categoriaDelAlta }),
  }).tee
  const mostrarTees = tees.courseTees.length > 0 && (torneoSinEmpezar(tournamentStatus) || teesManualMode)
  const [playersWithTees, setPlayersWithTees] = useState<PlayerRow[]>([])
  // La sección de tees lleva su propia lista (tee por defecto de la categoría, índice y HCP): tras cambiar la
  // categoría o el hándicap de un inscrito se relee.
  const [inscritosCambiados, setInscritosCambiados] = useState(0)
  const categoria = useCategoriaDeInscrito({
    slug: tournament.slug, categories, setPlayers, tournamentStatus,
    onGuardada: () => setInscritosCambiados((n) => n + 1),
  })
  const hcpEditor = useHcpEditor({
    slug: tournament.slug,
    hcpCalcMode: tournament.hcp_calc_mode,
    course: tournament.courses ?? null,
    onSaved: (playerId, value) => {
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, handicap_at_registration: value } : p)))
      setInscritosCambiados((n) => n + 1)
    },
    onConflicto: () => {
      void fetchPlayers()
      setInscritosCambiados((n) => n + 1)
    },
  })
  useEffect(() => {
    if (!mostrarTees) return
    const supabase = createClient()
    // Una recarga por cambio guardado: solo la última vigente escribe (no gana la que llega al final).
    let vigente = true
    void listPlayers(supabase, tournament.id)
      .then((r) => { if (vigente) setPlayersWithTees(r) })
      .catch(() => { /* swallow: motor sigue funcionando con fallback */ })
    return () => { vigente = false }
  }, [mostrarTees, tournament.id, players.length, inscritosCambiados])

  // Hándicap de pareja (scramble/foursome, LB Open): el calculado y el del comité, antes de iniciar.
  const parejasActivas = isSharedBallFormat(resolveFormatoJuego(tournament)) && torneoSinEmpezar(tournamentStatus)
  const firmaParejas = firmaDeParejas(groups, players, playersWithTees)
  const handicapDeParejas = useHandicapDeParejas({
    slug: tournament.slug,
    activo: parejasActivas,
    firma: firmaParejas,
    onGuardado: fetchGroups,
  })

  const hojaDeInicio = useHojaDeInicio({
    tournament, players, groups, gruposCargados, inscritosConTee: playersWithTees, courseTees: tees.courseTees,
  })

  const conTees = mostrarTees && (
    <TeesAssignmentSection
      players={playersWithTees}
      courseTees={tees.courseTees}
      // El tee del torneo, como lo lee el motor: un nombre («Azules») hace de fallback; 'manual' o
      // 'per_player' no calzan con ningún tee y quedan en source='none' (motor decide).
      tournamentTeesGlobal={tournament.tees ?? null}
      hcpCalcMode={tournament.hcp_calc_mode}
      loading={tees.loading}
      errors={tees.errors}
      onAssign={async (playerId, teeId) => {
        try {
          await tees.assignTee(playerId, teeId)
          const supabase = createClient()
          const fresh = await listPlayers(supabase, tournament.id)
          setPlayersWithTees(fresh)
        } catch { /* el useTees ya populated errors map */ }
      }}
    />
  )

  return (
    // Holgura inferior = altura medida de la barra fija de acciones, así no tapa la tabla.
    <div className="organizador-jugadores-panel" style={{ '--alto-barra': `${altoBarra}px`, background: 'var(--bg)', minHeight: '100vh', paddingBottom: 'calc(var(--alto-barra) + 24px)' } as CSSProperties}>
      <EncabezadoDelPanel
        nombre={tournament.name}
        cancha={tournament.courses ? (tournament.courses as unknown as { nombre?: string }).nombre || 'Cancha' : null}
        status={tournamentStatus}
      >
        <PestanasDelPanel vigente={pestana} onCambiar={irA} />
      </EncabezadoDelPanel>

      <div role="tabpanel" id={idDelPanelDePestana(pestana)} aria-labelledby={idDeLaPestana(pestana)} style={{ maxWidth: '900px', margin: '0 auto', padding: '20px 16px' }}>
        {pestana === 'preparar' && (
          <>
            <ResumenDelTorneo tournament={tournament} categories={categories} />
            <SelectorDeHoyos {...hoyos} onElegir={(o) => void hoyos.elegir(o)} />
            {dosFormatos.vinculo ? (
              <>
                <TarjetaDelOtroFormato vinculo={dosFormatos.vinculo} torneoId={tournament.id} />
                {/* Orden, nombre, portada y desvincular siguen a mano, plegados bajo la tarjeta. */}
                <details style={{ marginTop: 8 }}>
                  <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--text-2)', fontSize: 15 }}>Portada del evento</summary>
                  <TorneoDosFormatosCard dos={dosFormatos} tournamentName={tournament.name} />
                </details>
              </>
            ) : (
              <TorneoDosFormatosCard dos={dosFormatos} tournamentName={tournament.name} />
            )}
            <CupoSection slug={tournament.slug} initialMax={tournament.max_players ?? null} approvedCount={aprobadosCount} />
          </>
        )}

        {pestana === 'inscritos' && (
          <>
            {tournament.codigo && (
              <TournamentInvitationCard slug={tournament.slug} codigo={tournament.codigo} tournamentName={tournament.name} status={tournamentStatus} portada={portada} />
            )}
            <SelectorDeEquipoDelAlta
              categorias={categories}
              elegida={selectedCat}
              onElegir={setSelectedCat}
              etiqueta={isMatchPlayFormat(resolveFormatoJuego(tournament)) && ladosDeLaCopa(categories) ? 'Equipo' : 'Categoría'}
            />
            <InscribirPlayerForm
              dropdownRef={dropdownRef}
              search={search}
              setSearch={setSearch}
              results={results}
              showResults={showResults}
              setShowResults={setShowResults}
              selectedProfile={selectedProfile}
              setSelectedProfile={setSelectedProfile}
              loading={loading}
              onInscribir={handleInscribir}
              mode={mode}
              setMode={setMode}
              guestName={guestName}
              setGuestName={setGuestName}
              guestHcp={guestHcp}
              setGuestHcp={setGuestHcp}
              teeDelInvitado={{ courseTees: tees.courseTees, teeId: guestTee ?? teeHeredado?.id ?? null, onTee: setGuestTee }}
              onInscribirGuest={handleInscribirGuest}
              onInscribirBatch={handleInscribirBatch}
              hcpCalcMode={tournament.hcp_calc_mode}
              avisoSinGrupo={gruposFijos ? NOTA_GRUPOS_FIJOS.altaSinGrupo : null}
            />
            <PlayersTable
              players={players}
              groups={groups}
              tournamentStatus={tournamentStatus}
              hcpCalcMode={tournament.hcp_calc_mode}
              hcpEditor={hcpEditor}
              getPlayerGroupId={getPlayerGroupId}
              notaGruposFijos={notaGruposFijos}
              onAssignPlayer={handleAssignPlayer}
              categories={categories}
              onAssignCategory={categoria.cambiarCategoria}
              guardandoCategoriaIds={categoria.guardandoIds}
              onWithdraw={handleDesinscribir}
              onDisqualify={handleDescalificar}
            />
            {/* Tee por jugador (bug #6 inbox): antes de iniciar en todo torneo cuya cancha tenga tees */}
            {conTees}
          </>
        )}

        {pestana === 'grupos' && (
          <>
            <GroupsSection
              tournamentStatus={tournamentStatus}
              groups={groups}
              newGroupName={newGroupName}
              setNewGroupName={setNewGroupName}
              newGroupTeeTime={newGroupTeeTime}
              setNewGroupTeeTime={setNewGroupTeeTime}
              creatingGroup={creatingGroup}
              onCreateGroup={handleCreateGroup}
              teeStartTime={teeStartTime}
              setTeeStartTime={setTeeStartTime}
              teeInterval={teeInterval}
              setTeeInterval={setTeeInterval}
              generatingTees={generatingTees}
              onGenerateTeeTimes={handleGenerateTeeTimes}
              onDeleteGroup={handleDeleteGroup}
              notaGruposFijos={notaGruposFijos}
              isTeam={teamFormat}
              teamSize={teamSize}
              handicapDeParejas={
                isSharedBallFormat(resolveFormatoJuego(tournament))
                  ? { ...handicapDeParejas, editable: parejasActivas }
                  : null
              }
            />
            {/* Copa match play: cada grupo es un match y puede valer 1, 2 o 3 puntos (decisión 01-dic). */}
            {isMatchPlayFormat(resolveFormatoJuego(tournament)) && (
              <PuntajeDeLaCopaSection slug={tournament.slug} clave={groups.map((g) => g.id).join(',')} />
            )}
            <EnlaceDelPanel href={`/organizador/${tournament.slug}/salida`}>Hoja de salida</EnlaceDelPanel>
          </>
        )}

        {pestana === 'en_juego' && (
          tournamentStatus === 'in_progress' ? (
            <>
              <EnlaceDelPanel href={`/organizador/${tournament.slug}/scoring`}>Ver scoring</EnlaceDelPanel>
              <EnlaceDelPanel href={`/organizador/${tournament.slug}/salida`}>Hoja de salida</EnlaceDelPanel>
            </>
          ) : (
            <PasoSinContenido>
              {torneoSinEmpezar(tournamentStatus) ? 'Cuando inicies el torneo, aquí sigues el juego.' : 'El torneo ya terminó.'}
            </PasoSinContenido>
          )
        )}

        {pestana === 'cierre' && (
          <>
            {tournamentStatus === 'in_progress' && (
              <PasoSinContenido>
                {allRoundsClosed ? 'Todas las tarjetas están cerradas: ya puedes cerrar el torneo.' : 'Cuando se cierren todas las tarjetas, aquí cierras el torneo.'}
              </PasoSinContenido>
            )}
            {(tournamentStatus === 'closed' || tournamentStatus === 'published') && (
              <EnlaceDelPanel href={`/torneo/${tournament.slug}`}>Ver leaderboard</EnlaceDelPanel>
            )}
            <AccionesDeGestion
              tournamentStatus={tournamentStatus}
              opening={opening}
              onCancel={handleCancelTournament}
              onRevertToDraft={handleRevertToDraft}
            />
          </>
        )}
      </div>

      <TournamentActionsBar
        tournamentStatus={tournamentStatus}
        slug={tournament.slug}
        portadaSlug={portada?.slug ?? null}
        playersCount={aprobadosCount}
        starting={starting}
        preparandoInicio={preparandoInicio}
        closing={closing}
        opening={opening}
        allRoundsClosed={allRoundsClosed}
        onStart={hojaDeInicio.abrir}
        onOpenInscriptions={handleOpenInscriptions}
        onClose={handleCloseTournament}
        onReopen={handleReopenTournament}
        onAltura={setAltoBarra}
      />

      <RevisarEIniciarSheet
        abierto={hojaDeInicio.abierta && torneoSinEmpezar(tournamentStatus)}
        onCerrar={hojaDeInicio.cerrar}
        lista={hojaDeInicio.lista}
        ocupado={starting || preparandoInicio}
        onElegir={(paso) => { hojaDeInicio.cerrar(); irA(paso) }}
        onIniciar={() => { hojaDeInicio.cerrar(); void handleStartTournament(hojaDeInicio.lista?.sinIndiceIds ?? []) }}
      />

      {/* Modales de confirmación (reemplazan window.confirm nativo) */}
      <ConfirmModal {...lifecycleModalProps} />
      <ConfirmModal {...playersModalProps} />
      <ConfirmModal {...categoria.confirmModalProps} />
    </div>
  )
}
