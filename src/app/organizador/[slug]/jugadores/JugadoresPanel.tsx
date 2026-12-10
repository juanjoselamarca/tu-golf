'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { quitarUnionPendienteDeLaUrl, unionPendienteDeLaUrl } from '@/lib/dos-formatos-cliente'
import { inscribeElComite } from '@/golf/torneo/dos-formatos'
import { volverDelPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { useInicioPedidoEnLaUrl } from './hooks/useInicioPedidoEnLaUrl'
import { leerCampoHandicap } from '@/golf/handicap-index-range'
import { captureError } from '@/lib/error-tracking'
import { useToast } from '@/hooks/useToast'
import { ConfirmModal } from '@/components/ConfirmModal'
import { useTees } from './hooks/useTees'
import { useProfileSearch } from './hooks/useProfileSearch'
import { usePlayers } from './hooks/usePlayers'
import { useGroups, NOTA_GRUPOS_FIJOS } from './hooks/useGroups'
import { desinscribir } from './hooks/desinscribir'
import { candidatosDelGrupo, candidatosPorEquipo, motivoGrupoNoDisponible } from './hooks/candidatosPorEquipo'
import { useRefrescoDelCierre } from './hooks/useRefrescoDelCierre'
import { useTournamentLifecycle } from './hooks/useTournamentLifecycle'
import { TournamentInvitationCard } from './components/TournamentInvitationCard'
import { TorneoDosFormatosCard } from './components/TorneoDosFormatosCard'
import { TITULO_UNIR_EN_EVENTO } from '@/golf/torneo/entrada-del-evento'
import { useTorneoDosFormatos } from './hooks/useTorneoDosFormatos'
import { TournamentMembersCard } from './components/TournamentMembersCard'
import { useTournamentMembers } from './hooks/useTournamentMembers'
import type { InscribirMode } from './components/InscribirPlayerForm'
import { AgregarJugadorSheet, BotonAgregarJugador } from './components/AgregarJugadorSheet'
import { useLoteDelAlta } from './hooks/useLoteDelAlta'
import type { LineaDeLaLista, ResultadoDeInscribir } from './hooks/listaPegada'
import { ListaDeInscritos } from './components/ListaDeInscritos'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { useIndiceOHcpDelAlta } from './hooks/useIndiceOHcpDelAlta'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { CupoSection } from './components/CupoSection'
import { GroupsSection } from './components/GroupsSection'
import { PuntajeDeLaCopaSection } from './components/PuntajeDeLaCopaSection'
import { CapitanesDeLaCopaSection } from './components/CapitanesDeLaCopaSection'
import { isMatchPlayFormat, isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { useCategoriaDeInscrito } from './hooks/useCategoriaDeInscrito'
import { useHcpEditor } from '../scoring/hooks/useHcpEditor'
import { firmaDeParejas, useHandicapDeParejas } from './hooks/useHandicapDeParejas'
import { TournamentActionsBar } from './components/TournamentActionsBar'
import { AccionesDeGestion } from './components/AccionesDeGestion'
import { playerGenderOf, resolvePlayerTee } from '@/golf/courses/resolve-player-tee'
import { inscritoAprobado, motivoSinScores, torneoSinEmpezar } from '@/golf/tournament-status'
import { maxJugadoresDelGrupo } from '@/golf/torneo/gestion-en-juego'
import { usePestanaDelPanel } from './hooks/usePestanaDelPanel'
import { PestanasDelPanel, idDelPanelDePestana, idDeLaPestana } from './components/PestanasDelPanel'
import { EncabezadoDelPanel } from './components/EncabezadoDelPanel'
import { stripGenderMarker } from '@/golf/courses/course-name'
import { EnlaceDelPanel, PasoSinContenido } from './components/PiezasDelPaso'
import { RevisarEIniciarSheet } from './components/RevisarEIniciarSheet'
import { errorDeLecturaDeInicio, TEXTO_TEES_SIN_LEER, useHojaDeInicio } from './hooks/useHojaDeInicio'
import { useAnotadorDeGrupos } from './hooks/useAnotadorDeGrupos'
import { etiquetaDelHandicap, useArmadoRapido } from './hooks/useArmadoRapido'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { candidatosAlCambio } from './hooks/cambioDeJugadores'
import { useHoyosDelTorneo } from './hooks/useHoyosDelTorneo'
import { ResumenDelTorneo } from './components/ResumenDelTorneo'
import { SelectorDeHoyos } from './components/SelectorDeHoyos'
import { TarjetaDelOtroFormato } from './components/TarjetaDelOtroFormato'
import { TarjetaDelEvento } from './components/TarjetaDelEvento'
import { TorreDeControl } from './components/TorreDeControl'
import { TarjetasPorFinalizar } from './components/TarjetasPorFinalizar'
import { CierreDelTorneo } from './components/CierreDelTorneo'
import { buildTorneoDelOrganizadorShare } from '@/golf/share/payload'
import { ID_SELECTOR_DE_EQUIPO_DEL_ALTA, SelectorDeEquipoDelAlta } from './components/SelectorDeEquipoDelAlta'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'

import type { Tournament, Category, Player } from './types'
import { isTeamFormat } from './types'

export type { Player } from './types'

interface Props {
  tournament:     Tournament & { codigo?: string | null }
  initialPlayers: Player[]
  categories:     Category[]
  /** El evento en que está, leído en el servidor: el «volver» apunta a su panel desde el primer render. */
  slugDelEventoInicial?: string | null
}

export default function JugadoresPanel({ tournament, initialPlayers, categories, slugDelEventoInicial = null }: Props) {
  const {
    dropdownRef, search, setSearch, results, searching, failed,
    showResults, setShowResults, selectedProfile, setSelectedProfile,
    reset: resetSearch,
  } = useProfileSearch()

  const { showError, showWarning } = useToast()
  // A qué equipo/categoría entra el alta (antes fijo en la primera: en el Ryder todo invitado quedaba Junior).
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id || '')
  const [pidiendoEquipo, setPidiendoEquipo] = useState(false)
  useEffect(() => { if (selectedCat) setPidiendoEquipo(false) }, [selectedCat])
  const [tournamentStatus, setTournamentStatus] = useState(tournament.status)
  // Al volver con «atrás» el navegador restaura la página guardada (torneo, estado y equipos de su primera carga):
  // al montar se piden los datos frescos al servidor y el estado sigue al que llega. Los inscritos se releen en
  // `usePlayers` (07-dic: el panel quedó en «0 inscritos» tras volver de la Hoja de salida).
  const router = useRouter()
  useEffect(() => {
    router.refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { setTournamentStatus(tournament.status) }, [tournament.status])
  const { pestana, irA } = usePestanaDelPanel(tournamentStatus)
  // Recién creado desde «Evento de dos formatos» sin alcanzar a unirse: la tarjeta lo avisa con la unión lista.
  const unionPendiente = unionPendienteDeLaUrl(useSearchParams())
  const dosFormatos = useTorneoDosFormatos(tournament.slug, tournamentStatus)
  const members = useTournamentMembers(tournament.slug)
  const hoyos = useHoyosDelTorneo(tournament, tournamentStatus)
  // Ya unidos (el pedido que pareció fallar sí llegó): la marca sale de la URL para que un «Desvincular» o una recarga
  // posterior no avise «No se alcanzó a unir…» en falso.
  const yaVinculado = dosFormatos.vinculo !== null
  const hayUnionPendiente = unionPendiente !== null
  useEffect(() => {
    if (yaVinculado && hayUnionPendiente) quitarUnionPendienteDeLaUrl()
  }, [yaVinculado, hayUnionPendiente])
  // El aviso de abrir inscripciones sigue la regla del servidor (/unirse): sin saber si es evento, inscribe el comité.
  const avisaInscribeElComite = inscribeElComite(dosFormatos.cargando || dosFormatos.errorDeCarga ? null : yaVinculado)
  // Torneo del evento con la lista abierta: «Agregar jugador» va en la barra, en todas las pestañas (nunca «Compartir
  // link»: el jugador no se inscribe solo), y el de abajo de Inscritos no se repite.
  const agregaDesdeLaBarra = avisaInscribeElComite && tournamentStatus === 'open'
  // El del servidor mientras el cliente carga o si su lectura falla sin nada leído; leído, manda el cliente (se pudo
  // vincular o desvincular desde este panel).
  const slugDelEventoDelVolver = dosFormatos.cargando
    ? slugDelEventoInicial
    : dosFormatos.vinculo?.slug ?? (dosFormatos.errorDeCarga ? slugDelEventoInicial : null)
  const portada = dosFormatos.vinculo?.compartible ? { slug: dosFormatos.vinculo.slug, nombre: dosFormatos.vinculo.nombre } : null
  const compartir = buildTorneoDelOrganizadorShare({ status: tournamentStatus, tournamentName: tournament.name, slug: tournament.slug, portada })

  // Inscripción: modo búsqueda de perfil existente vs invitado sin cuenta.
  const [mode, setMode] = useState<InscribirMode>('search')
  const [guestName, setGuestName] = useState('')
  const lote = useLoteDelAlta()
  // La hoja «Agregar jugador» (diseño v26 · 3).
  const [agregando, setAgregando] = useState(false)
  // Solo el tee TOCADO se guarda como manual: sin tocar nada el invitado hereda el de su categoría o el del torneo
  // (el que se ve marcado) y lo sigue si después cambia de categoría.
  const [guestTee, setGuestTee] = useState<string | null>(null)

  const {
    players, setPlayers, loading,
    fetchPlayers, inscribirPlayer, inscribirGuest, inscribirBatch, withdrawPlayer, disqualifyPlayer,
    confirmModalProps: playersModalProps,
  } = usePlayers({ tournament, categories, initialPlayers })

  // En la copa el equipo se elige cada vez: venía marcado Junior y un Senior entraba como Junior sin que nadie lo notara
  // (simulación LB Open 09-dic). Sin elegir, «Agregar» no inscribe y el selector lo pide.
  const faltaEquipo = () => esCopa && !categories.some((c) => c.id === selectedCat)
  const abrirAlta = () => {
    if (esCopa) setSelectedCat('')
    setPidiendoEquipo(false)
    setAgregando(true)
  }
  // El selector puede quedar fuera de la vista (en el lote va 400 px más arriba del botón): además del aviso junto a
  // él, uno flotante, y el selector sube a la vista.
  const pedirEquipo = () => {
    setPidiendoEquipo(true)
    showWarning('Falta el equipo', 'Elige el equipo arriba y vuelve a tocar «Agregar».')
    document.getElementById(ID_SELECTOR_DE_EQUIPO_DEL_ALTA)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    return false
  }
  const handleInscribir = () => faltaEquipo() ? pedirEquipo() :
    inscribirPlayer(selectedProfile, guestTee, selectedCat, () => { resetSearch(); setGuestTee(null); setAgregando(false) })
  const handleInscribirGuest = () => faltaEquipo() ? pedirEquipo() :
    // El botón solo se habilita con el campo vacío (null) u ok (el número leído). Si se escribió el HCP, el índice
    // que va es el que lo da con su tee (`useIndiceOHcpDelAlta`).
    inscribirGuest(guestName, leerCampoHandicap(alta.indiceTexto).valor, guestTee, selectedCat, () => {
      setGuestName('')
      alta.limpiar()
      setGuestTee(null)
      setAgregando(false)
    })
  const handleInscribirBatch = async (entries: LineaDeLaLista[]): Promise<ResultadoDeInscribir> =>
    faltaEquipo() ? (pedirEquipo(), { agregados: 0, fallidas: [] }) : inscribirBatch(entries, selectedCat)
  const handleDescalificar = disqualifyPlayer

  const {
    groups, gruposCargados, errorAlCargarGrupos, gruposFijos, notaGruposFijos,
    creatingGroup, teeStartTime, setTeeStartTime, teeInterval, setTeeInterval,
    generatingTees, fetchGroups, handleCreateGroup, handleDeleteGroup, handleSetTeeTime, handleRenameGroup, gruposPorSalida, setGruposPorSalida,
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
    starting, preparandoInicio, closing, deleting, opening, allRoundsClosed,
    checkAllRoundsClosed, handleStartTournament,
    aprobadosCount,
    handleOpenInscriptions, handleRevertToDraft,
    handleCancelTournament, handleCloseTournament,
    handleReopenTournament,
    confirmModalProps: lifecycleModalProps,
  } = useTournamentLifecycle({ tournament, tournamentStatus, players, groups, gruposCargados, categorias: categories, setTournamentStatus, inscribeElComite: avisaInscribeElComite })

  // Alto de la barra fija de acciones; 180 hasta que se mide (primer paint).
  const [altoBarra, setAltoBarra] = useState(180)

  // Formato de equipos: el grupo de salida ES el equipo (modelo PM 2026-06-02).
  const teamFormat = isTeamFormat(tournament.format)
  const idsAprobados = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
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
  const categoria = useCategoriaDeInscrito({ slug: tournament.slug, categories, setPlayers, tournamentStatus })
  const hcpEditor = useHcpEditor({
    slug: tournament.slug,
    hcpCalcMode: tournament.hcp_calc_mode,
    course: tournament.courses ?? null,
    onSaved: (playerId, value) => {
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, handicap_at_registration: value } : p)))
    },
    onConflicto: () => { void fetchPlayers() },
  })
  // El HCP (con su tee) se calcula con la misma cadena del motor: tee global y cancha del torneo, en la escala visible
  // del torneo (`escalaDelHcpVisible`: 18, o los 9 que se juegan en una copa del LB Open).
  const torneoHcp = { tees: tournament.tees ?? null, courses: tournament.courses ?? null, escala: escalaDelHcpVisible(tournament) }
  const alta = useIndiceOHcpDelAlta({
    whs: esModoHcpWhs(tournament.hcp_calc_mode),
    inscrito: {
      tee_id: guestTee ?? teeHeredado?.id ?? null,
      categories: categoriaDelAlta ? { default_tee_color: categoriaDelAlta.default_tee_color ?? null, gender: categoriaDelAlta.gender ?? null } : null,
      genero: null,
    },
    torneoHcp, courseTees: tees.courseTees, catalogo: tees.catalogo, teesCargados: tees.cargados,
  })
  const esCopa = isMatchPlayFormat(resolveFormatoJuego(tournament)) && ladosDeLaCopa(categories) != null
  const lados = ladosDeLaCopa(categories)
  // Copa por equipos: lo que se valida por equipo (el match es uno de cada lado) usa estos lados; fuera de ella, null.
  const ladosDeCopa = esCopa ? lados : null
  // El tope de cada grupo: en equipos, el tamaño del torneo (`team_config.size`), no el máximo del formato.
  const capacidadDelGrupo = maxJugadoresDelGrupo(resolveFormatoJuego(tournament), tournament.team_config?.size ?? null)
  const inscritoPorId = new Map(players.map((p) => [p.id, p]))
  const onTee = async (playerId: string, teeId: string | null) => {
    try {
      await tees.assignTee(playerId, teeId)
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, tee_id: teeId } : p)))
    } catch { /* useTees ya dejó el error en su fila */ }
  }

  // Hándicap de pareja (scramble/foursome, LB Open): el calculado y el del comité, antes de iniciar.
  const parejasActivas = isSharedBallFormat(resolveFormatoJuego(tournament)) && torneoSinEmpezar(tournamentStatus)
  const firmaParejas = firmaDeParejas(groups, players)
  const handicapDeParejas = useHandicapDeParejas({
    slug: tournament.slug,
    activo: parejasActivas,
    firma: firmaParejas,
    onGuardado: fetchGroups,
  })

  const anotadorDeGrupos = useAnotadorDeGrupos({
    tournamentId: tournament.id, slug: tournament.slug, groups, players, organizerId: tournament.organizer_id, activo: torneoSinEmpezar(tournamentStatus) && !gruposFijos, fetchGroups,
    // Uno por salida solo en copa y equipos/bola compartida; en stroke play individual cada grupo elige el suyo.
    porSalida: ladosDeCopa != null || teamFormat || isSharedBallFormat(resolveFormatoJuego(tournament)),
  })

  // Atajos del armado (08-dic): «Armar matches» de la copa, parejas de a dos toques, horarios + anotador por salida y
  // cambiar a un jugador por otro. Solo mientras los grupos se rearman.
  const rearmable = tournamentStatus !== 'closed' && !notaGruposFijos
  const armado = useArmadoRapido({
    tournament, players, lados: ladosDeCopa, gruposFijos: !rearmable, fetchGroups, onHandicapBorrado: handicapDeParejas.releer,
    horario: { inicio: teeStartTime, intervalo: teeInterval, porSalida: gruposPorSalida },
  })
  const enAlgunGrupo = new Set(groups.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libresAprobados = players.filter((p) => inscritoAprobado(p.status) && !enAlgunGrupo.has(p.id))
  const libresConEquipo = ladosDeCopa ? libresAprobados.filter((p) => ladoDeLaCategoria(p.category_id, ladosDeCopa) != null).length : 0
  const armaParejas = teamFormat && teamSize === 2
  const atajosDelArmado = rearmable && (ladosDeCopa || armaParejas) ? {
    copa: ladosDeCopa ? { libres: libresConEquipo, sinEquipo: libresAprobados.length - libresConEquipo, onArmar: () => void armado.armarMatches() } : null,
    parejas: armaParejas ? {
      sinPareja: libresAprobados
        .map((p) => ({ id: p.id, nombre: nombreDelInscrito(p), etiqueta: etiquetaDelHandicap(p, tournament.hcp_calc_mode) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      onArmar: armado.armarPareja,
    } : null,
    ocupado: armado.ocupado,
  } : null

  const hojaDeInicio = useHojaDeInicio({
    tournament, players, groups, gruposCargados, courseTees: tees.courseTees, teesCargados: tees.cargados, categorias: categories,
  })
  // «Iniciar» desde el panel del evento: abre esta misma hoja.
  useInicioPedidoEnLaUrl(hojaDeInicio.abrir, tournamentStatus)

  return (
    // Holgura inferior = altura medida de la barra fija de acciones, así no tapa la tabla.
    <div className="organizador-jugadores-panel" style={{ '--alto-barra': `${altoBarra}px`, background: 'var(--bg)', minHeight: '100vh', paddingBottom: 'calc(var(--alto-barra) + 24px)' } as CSSProperties}>
      <EncabezadoDelPanel
        nombre={tournament.name}
        // Sin «(VARONES)»: es la carta que apunta el torneo, no un torneo solo de varones (C9, 07-dic).
        cancha={tournament.courses ? stripGenderMarker((tournament.courses as unknown as { nombre?: string }).nombre ?? '') || 'Cancha' : null}
        status={tournamentStatus}
        compartir={compartir}
        inscribeElComite={avisaInscribeElComite}
        volver={volverDelPanelDelTorneo(slugDelEventoDelVolver)}
      >
        <PestanasDelPanel vigente={pestana} onCambiar={irA} />
      </EncabezadoDelPanel>

      <div role="tabpanel" id={idDelPanelDePestana(pestana)} aria-labelledby={idDeLaPestana(pestana)} style={{ maxWidth: '900px', margin: '0 auto', padding: '20px 16px' }}>
        {pestana === 'preparar' && (
          <>
            <ResumenDelTorneo tournament={tournament} categories={categories} />
            <SelectorDeHoyos {...hoyos} onElegir={(o) => void hoyos.elegir(o)} />
            {/* El evento se maneja desde su panel (Juanjo 9-dic, «casa única»): acá solo el camino hacia allá. Unir a
                mano queda para rescatar una unión que no alcanzó a hacerse al crear el torneo 2 (arriba, avisada) o
                para volver a unir dos separados (abajo y plegado: no compite con preparar el torneo). */}
            {dosFormatos.vinculo ? (
              <TarjetaDelEvento vinculo={dosFormatos.vinculo} torneoId={tournament.id} />
            ) : unionPendiente || dosFormatos.errorDeCarga ? (
              <TorneoDosFormatosCard dos={dosFormatos} tournamentName={tournament.name} unionPendiente={unionPendiente} />
            ) : null}
            {/* En un evento la lista la arma el comité: un tope de inscritos no aplica (simulación LB Open 09-dic). Sin
                saber todavía si es de un evento, no se ofrece. */}
            {!yaVinculado && !dosFormatos.cargando && !dosFormatos.errorDeCarga && (
              <CupoSection slug={tournament.slug} initialMax={tournament.max_players ?? null} approvedCount={aprobadosCount} />
            )}
            <TournamentMembersCard members={members} />
            {!dosFormatos.vinculo && !unionPendiente && !dosFormatos.cargando && !dosFormatos.errorDeCarga
              && dosFormatos.candidatos.length > 0 && torneoSinEmpezar(tournamentStatus) && (
              <details className="mt-6" data-testid="unir-en-evento">
                <summary
                  className="plegable-summary"
                  style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-2)', fontSize: 15, fontWeight: 600 }}
                >
                  {TITULO_UNIR_EN_EVENTO}
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                </summary>
                <div className="mt-2">
                  <TorneoDosFormatosCard dos={dosFormatos} tournamentName={tournament.name} sinTitulo />
                </div>
              </details>
            )}
          </>
        )}

        {pestana === 'inscritos' && (
          <>
            {tournament.codigo && (torneoSinEmpezar(tournamentStatus) ? (
              <TournamentInvitationCard slug={tournament.slug} codigo={tournament.codigo} tournamentName={tournament.name} status={tournamentStatus} portada={portada} inscribeElComite={yaVinculado} />
            ) : (
              // Ya en juego, el QR de inscripción no es lo primero: queda plegado arriba de la lista (sigue a mano para el link).
              <details style={{ marginBottom: 12 }}>
                <summary className="plegable-summary" style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--text-2)', fontSize: 15, gap: 6 }}>Invitación: QR y link<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></summary>
                <TournamentInvitationCard slug={tournament.slug} codigo={tournament.codigo} tournamentName={tournament.name} status={tournamentStatus} portada={portada} inscribeElComite={yaVinculado} />
              </details>
            ))}
            {tees.errorAlCargar && (
              // Sin los tees no hay HCP que mostrar (quedaría «--» sin explicación): se dice y se ofrece reintentar.
              <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '0 0 12px', fontSize: 14, color: 'var(--error-fg)' }}>
                <span>{TEXTO_TEES_SIN_LEER}</span>
                <button type="button" onClick={tees.reintentar} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Reintentar</button>
              </div>
            )}
            <ListaDeInscritos
              players={players}
              contexto={{
                tournamentStatus, hcpCalcMode: tournament.hcp_calc_mode, editor: hcpEditor, torneoHcp,
                courseTees: tees.courseTees, catalogo: tees.catalogo, teesCargados: tees.cargados, teeEditable: mostrarTees,
                teesGuardando: tees.loading, teesErrores: tees.errors, onTee: (id, tee) => void onTee(id, tee),
                lados, categories, rotuloCategoria: esCopa ? 'Equipo' : 'Categoría',
                onCategoria: categoria.cambiarCategoria, guardandoCategoriaIds: categoria.guardandoIds,
                groups, notaGruposFijos, grupoDe: getPlayerGroupId, onGrupo: handleAssignPlayer,
                grupoNoDisponible: (id, g) => {
                  const p = inscritoPorId.get(id)
                  return p ? motivoGrupoNoDisponible(p, g, players, capacidadDelGrupo, ladosDeCopa) : null
                },
                onWithdraw: handleDesinscribir, onDisqualify: handleDescalificar,
              }}
            />
            {!agregaDesdeLaBarra && <BotonAgregarJugador onAbrir={abrirAlta} />}
          </>
        )}

        {pestana === 'grupos' && (
          <>
            <GroupsSection
              tournamentStatus={tournamentStatus}
              groups={groups}
              aprobados={idsAprobados}
              creatingGroup={creatingGroup}
              onCreateGroup={handleCreateGroup}
              teeStartTime={teeStartTime}
              setTeeStartTime={setTeeStartTime}
              teeInterval={teeInterval}
              setTeeInterval={setTeeInterval}
              generatingTees={generatingTees}
              onGenerateTeeTimes={async () => {
                await handleGenerateTeeTimes()
                if (anotadorDeGrupos) await anotadorDeGrupos.emparejarSalidas()
              }}
              gruposPorSalida={gruposPorSalida}
              setGruposPorSalida={setGruposPorSalida}
              onSetTeeTime={async (id, hhmm) => {
                const ok = await handleSetTeeTime(id, hhmm)
                // Uno por salida: si el match cambió de salida, cada salida queda con un anotador que juegue en ella.
                if (ok && anotadorDeGrupos) await anotadorDeGrupos.emparejarSalidas()
                return ok
              }}
              onRenameGroup={handleRenameGroup}
              anotador={anotadorDeGrupos}
              esMatchPlay={isMatchPlayFormat(resolveFormatoJuego(tournament))}
              onDeleteGroup={handleDeleteGroup}
              notaGruposFijos={notaGruposFijos}
              isTeam={teamFormat}
              teamSize={teamSize}
              capacidadDelGrupo={capacidadDelGrupo}
              copa={ladosDeCopa ? { lados: ladosDeCopa, ladoDe: (id) => ladoDeLaCategoria(inscritoPorId.get(id)?.category_id, ladosDeCopa) } : null}
              handicapDeParejas={
                isSharedBallFormat(resolveFormatoJuego(tournament))
                  ? { ...handicapDeParejas, editable: parejasActivas }
                  : null
              }
              armado={atajosDelArmado}
              organizerId={tournament.organizer_id ?? null}
              ponerHorarios={atajosDelArmado ? { onPoner: () => void armado.completarSalidas(), poniendo: armado.ocupado === 'salidas' } : null}
              cambio={rearmable && (ladosDeCopa || armaParejas) ? {
                candidatos: (id) => candidatosAlCambio(id, groups, players, ladosDeCopa),
                onCambiar: armado.cambiar,
                guardando: armado.ocupado === 'cambio',
              } : null}
              asignacion={
                tournamentStatus !== 'closed' && !notaGruposFijos
                  ? {
                    sinGrupo: candidatosPorEquipo(players, groups),
                    // Copa: el «Agregar jugador» de cada match ofrece solo el equipo que le falta.
                    delGrupo: (g) => candidatosDelGrupo(players, groups, ladosDeCopa ? { lados: ladosDeCopa, grupo: g } : null),
                    onAsignar: handleAssignPlayer,
                  }
                  : null
              }
            />
            {/* Copa match play: cada grupo es un match y puede valer 1, 2 o 3 puntos (decisión 01-dic). */}
            {isMatchPlayFormat(resolveFormatoJuego(tournament)) && (
              <PuntajeDeLaCopaSection slug={tournament.slug} clave={groups.map((g) => g.id).join(',')} />
            )}
            {/* Copa: el capitán de cada equipo, uno por equipo (inbox 10-dic). */}
            {isMatchPlayFormat(resolveFormatoJuego(tournament)) && ladosDeCopa && (
              <CapitanesDeLaCopaSection slug={tournament.slug} clave={players.map((p) => `${p.id}:${p.category_id}:${p.status}`).join(',')} />
            )}
            <EnlaceDelPanel href={`/organizador/${tournament.slug}/salida`}>Hoja de salida</EnlaceDelPanel>
          </>
        )}

        {pestana === 'en_juego' && (
          tournamentStatus === 'in_progress' ? (
            <TorreDeControl slug={tournament.slug} tournamentId={tournament.id} />
          ) : (
            <PasoSinContenido>
              {torneoSinEmpezar(tournamentStatus) ? 'Cuando inicies el torneo, aquí sigues el juego.' : 'El torneo ya terminó.'}
            </PasoSinContenido>
          )
        )}

        {pestana === 'cierre' && (
          <>
            {tournamentStatus === 'in_progress' && (allRoundsClosed ? (
              <PasoSinContenido>Todas las tarjetas están cerradas: ya puedes cerrar el torneo.</PasoSinContenido>
            ) : (
              <TarjetasPorFinalizar slug={tournament.slug} tournamentId={tournament.id} onIrAEnJuego={() => irA('en_juego')} />
            ))}
            {/* Cerrado: «Ver leaderboard» ya está en la barra fija (no se repite); acá, compartir el resultado y el otro torneo del evento. */}
            {motivoSinScores(tournamentStatus) === 'cerrado' && (
              <CierreDelTorneo
                compartir={compartir}
                otroFormato={dosFormatos.vinculo ? <TarjetaDelOtroFormato vinculo={dosFormatos.vinculo} torneoId={tournament.id} cerrado /> : null}
              />
            )}
            <AccionesDeGestion
              tournamentStatus={tournamentStatus}
              opening={opening}
              deleting={deleting}
              onCancel={handleCancelTournament}
              onRevertToDraft={handleRevertToDraft}
            />
          </>
        )}
      </div>

      <TournamentActionsBar
        tournamentStatus={tournamentStatus}
        slug={tournament.slug}
        tournamentName={tournament.name}
        portada={portada}
        playersCount={aprobadosCount}
        starting={starting}
        preparandoInicio={preparandoInicio}
        closing={closing}
        opening={opening}
        allRoundsClosed={allRoundsClosed}
        onStart={hojaDeInicio.abrir}
        onOpenInscriptions={handleOpenInscriptions}
        onAgregarJugador={agregaDesdeLaBarra ? () => { if (pestana !== 'inscritos') irA('inscritos'); abrirAlta() } : undefined}
        onClose={handleCloseTournament}
        onReopen={handleReopenTournament}
        onAltura={setAltoBarra}
      />

      <AgregarJugadorSheet
        abierto={agregando}
        onCerrar={() => setAgregando(false)}
        campoEquipo={
          <SelectorDeEquipoDelAlta
            categorias={categories}
            elegida={selectedCat}
            onElegir={setSelectedCat}
            etiqueta={esCopa ? 'Equipo' : 'Categoría'}
            pidiendo={pidiendoEquipo}
            colorDe={(id) => { const l = ladoDeLaCategoria(id, lados); return l ? EQUIPO_DE_COPA[l].relleno : null }}
          />
        }
        dropdownRef={dropdownRef}
        search={search}
        setSearch={setSearch}
        results={results}
        searching={searching}
        failed={failed}
        showResults={showResults}
        setShowResults={setShowResults}
        selectedProfile={selectedProfile}
        setSelectedProfile={setSelectedProfile}
        loading={loading}
        onInscribir={handleInscribir}
        mode={mode}
        setMode={setMode}
        guestName={guestName}
        lote={lote}
        setGuestName={setGuestName}
        guestHcp={alta.indiceTexto}
        setGuestHcp={alta.setIndice}
        hcpDelInvitado={alta.campoHcp}
        teeDelInvitado={{ courseTees: tees.courseTees, teeId: guestTee ?? teeHeredado?.id ?? null, onTee: setGuestTee }}
        onInscribirGuest={handleInscribirGuest}
        onInscribirBatch={handleInscribirBatch}
        hcpCalcMode={tournament.hcp_calc_mode}
        avisoSinGrupo={gruposFijos ? NOTA_GRUPOS_FIJOS.altaSinGrupo : null}
      />

      <RevisarEIniciarSheet
        abierto={hojaDeInicio.abierta && torneoSinEmpezar(tournamentStatus)}
        onCerrar={hojaDeInicio.cerrar}
        lista={hojaDeInicio.lista}
        ocupado={starting || preparandoInicio}
        onElegir={(paso) => { hojaDeInicio.cerrar(); irA(paso) }}
        errorDeLectura={errorDeLecturaDeInicio({ tees: tees.errorAlCargar, grupos: errorAlCargarGrupos, reintentarTees: tees.reintentar, reintentarGrupos: () => { void fetchGroups() } })}
        onIniciar={() => { void handleStartTournament(hojaDeInicio.lista?.sinIndiceIds ?? [], hojaDeInicio.cerrar) }}
      />

      {/* Modales de confirmación (reemplazan window.confirm nativo) */}
      <ConfirmModal {...lifecycleModalProps} />
      <ConfirmModal {...playersModalProps} />
      <ConfirmModal {...categoria.confirmModalProps} />
    </div>
  )
}
