// src/app/torneo/[slug]/page.tsx
//
// Vista publica del torneo. Orchestrator delgado: carga datos via
// `src/lib/data/tournaments/leaderboard.ts`, arma rankings con
// `src/golf/leaderboard/`, y compone los sub-componentes UI.
//
// Refactor 26-may-2026: 917 LOC -> <200 LOC (regla "el que toca, ordena").
//   - Logica de scoring -> src/golf/leaderboard/
//   - Queries Supabase -> src/lib/data/tournaments/leaderboard.ts
//   - Sub-componentes JSX -> components/*

import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import { nombresDePerfil } from '@/lib/data/nombres-de-perfil'
import { desempateDelTorneo } from '@/golf/torneo/desempate-del-torneo'
import { conPuntosPropios, juegaConPuntosPropios, tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import { boardPublicoRondaLibre, etiquetaDelFormato, gwiDelBoardPublico, torneoPublicaNetoCompleto, vistaPublica, type VistaPublica } from '@/lib/data/tournaments/vista-publica'
import { AvisoSoloBruto } from './components/AvisoSoloBruto'
import TournamentTabs from '@/components/TournamentTabs'
import type { GroupData } from '@/components/TournamentTabs'
import TeamLeaderboard from './en-vivo/formats/TeamLeaderboard'
import { EquiposPorJugar, muestraEquiposSinIniciar } from './components/EquiposPorJugar'
import type { LiveTeam } from './en-vivo/types'
import { progresoDelEnVivo, quedaAlguienEnCancha } from './en-vivo/progreso-en-vivo'
import { estadoDelTorneo, type EstadoDelTorneo } from '@/golf/tournament-live-status'
import type { EstadoPorTarjeta } from '@/lib/data/tournaments/teamLeaderboard'
import { armarEquiposDelBoard } from '@/lib/data/tournaments/equipos-del-board'
import { hoyoDeSalidaEfectivo, juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { TournamentBottomSheet } from '@/components/TournamentBottomSheet'
import ShareResultsButton from '@/components/ShareResultsButton'
import { notFound } from 'next/navigation'
import type { Player } from '@/lib/golf-data'
import { createClient } from '@/utils/supabase/server'
import { viewerCanOrFalse } from '@/lib/data/tournaments/viewer-access'
import { formatLabel, type ModoJuego, type FormatoJuego } from '@/golf/core/rules'
import { etiquetaHcpPct, hcpPctDelTorneo } from '@/golf/core/playing-handicap'
import type { JugadorGWIInput } from '@/golf/stats/gwi'

import {
  fetchCourseHoles,
  fetchEnrolledPlayerCount,
  fetchEnrolledPlayerNames,
  fetchLegacyHcpContext,
  fetchLegacyPlayers,
  fetchRondaLibreJugadoresConCourseHcp,
  fetchRoundContexts,
  fetchTournamentBySlug,
  fetchTournamentGroups,
} from '@/lib/data/tournaments/leaderboard'
import { fetchWithdrawnPlayers, pieDeTarjetas, separarTarjetasFueraDelRanking } from '@/lib/data/tournaments/fuera-del-ranking'
import {
  buildLeaderboardFromLegacy,
  computeStats,
  computeTournamentResults,
  computeTeamTournamentResults,
  buildTeamPodium,
  podioIndividual,
  type CourseHole,
  type TourneyStats,
  type TournamentLeaderboardContext,
  type TeamStandingForPodium,
} from '@/golf/leaderboard'
import { isMatchPlayFormat, resolveFormatoJuego, seJuegaComoCopa } from '@/golf/formats'
import { componenteDelLeaderboard } from '@/lib/torneo/componente-del-leaderboard'
import { leerCopaDelTorneo, type CopaEnVivo } from '@/lib/data/tournaments/copa'
import { copaDefinida, lineasDeLaCopaParaCompartir } from './en-vivo/formats/copa-texto'
import { CopaCerrada } from './components/CopaCerrada'
import { CopaEnJuego } from './components/CopaEnJuego'
import { eventoDeLaFicha } from '@/lib/data/torneos-dos-formatos'
import { AccesoALaPortadaDelEvento } from './components/AccesoALaPortadaDelEvento'
import { inscribeElComite, ofreceHojaSoyJugador, seUnePorSuCuenta, seVeComoEvento } from '@/golf/torneo/dos-formatos'
import { torneoEnVivoDeLaFicha } from '@/lib/data/tournaments/en-vivo-de-la-ficha'
import { hayScoresEn, muestraTarjetaDelEvento, piezasDelCierre } from './piezas-del-cierre'
import { captureError } from '@/lib/error-tracking'
import type { SupabaseClient } from '@supabase/supabase-js'

import { TournamentHeader } from './components/TournamentHeader'
import { TournamentCountdown } from './components/TournamentCountdown'
import { TournamentNavTabs } from './components/TournamentNavTabs'
import { TournamentEventCard } from './components/TournamentEventCard'
import { TournamentPodium } from './components/TournamentPodium'
import { TournamentResults } from './components/TournamentResults'
import { TournamentWithdrawnList } from './components/TournamentWithdrawnList'
import { TournamentEmptyState } from './components/TournamentEmptyState'
import { DuplicateTournamentButton } from './components/DuplicateTournamentButton'
import { ResultsShareCard } from './components/ResultsShareCard'
import type { PodiumEntry, TournamentResultados, WithdrawnEntry } from './types'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { Suspense } from 'react'
import { GuestClaim } from './components/GuestClaim'
import { TournamentVisorCtas } from './components/TournamentVisorCtas'
import { fetchInscripcionDelVisor, destinoDelScorer, fetchCodigoSiSeAnota, inscritoSinGrupo } from '@/lib/data/tournaments/players'
import { inscritoAprobado, visorPuedeAnotar, torneoInscribible } from '@/golf/tournament-status'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { canchaDeLaFila } from '@/golf/courses/club-oficial'

export default async function TorneoPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  // Ruta PUBLICA (no esta en protectedRoutes del middleware): aca getUser() es la
  // frontera de confianza, no se puede usar getPageUser() porque un token forjado
  // no dispararia redirect y getSession() devolveria un viewer falso.
  const {
    data: { user: viewer },
  } = await supabase.auth.getUser()
  const tournament = await fetchTournamentBySlug(supabase, params.slug)

  // Slug inexistente -> 404 honesto.
  if (!tournament) notFound()

  // ── Check si el viewer ya esta inscrito ─────────────────────────────
  // Una sola lectura de «el visor es el organizador» (dueño o admin) para toda la ficha (CTAs, copa, «Crear otro igual»).
  const [inscripcion, { enEvento, portada: portadaDelEvento }, esOrganizador] = await Promise.all([
    viewer ? fetchInscripcionDelVisor(supabase, tournament.id, viewer.id) : Promise.resolve(null),
    eventoDeLaFicha(supabase as unknown as SupabaseClient, tournament.id),
    viewerCanOrFalse(tournament, viewer?.id, 'tournament.view', 'torneo.ficha.acceso'),
  ])
  const viewerIsParticipant = !!inscripcion
  // Un solo `ahora` y un solo estado para toda la ficha (estadoDelTorneo: status + fechas).
  const ahora = new Date()
  const estado = estadoDelTorneo(tournament, ahora)
  // Inscribible (fuente única con /unirse y el servidor): un `open` vencido ("Sin iniciar") o un torneo
  // finalizado no muestran CTA, cuenta regresiva ni pestaña de unirse.
  const isOpen = torneoInscribible(tournament, ahora)
  // Antes de jugarse (por jugar o borrador) la ficha es la tarjeta del evento con los inscritos.
  const antesDeJugarse = estado === 'por_jugar' || estado === 'borrador'
  // Unirse por su cuenta (código, pestaña, botón y hoja «¿Estás jugando?»): un solo predicado. En un evento inscribe el comité.
  const admiteUnirse = seUnePorSuCuenta({ inscribible: isOpen, enEvento })
  // La vista del evento (neto verde / ámbar, sin la hoja) solo si se SABE que es de uno; con la lectura caída, la de siempre.
  const vistaDeEvento = seVeComoEvento(enEvento)
  const canJoin = admiteUnirse && !viewerIsParticipant
  // El jugador inscrito con el torneo en curso anota su tarjeta. Antes ninguna pantalla lo llevaba al scorer:
  // solo veía "Ver leaderboard" (hunter 16-oct-2026). Se resuelve con los grupos (más abajo).
  let scoreHref: string | null = null
  // Inscrito con el torneo en juego pero sin grupo: sin esto no veía "Anotar mi score" ni sabía por qué.
  let avisoSinGrupo = false

  // ── Defaults ────────────────────────────────────────────────────────
  let players: Player[]                       = []
  let playersByGross: Player[]                = []
  let playersByNeto: Player[]                 = []
  let gwiInputs: JugadorGWIInput[]            = []
  let withdrawnPlayers: WithdrawnEntry[]      = []
  let tournamentName                          = tournament.name
  let parTotal                                = 72
  let modoJuego: ModoJuego                    = 'gross'
  let formatoJuego: FormatoJuego              = 'stroke_play'
  let totalHoyos                              = 18
  let dateDisplay                             = ''
  let isLive                                  = false
  let isClosed                                = false
  let stats: TourneyStats | null              = null
  let resultados: TournamentResultados | null = null
  let groupsData: GroupData[]                 = []
  let playerIdToIndex: Record<string, number> = {}
  let courseHoles: CourseHole[]               = []
  /** Hoyos de las rondas en otra cancha que la 1 (tarjeta y stats por ronda). */
  let courseHolesByRound: Map<number, CourseHole[]> = new Map()
  let teamStandings: LiveTeam[]               = []
  let orderedTeams: TeamStandingForPodium[]   = []
  let teamMemberNames: Record<string, string[]> = {}
  /** Hay equipos armados (aunque todos hayan quedado al pie): la tabla es de equipos, no individual. */
  let hayEquipos = false
  /** Estado WD/DQ por tarjeta, leído UNA vez (camino de ronda libre) y reusado por los equipos. */
  let porTarjeta: EstadoPorTarjeta = new Map()
  /** Ids cuyo handicap no viaja a este visor (tabla y GWI). */
  let handicapOculto: ReadonlySet<string> = new Set()
  /** Lo que puede ver este visor; por defecto, todo (se recalcula abajo). */
  /** Match play por tarjetas de grupo con el neto a la vista (`seJuegaComoCopa`): el resultado es la copa. */
  let esCopa = false
  /** La copa cerrada; null si no aplica o no se pudo leer (ya reportado). */
  let copa: CopaEnVivo | null = null
  let vista: VistaPublica = vistaPublica({ visorConSesion: true, caminoRondaLibre: false, modoJuego, formatoJuego })

  // Datos para la tarjeta de evento (torneos abiertos)
  let enrolledCount = 0
  let enrolledNames: string[] = []

  {
    modoJuego      = tournament.modo_juego ?? 'gross'
    formatoJuego   = tournament.formato_juego ?? 'stroke_play'
    totalHoyos     = tournament.hole_count ?? 18
    isLive         = estado === 'en_curso'
    // Resultados oficiales (podio, compartir resultados, "crear otro igual"): solo con el torneo CERRADO por
    // el organizador. Un torneo pasado de fecha que nadie cerró se MUESTRA finalizado (cabecera, listas) por
    // `estadoDelTorneo`, pero su podio no se proclama: puede tener tarjetas a medio anotar.
    isClosed       = tournament.status === 'closed' || tournament.status === 'published'

    if (tournament.date_start) {
      // Agregar mediodía para evitar que el timezone local corra la fecha un día atrás
      dateDisplay = new Date(tournament.date_start + 'T12:00:00').toLocaleDateString('es-CL', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    }

    const catalogo = tournament.courses?.id
      ? await fetchCourseHoles(supabase, tournament.courses.id)
      : []
    courseHoles = hoyosDeLaVuelta(catalogo, totalHoyos)
    parTotal = parDeLaRondaDelTorneo(catalogo, totalHoyos, tournament.courses?.par_total, hoyoDeSalidaEfectivo(tournament.hoyo_inicio, totalHoyos, resolveFormatoJuego(tournament)))

    const groups = await fetchTournamentGroups(supabase, tournament.id)
    const hasRondaLibreGroups = juegaConTarjetasDeGrupo(groups)

    // El scorer al que va "Anotar mi score" es el que lee este leaderboard: la ronda de su grupo
    // si el torneo juega con rondas de grupo; el camino legacy si no.
    if (inscripcion && visorPuedeAnotar(inscripcion, tournament, ahora)) {
      const destino = destinoDelScorer(inscripcion.id, groups)
      // Pendiente o en lista de espera: no le falta grupo, le falta que lo aprueben.
      avisoSinGrupo = inscritoAprobado(inscripcion.status) && destino === null && inscritoSinGrupo(inscripcion.id, groups)
      if (destino?.tipo === 'torneo') scoreHref = `/torneo/${params.slug}/score`
      else if (destino?.tipo === 'ronda') {
        const codigo = await fetchCodigoSiSeAnota(supabase, destino.rondaId)
        if (codigo) scoreHref = `/ronda-libre/${codigo}/score`
      }
    }

    groupsData = groups.map((g) => ({
      id: g.id,
      name: g.name,
      teeTime: g.tee_time
        ? horaDeSalidaEnChile(g.tee_time)
        : null,
      sortOrder: g.sort_order ?? 0,
      playerIds: (g.tournament_group_players || []).map((gp) => gp.player_id),
    }))

    const ctx: TournamentLeaderboardContext = {
      parTotal, totalHoyos, modoJuego, formatoJuego, courseHoles,
      // La tabla del torneo: la misma en el camino legacy y en el de grupos (ronda libre).
      tablaStableford: tablaStablefordDelTorneo(tournament),
      desempate: desempateDelTorneo(tournament),
    }

    // Qué puede VER este visor (decisiones de producto 08-oct, `vista-publica.ts`):
    // sin sesión no viaja nada neto, y en un torneo neto la clasificación es la
    // bruta. Sólo el camino de ronda libre (ver la rama legacy, abajo).
    // LB-5 (D1): match play y bola compartida se publican completos. Mismo predicado que el en vivo.
    const publicaNetoCompleto = hasRondaLibreGroups && torneoPublicaNetoCompleto({ formatoJuego })
    vista = vistaPublica({ visorConSesion: !!viewer, caminoRondaLibre: hasRondaLibreGroups, modoJuego, formatoJuego, publicaNetoCompleto })
    // Copa cerrada (Ryder): el resultado es la copa, con el mismo cálculo que el en vivo. Si no se puede leer, se dice;
    // nunca se cae al podio individual (sería un ganador falso).
    esCopa = seJuegaComoCopa({ formato: formatoJuego, caminoRondaLibre: hasRondaLibreGroups, netoVisible: !vista.sinNeto })
    const copaCerrada = piezasDelCierre({ cerrado: isClosed, estado, esCopa }).copa
    if (copaCerrada) {
      try {
        copa = await leerCopaDelTorneo(supabase as unknown as SupabaseClient, tournament.id, groups, indicesDePerfil)
      } catch (err) {
        void captureError(err, { context: 'torneo.ficha.copa', meta: { torneo: params.slug } })
      }
    }

    if (hasRondaLibreGroups) {
      const rondaIds = groups.map((g) => g.ronda_libre_id).filter(Boolean) as string[]
      // En la copa las tarjetas solo arman el pie de WD/DQ: sin la escala del HCP visible, ese pie cae a 18 y se reporta;
      // la ficha no se cae a la pantalla de error por eso.
      const tarjetas = await fetchRondaLibreJugadoresConCourseHcp(supabase, rondaIds, parTotal, indicesDePerfil, { escalaObligatoria: !esCopa })
      // El WD/DQ sale del ranking (y del podio, los resultados y el GWI) y va al pie con su score (#813).
      const { enRanking, fuera, porTarjeta: estados } = await separarTarjetasFueraDelRanking(supabase, {
        tournamentId: tournament.id, grupos: groups, tarjetas,
      })
      withdrawnPlayers = pieDeTarjetas(fuera, ctx, vista)
      porTarjeta = estados
      // Copa (cerrada, en juego o por jugar): la ficha nunca muestra tabla individual (`piezasDelCierre`); solo el
      // pie de WD/DQ de arriba.
      if (!esCopa) {
        const out = boardPublicoRondaLibre(enRanking, ctx, vista)
        players = out.players
        playersByGross = out.playersByGross
        playersByNeto = out.playersByNeto
        gwiInputs = out.gwiInputs
        handicapOculto = out.handicapOculto
      }
    } else {
      // DECISIÓN DE PRODUCTO (Juanjo, 08-oct-2026): los torneos legacy (sin grupos
      // de ronda libre) quedan COMO ESTÁN — HCP de inscripción y neto visibles para
      // cualquier visor. Excluido a propósito de la vista pública "solo bruto"
      // (P1 de la 4ª revisión Fable del #509). No aplicar `vistaPublica` acá.
      const [withdrawn, dbPlayers, hcp, rounds] = await Promise.all([
        fetchWithdrawnPlayers(supabase, tournament.id, nombresDePerfil),
        fetchLegacyPlayers(supabase, tournament.id, nombresDePerfil),
        fetchLegacyHcpContext(supabase, tournament.id),
        // Contexto propio de las rondas que se juegan en otra cancha que la 1
        // (vacío en un torneo de una ronda). Misma fuente que /en-vivo y
        // el Resumen del organizador.
        fetchRoundContexts(supabase, tournament),
      ])
      withdrawnPlayers = withdrawn
      courseHolesByRound = new Map(Array.from(rounds, ([n, rc]) => [n, rc.courseHoles]))
      const out = buildLeaderboardFromLegacy(dbPlayers, { ...ctx, hcp, rounds }, tournament.total_rounds ?? 1)
      players = out.players
      playersByGross = out.playersByGross
      playersByNeto = out.playersByNeto
      gwiInputs = out.gwiInputs
      playerIdToIndex = out.playerIdToIndex
      // Birdies/eagles de cada ronda contra el par de SU cancha.
      stats = dbPlayers.length > 0 ? computeStats(dbPlayers, courseHoles, playersByNeto, rounds, tournament.course_id) : null
    }

    // Equipos (un solo armado con /en-vivo, `armarEquiposDelBoard`): en la vista
    // bruta, ranking y totales en gross (`vista.modo`). Con tabla de equipos, el pie es
    // de equipos (foursome, mejor bola DQ); el WD/DQ de un equipo que sigue va marcado.
    const equipos = await armarEquiposDelBoard(supabase, {
      tournamentId: tournament.id, formatoReal: formatoJuego, formato: formatoJuego, modo: vista.modo, desempate: ctx.desempate,
      courseHoles, parTotal, totalHoyos, hoyoInicio: tournament.hoyo_inicio, status: tournament.status, leerIndices: indicesDePerfil, porTarjeta,
    })
    if (equipos) {
      hayEquipos = true
      teamStandings = equipos.live
      orderedTeams = equipos.ordenados
      teamMemberNames = equipos.memberNames
      withdrawnPlayers = equipos.fuera
    }

    // Info de inscritos para la tarjeta de evento (la misma función que `showEventCard`, abajo)
    if (muestraTarjetaDelEvento(piezasDelCierre({ cerrado: isClosed, estado, esCopa }), isOpen, isClosed, estado, players, hayEquipos)) {
      const [count, names] = await Promise.all([
        fetchEnrolledPlayerCount(supabase, tournament.id),
        fetchEnrolledPlayerNames(supabase, tournament.id, nombresDePerfil),
      ])
      enrolledCount = count
      enrolledNames = names
    }
  }

  // Qué muestra la ficha: una copa cerrada se cuenta con la copa, no con un podio individual por gross.
  const piezas = piezasDelCierre({ cerrado: isClosed, estado, esCopa })
  // El leaderboard es de equipos (fuente única con el en vivo y la hoja «Ver ejemplo»: `componenteDelLeaderboard`).
  const leaderboardDeEquipos = componenteDelLeaderboard(formatoJuego, { copa: esCopa }) === 'equipos'
  // Copa en juego: el mismo armado que el en vivo (`armarTorneoEnVivo`), que después se actualiza por polling.
  const copaEnJuego = piezas.copaEnJuego ? await torneoEnVivoDeLaFicha(supabase, params.slug, !!viewer) : null

  if (piezas.podio) {
    if (leaderboardDeEquipos && hayEquipos) {
      // Aunque todos los equipos hayan quedado al pie: nunca cae al podio individual.
      resultados = orderedTeams.length > 0 ? computeTeamTournamentResults(orderedTeams, teamMemberNames, vista.modo, formatoJuego) : null
    } else if (players.length > 0) {
      // Stableford: las vistas vienen por puntos y el podio Gross/Neto vale puntos (mismo criterio que la tabla).
      resultados = computeTournamentResults(playersByGross, playersByNeto, parTotal, stats, { porPuntos: vista.formatoFilas === 'stableford' })
    }
  }

  // `players` es el ranking PRIMARIO: en Stableford ordena por puntos y `p.total`
  // son puntos (sin signo). Con las filas en bruto de un Stableford neto, `vista.formatoFilas`
  // es stroke play y `p.total` es vs par bruto.
  const rankingPorPuntos = vista.formatoFilas === 'stableford'

  // ── Podio y resultados para compartir (torneos cerrados) ─────────────
  // Fuente única para el podio (top 3), el texto de WhatsApp y la imagen (top 5).
  // El lugar sale de la misma clave de empate que la tabla: T1 y T1 si el countback
  // no los separó; la medalla va por el número del lugar.
  const podio = (limite: number): PodiumEntry[] => {
    if (leaderboardDeEquipos && hayEquipos) {
      // Formato de equipos: podio de equipos (vacío si todos quedaron al pie), nunca individual.
      return buildTeamPodium(orderedTeams, teamMemberNames, vista.modo, formatoJuego, limite)
        .map((t) => ({ pos: t.pos, etiqueta: t.etiqueta, name: t.name, score: t.score }))
    }
    return podioIndividual(players, limite, rankingPorPuntos)
  }
  const podiumEntries = piezas.podio ? podio(3) : []

  // Un inscrito con tarjeta vacía no es un resultado: un vencido ("Sin iniciar") o un finalizado sin un
  // solo hoyo muestran el estado vacío honesto, no una tabla de inscritos en cero. Por jugar o en curso
  // la tabla de inscritos sí sirve (quién juega, antes del primer hoyo). Un formato de equipos con
  // todos sus equipos al pie (#813) igual tiene tabla (vacía + pie): sus hoyos cuentan como jugados.
  const hayScores = hayScoresEn(players, teamStandings)
    || (hayEquipos && withdrawnPlayers.some((w) => (w.score?.hoyos ?? 0) > 0))
  const hasData = (players.length > 0 || hayEquipos) && (hayScores || antesDeJugarse || estado === 'en_curso')
  // Por equipos y sin iniciar: los equipos con score se crean al iniciar; hasta entonces la ficha muestra los equipos
  // armados (grupos), nunca la tabla individual con el HCP de cada jugador.
  const equiposSinIniciar = muestraEquiposSinIniciar({
    formato: formatoJuego, status: tournament.status, antesDeJugarse, hayEquipos, groups: groupsData,
  })
  const codigoParaUnirse = admiteUnirse ? tournament.codigo ?? null : null
  // La cancha con el nombre oficial FedeGolf («C.G. Los Leones», no «Club de Golf Los Leones - Los Leones (VARONES)»).
  const cancha = canchaDeLaFila(tournament.courses)
  const showEventCard = muestraTarjetaDelEvento(piezas, isOpen, isClosed, estado, players, hayEquipos)
  const quedanEnCancha = quedaAlguienEnCancha(progresoDelEnVivo(hayEquipos ? formatoJuego : 'stroke_play', totalHoyos, players.map((p) => ({ thru: p.holes })), teamStandings))

  return (
    <div style={{ flex: '1 0 auto', background: 'var(--bg)' }}>
      <TournamentHeader
        tournamentName={tournamentName}
        courseName={cancha}
        totalHoyos={totalHoyos}
        // El formato REAL del torneo; en la vista bruta, "<Formato> · Clasificación
        // bruta" en vez de "Neto" (decisión de Juanjo, 09-oct).
        format={formatoJuego}
        modo={modoJuego}
        clasificacionBruta={vista.soloBruto}
        puntosPropios={juegaConPuntosPropios(tournament)}
        torneo={{ status: tournament.status, date_start: tournament.date_start, date_end: tournament.date_end }}
        dateDisplay={dateDisplay}
        coverImageUrl={tournament?.cover_image_url ?? null}
        codigo={codigoParaUnirse}
        slug={params.slug}
        // En un evento inscribe el comité: el estado que se comparte dice «Por jugar», no «Inscripciones abiertas».
        inscribeElComite={inscribeElComite(enEvento)}
      />

      {/* El link suelto de un torneo del evento lleva a la portada (sin redirigir: el comité usa esta ficha). */}
      {portadaDelEvento && <AccesoALaPortadaDelEvento href={portadaDelEvento.href} nombre={portadaDelEvento.nombre} />}

      {/* ── Descripción del torneo ── */}
      {tournament.description && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3">
          <p
            style={{
              fontSize: '14px',
              lineHeight: '1.5',
              color: 'var(--text-3)',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              margin: 0,
              whiteSpace: 'pre-line',
            }}
          >
            {tournament.description}
          </p>
        </div>
      )}

      {/* ── Countdown (torneos abiertos con fecha futura) ── */}
      {isOpen && (
        <TournamentCountdown
          dateStart={tournament.date_start}
          dateEnd={tournament.date_end}
          status={tournament.status}
        />
      )}

      {/* ── Nav tabs ── */}
      <div style={{ marginTop: '12px' }}>
        <TournamentNavTabs
          slug={params.slug}
          activeTab="info"
          showJoinTab={canJoin}
          showLiveTab={isLive}
        />
      </div>

      {/* ── Tarjeta de evento (torneos abiertos / sin scores) ── */}
      {showEventCard && (
        <div style={{ marginTop: '16px' }}>
          <TournamentEventCard
            dateStart={tournament.date_start}
            courseName={cancha}
            courseCity={tournament?.courses?.ciudad ?? null}
            formatoJuego={formatoJuego}
            modoJuego={modoJuego}
            totalHoyos={totalHoyos}
            maxPlayers={tournament.max_players ?? null}
            enrolledCount={enrolledCount}
            enrolledNames={enrolledNames}
          />
        </div>
      )}

      <TournamentVisorCtas
        scoreHref={scoreHref}
        avisoSinGrupo={avisoSinGrupo}
        esOrganizador={esOrganizador}
        canJoin={canJoin}
        slug={params.slug}
        tournamentName={tournamentName}
        status={tournament.status}
      />

      {/* ── Podio top 3 (torneo cerrado) ── */}
      {/* ── Copa match play cerrada: el resultado de la copa en vez del podio ── */}
      {piezas.copa && (
        <CopaCerrada copa={copa} audiencia={esOrganizador ? 'organizer' : 'player'} slug={params.slug} />
      )}

      {piezas.copaEnJuego && (
        <CopaEnJuego inicial={copaEnJuego} audiencia={esOrganizador ? 'organizer' : 'player'} conSesion={!!viewer} slug={params.slug} />
      )}

      {piezas.podio && podiumEntries.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <TournamentPodium entries={podiumEntries} />
        </div>
      )}

      {/* ── Leaderboard / Empty state ── */}
      {/* Copa cerrada: sin tabla, el contenedor no deja un hueco vacío entre la copa y «Compartir». */}
      <div className={`max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 ${piezas.tabla ? 'py-7' : ''}`}>
        {/* Filas individuales en bruto: el aviso va con la tabla individual. En match play van así para todos: sin CTA de login. */}
        {piezas.tabla && hasData && !equiposSinIniciar && (vista.soloBruto || (vista.filasSoloBruto && !hayEquipos)) && <AvisoSoloBruto slug={params.slug} sinCta={isMatchPlayFormat(formatoJuego)} />}
        {!piezas.tabla ? null : hasData && equiposSinIniciar ? (
          <EquiposPorJugar groups={groupsData} players={players} playerIdToIndex={playerIdToIndex} />
        ) : hasData && hayEquipos ? (
          <TeamLeaderboard teams={teamStandings} holeCount={totalHoyos} formato={formatoJuego} delEvento={vistaDeEvento} />
        ) : hasData && players.length > 0 ? (
          <TournamentTabs
            players={players}
            playersByGross={playersByGross}
            playersByNeto={playersByNeto}
            groups={groupsData}
            modoJuego={vista.modoFilas}
            totalHoyos={totalHoyos}
            isLive={isLive}
            gwi={gwiDelBoardPublico(
              { gwiInputs: isLive ? gwiInputs : [], handicapOculto },
              { totalHoyos, modoJuego: vista.modoFilas, formatoJuego: vista.formatoFilas },
            )}
            playerIdToIndex={playerIdToIndex}
            formato={vista.formatoFilas}
            courseHoles={courseHoles}
            courseHolesByRound={courseHolesByRound}
            courseName={cancha ?? undefined}
            formatLabel={conPuntosPropios(etiquetaDelFormato(vista, formatoJuego, modoJuego), tournament)}
            etiquetaHcpPct={tournament ? etiquetaHcpPct(hcpPctDelTorneo(tournament)) : null}
            tablaStableford={tablaStablefordDelTorneo(tournament)}
          />
        ) : (
          !showEventCard && <TournamentEmptyState tournamentFound={tournament !== null} estado={estado} />
        )}

        {/* Hint sutil: pocos jugadores, en curso y de verdad queda alguien jugando (LB-33; la copa no: 4&3 no llega al 9). */}
        {hasData && (players.length + teamStandings.length) < 10 && isLive && !esCopa && quedanEnCancha && (
          <p style={{
            color: 'var(--text-3)',
            textAlign: 'center',
            padding: '3rem 0 0',
            fontStyle: 'italic',
            fontSize: '14px',
            margin: 0,
          }}>
            Los demás jugadores están en cancha…
          </p>
        )}
      </div>

      {/* Retirados y descalificados: al pie de la tabla, fuera del ranking (#813). */}
      {withdrawnPlayers.length > 0 && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
          <TournamentWithdrawnList withdrawnPlayers={withdrawnPlayers} />
        </div>
      )}

      {resultados && <TournamentResults resultados={resultados} />}

      {/* Se comparte como resultado solo una copa definida (con matches sin terminar no es final).
          El aire sobre «Compartir» lo pone la copa (paddingBottom): la copa sin definir no queda pegada (Fable B2 v2). */}
      {piezas.copa && copa && copa.matches.length > 0 && copaDefinida(copa) && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 text-center">
          <ShareResultsButton
            tournamentName={tournamentName}
            courseName={cancha ?? 'Cancha'}
            dateDisplay={dateDisplay}
            parTotal={parTotal}
            topPlayers={[]}
            lineas={lineasDeLaCopaParaCompartir(copa)}
          />
        </div>
      )}

      {piezas.podio && (players.length > 0 || orderedTeams.length > 0) && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-8 text-center">
          <ShareResultsButton
            tournamentName={tournamentName}
            courseName={cancha ?? 'Cancha'}
            dateDisplay={dateDisplay}
            parTotal={parTotal}
            topPlayers={podio(5)}
          />
          <ResultsShareCard
            tournamentName={tournamentName}
            courseName={cancha ?? 'Cancha'}
            dateDisplay={dateDisplay}
            topPlayers={podio(5)}
            totalPlayers={
              leaderboardDeEquipos ? orderedTeams.length : players.length
            }
          />
        </div>
      )}

      {/* ── "Crear otro igual" — solo organizador en torneo cerrado ── */}
      {isClosed && esOrganizador && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 text-center">
          <DuplicateTournamentButton tournamentId={tournament.id} />
        </div>
      )}

      {/* En un torneo de evento no: «Soy jugador» llevaba a unirse (inscribe el comité) y la hoja tapaba la copa. Quien
          anota llega por «Anotar mi score» (arriba) o por la portada del evento. Sin saber si es de un evento, solo si
          «Soy jugador» lleva a anotar (`ofreceHojaSoyJugador`). */}
      {tournament && ofreceHojaSoyJugador({ enEvento, puedeAnotar: !!scoreHref }) && (
        <TournamentBottomSheet slug={tournament.slug} isLive={isLive} isDemo={!!tournament.es_demo} scoreHref={scoreHref} />
      )}

      {/* Migrar datos de invitado a cuenta recien creada (invisible) */}
      <Suspense fallback={null}>
        <GuestClaim slug={params.slug} isAuthenticated={!!viewer} />
      </Suspense>
    </div>
  )
}
