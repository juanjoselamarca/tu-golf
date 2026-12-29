'use client'

import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { quitarUnionPendienteDeLaUrl, unionPendienteDeLaUrl } from '@/lib/dos-formatos-cliente'
import { inscribeElComite } from '@/golf/torneo/dos-formatos'
import { rutaEditarTorneo, volverDelPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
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
import { capacidadDeLosGrupos, motivoGrupoNoDisponible, trioDeLosGrupos } from './hooks/candidatosPorEquipo'
import { useRefrescoDelCierre } from './hooks/useRefrescoDelCierre'
import { useTournamentLifecycle } from './hooks/useTournamentLifecycle'
import { useTorneoDosFormatos } from './hooks/useTorneoDosFormatos'
import { useTournamentMembers } from './hooks/useTournamentMembers'
import type { InscribirMode } from './components/InscribirPlayerForm'
import { AgregarJugadorSheet } from './components/AgregarJugadorSheet'
import { useLoteDelAlta } from './hooks/useLoteDelAlta'
import type { LineaDeLaLista, ResultadoDeInscribir } from './hooks/listaPegada'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { useIndiceOHcpDelAlta } from './hooks/useIndiceOHcpDelAlta'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { isMatchPlayFormat, isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { torneoConLlave } from '@/lib/torneo/componente-del-leaderboard'
import { useCrucesDeLaLlave } from './hooks/useCrucesDeLaLlave'
import { useCategoriaDeInscrito } from './hooks/useCategoriaDeInscrito'
import { useHcpEditor } from '../scoring/hooks/useHcpEditor'
import { firmaDeParejas, useHandicapDeParejas } from './hooks/useHandicapDeParejas'
import { TournamentActionsBar } from './components/TournamentActionsBar'
import { ID_DE_LA_TABLA_DE_INSCRITOS } from './components/TablaDeInscritos'
import { useConfirmarTeesSugeridos } from './hooks/useConfirmarTeesSugeridos'
import { useEntrarALaTabla } from './hooks/useEntrarALaTabla'
import { playerGenderOf, resolvePlayerTee } from '@/golf/courses/resolve-player-tee'
import { inscritoAprobado, torneoAdmiteCambiosDeInscritos, torneoSinEmpezar } from '@/golf/tournament-status'
import { modoDeJuego } from '@/golf/core/rules'
import { usePestanaDelPanel } from './hooks/usePestanaDelPanel'
import { PestanasDelPanel, idDelPanelDePestana, idDeLaPestana } from './components/PestanasDelPanel'
import { EncabezadoDelPanel } from './components/EncabezadoDelPanel'
import { stripGenderMarker } from '@/golf/courses/course-name'
import { PasoSinContenido } from './components/PiezasDelPaso'
import { RevisarEIniciarSheet } from './components/RevisarEIniciarSheet'
import { errorDeLecturaDeInicio, useHojaDeInicio } from './hooks/useHojaDeInicio'
import { useAnotadorDeGrupos } from './hooks/useAnotadorDeGrupos'
import { useArmadoRapido } from './hooks/useArmadoRapido'
import { usePropuestaDeMatches } from './hooks/usePropuestaDeMatches'
import { usePropuestaDeEquipos } from './hooks/usePropuestaDeEquipos'
import { useVerLaPropuesta } from './hooks/useVerLaPropuesta'
import { elegirDesdeRevisar } from './hooks/irALaFila'
import { useHcpDeJuegoDelMatch } from './hooks/useHcpDeJuegoDelMatch'
import { useHoyosDelTorneo } from './hooks/useHoyosDelTorneo'
import { TarjetaDelOtroFormato } from './components/TarjetaDelOtroFormato'
import { PestanaPreparar } from './components/PestanaPreparar'
import { PanelAntesDeIniciar } from './components/panel-v4/PanelAntesDeIniciar'
import { PieDeInicio } from './components/panel-v4/PieDeInicio'
import { cupoDelTorneo, useParaJugar } from './hooks/useParaJugar'
import { PestanaInscritos } from './components/PestanaInscritos'
import { PestanaGrupos } from './components/PestanaGrupos'
import { PestanaCierre } from './components/PestanaCierre'
import { TorreDeControl } from './components/TorreDeControl'
import { buildTorneoDelOrganizadorShare } from '@/golf/share/payload'
import { ID_SELECTOR_DE_EQUIPO_DEL_ALTA, SelectorDeEquipoDelAlta } from './components/SelectorDeEquipoDelAlta'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import { sinIndiceVistosEnRevisar } from '@/lib/data/tournaments/para-jugar'

import type { Tournament, Category, Player } from './types'
import { isTeamFormat } from './types'
import { sinTeeSoloInforma } from '@/golf/courses/jugadores-sin-tee'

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

  const grupos = useGroups({ tournament, players, tournamentStatus })
  const {
    groups, gruposCargados, errorAlCargarGrupos, gruposFijos, notaGruposFijos, teeStartTime, teeInterval, gruposPorSalida,
    fetchGroups, handleAssignPlayer, getPlayerGroupId, removePlayerAndRebalance, ubicarJugador,
  } = grupos
  // Los hoyos también quedan fijos si un inicio que falló a medias dejó tarjetas armadas (se ven en los grupos).
  const hoyos = useHoyosDelTorneo(tournament, tournamentStatus, errorAlCargarGrupos ? null : gruposCargados ? groups : 'cargando')

  // Antes del inicio: eliminar y rebalancear. En juego: WD, sin tocar los grupos (#810).
  const handleDesinscribir = (playerId: string) =>
    desinscribir({
      playerId,
      status: tournamentStatus,
      grupos: groups,
      retirar: (id) => withdrawPlayer(id, gruposFijos),
      // Si sale de un equipo con HCP del comité, ese HCP se borra: la caja «HCP» relee lo que quedó.
      rebalancear: (id, grupoId) => removePlayerAndRebalance(id, { grupoId, onHandicapBorrado: handicapDeParejas.releer }),
      ubicar: ubicarJugador,
    }).catch((err) => {
      void captureError(err, { context: 'organizador-jugadores.desinscribir', level: 'error', meta: { playerId } })
      showError('No se pudieron ordenar los grupos', 'Recarga la página y revisa los grupos.')
    })

  // Antes del ciclo de vida: su motivo pre-clic también frena al que no tiene tee (`motivoSinTee`).
  const tees = useTees({ slug: tournament.slug, courseId: canchaDeLosTeesDelTorneo(tournament) })
  const {
    starting, preparandoInicio, closing, deleting, opening, allRoundsClosed,
    checkAllRoundsClosed, handleStartTournament,
    aprobadosCount,
    handleOpenInscriptions, handleRevertToDraft,
    handleCancelTournament, handleCloseTournament,
    handleReopenTournament,
    confirmModalProps: lifecycleModalProps,
  } = useTournamentLifecycle({ tournament, tournamentStatus, players, groups, gruposCargados, courseTees: tees.courseTees, teesCargados: tees.cargados, categorias: categories, setTournamentStatus, inscribeElComite: avisaInscribeElComite })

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
  // Copa por equipos: lo que se valida por equipo (el match es uno de cada lado) usa estos lados; fuera de ella, null.
  const lados = ladosDeLaCopa(categories)
  const ladosDeCopa = isMatchPlayFormat(resolveFormatoJuego(tournament)) && lados != null ? lados : null
  const esCopa = ladosDeCopa != null
  // El tope de cada grupo: en equipos, el tamaño del torneo (`team_config.size`), salvo el trío de un scramble de parejas.
  const capacidadDelGrupo = capacidadDeLosGrupos(resolveFormatoJuego(tournament), tournament.team_config, groups, (id) => idsAprobados.has(id), idsAprobados.size)
  const trioDelGrupo = trioDeLosGrupos(resolveFormatoJuego(tournament), tournament.team_config, groups, (id) => idsAprobados.has(id), idsAprobados.size)
  const inscritoPorId = new Map(players.map((p) => [p.id, p]))
  const hcpDeJuego = useHcpDeJuegoDelMatch(tournament, players.filter((p) => idsAprobados.has(p.id)))
  // Un tee elegido: el PATCH del inscrito y, si se guardó, la fila (si no, useTees deja el error en su fila).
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

  // Los atajos del armado (`PestanaGrupos`) solo mientras los grupos se rearman.
  const rearmable = tournamentStatus !== 'closed' && !notaGruposFijos
  const armado = useArmadoRapido({
    tournament, players, lados: ladosDeCopa, gruposFijos: !rearmable, fetchGroups, fetchPlayers, onHandicapBorrado: handicapDeParejas.releer,
    horario: { inicio: teeStartTime, intervalo: teeInterval, porSalida: gruposPorSalida },
  })
  // Pantalla 7: los matches que la app propone con los inscritos sin match (copa); la fila de matches la abre.
  const propuesta = usePropuestaDeMatches({
    tournament, players, groups, lados: ladosDeCopa, activo: rearmable && torneoSinEmpezar(tournamentStatus) && gruposCargados,
    horario: { inicio: teeStartTime, intervalo: teeInterval, porSalida: gruposPorSalida },
    hcpDeJuego, courseTees: tees.courseTees, nombresDeAnotadores: anotadorDeGrupos?.nombres ?? null,
  })
  // Pantalla 12: los equipos que la app propone (scramble, foursome, mejor bola), con su HCP del motor.
  const equiposPropuestos = usePropuestaDeEquipos({
    tournament, players, groups, activo: rearmable && torneoSinEmpezar(tournamentStatus) && gruposCargados,
    horario: { inicio: teeStartTime, intervalo: teeInterval, porSalida: gruposPorSalida },
    nombresDeAnotadores: anotadorDeGrupos?.nombres ?? null, firma: firmaParejas,
  })
  // Las pantallas «Matches» y «Equipos» viven en el panel v4 (pestaña Preparar); las abren su fila y «Elegir» en
  // Revisar e iniciar. Un torneo tiene una u otra (copa o equipos), nunca las dos.
  const hayPropuesta = (propuesta != null && ladosDeCopa != null) || equiposPropuestos != null
  const verPropuesta = useVerLaPropuesta(hayPropuesta)
  const abrirPropuesta = hayPropuesta ? () => { if (pestana !== 'preparar') irA('preparar'); verPropuesta.abrir() } : null
  // La lista de la hoja dice si falta armar la llave: relee los cruces cuando cambian los grupos o los aprobados.
  const crucesDeLaLlave = useCrucesDeLaLlave({
    slug: tournament.slug,
    activo: torneoConLlave(resolveFormatoJuego(tournament), tournament.bracket_mode) && torneoSinEmpezar(tournamentStatus),
    firma: `${groups.map((g) => g.id).join(',')}|${[...idsAprobados].join(',')}`,
  })
  const hojaDeInicio = useHojaDeInicio({
    tournament, players, groups, gruposCargados, courseTees: tees.courseTees, teesCargados: tees.cargados, categorias: categories,
    llave: crucesDeLaLlave.llave, llaveCargada: crucesDeLaLlave.cargada, alAbrir: crucesDeLaLlave.releer,
  })
  // «Iniciar» desde el panel del evento: abre esta misma hoja.
  useInicioPedidoEnLaUrl(hojaDeInicio.abrir, tournamentStatus)
  const errorDeLectura = errorDeLecturaDeInicio({ tees: tees.errorAlCargar, grupos: errorAlCargarGrupos, reintentarTees: tees.reintentar, reintentarGrupos: () => { void fetchGroups() } })
  const paraJugar = useParaJugar({
    tournament, status: tournamentStatus, lista: hojaDeInicio.lista, players, groups, categorias: categories, courseTees: tees.courseTees, inscribeElComite: avisaInscribeElComite,
    propuestos: propuesta?.filas.length ?? equiposPropuestos?.filas.length ?? 0,
  })
  // «Confirmar los N sugeridos» (pantalla 6): solo cuando el panel no dice «se confirman al cerrar la inscripción».
  const aplicarTeesConfirmados = useCallback((guardados: Array<{ playerId: string; teeId: string }>) => {
    const tee = new Map(guardados.map((g) => [g.playerId, g.teeId]))
    setPlayers((prev) => prev.map((p) => (tee.has(p.id) ? { ...p, tee_id: tee.get(p.id)! } : p)))
  }, [setPlayers])
  const sugeridos = useConfirmarTeesSugeridos({
    slug: tournament.slug, players, tournamentTeesGlobal: torneoHcp.tees, courseTees: tees.courseTees,
    activo: mostrarTees && tees.cargados && torneoSinEmpezar(tournamentStatus) && paraJugar != null && !paraJugar.teesEsperanElCierre,
    onConfirmados: aplicarTeesConfirmados,
  })
  const hayQueConfirmarTees = sugeridos.pendientes.length > 0
  const irADesdeElPanel = useEntrarALaTabla(pestana, irA, ID_DE_LA_TABLA_DE_INSCRITOS)
  // Antes de iniciar, «Preparar» es el panel v4 (pantallas 4, 8 y 10): su cabeza y su pie reemplazan el encabezado con
  // pestañas y la barra de acciones; el resto de las pestañas sigue igual (a ellas llevan sus filas).
  const panelV4 = pestana === 'preparar' && torneoSinEmpezar(tournamentStatus)
  const cupo = cupoDelTorneo(tournament.max_players, players)
  const nombreDeCancha = tournament.courses ? stripGenderMarker((tournament.courses as unknown as { nombre?: string }).nombre ?? '') || 'Cancha' : null

  return (
    // Holgura inferior = altura medida de la barra fija de acciones: el aire hasta ella lo pone la pestaña.
    <div style={{ background: 'var(--bg)', flex: '1 0 auto', paddingBottom: altoBarra }}>
      {!panelV4 && <EncabezadoDelPanel
        nombre={tournament.name}
        // Sin «(VARONES)»: es la carta que apunta el torneo, no un torneo solo de varones (C9, 07-dic).
        cancha={nombreDeCancha}
        status={tournamentStatus}
        compartir={compartir}
        inscribeElComite={avisaInscribeElComite}
        volver={volverDelPanelDelTorneo(slugDelEventoDelVolver)}
        portada={tournament.cover_image_url ?? null}
      >
        <PestanasDelPanel vigente={pestana} onCambiar={irA} etiquetas={torneoConLlave(resolveFormatoJuego(tournament), tournament.bracket_mode) ? { grupos: 'Llave' } : undefined} />
      </EncabezadoDelPanel>}

      {/* El panel v4 no tiene pestañas a la vista: no es un tabpanel. */}
      <div {...(panelV4 ? { 'data-testid': 'panel-v4' } : { role: 'tabpanel', id: idDelPanelDePestana(pestana), 'aria-labelledby': idDeLaPestana(pestana) })} style={{ maxWidth: '900px', margin: '0 auto', padding: panelV4 ? '0 16px 24px' : '20px 16px' }}>
        {panelV4 && (
          <PanelAntesDeIniciar
            tournament={tournament} status={tournamentStatus} cancha={nombreDeCancha} paraJugar={paraJugar} errorDeLectura={errorDeLectura}
            inscripcion={{
              variante: tournamentStatus === 'draft' ? 'borrador' : avisaInscribeElComite ? 'comite' : cupo.lleno ? 'cerrada' : 'abierta',
              aprobados: aprobadosCount, cupo: yaVinculado ? null : cupo.cupo, portada,
              onAgregar: abrirAlta, onPegarLista: () => { abrirAlta(); setMode('batch') }, onAbrir: handleOpenInscriptions, abriendo: opening,
            }}
            irA={irADesdeElPanel} esCopa={esCopa} claveDeCapitanes={players.map((p) => `${p.id}:${p.category_id}:${p.status}`).join(',')}
            dosFormatos={dosFormatos} unionPendiente={unionPendiente} members={members}
            propuesta={propuesta && ladosDeCopa ? {
              datos: propuesta, equipos: { A: ladosDeCopa.A.nombre, B: ladosDeCopa.B.nombre },
              onUsar: () => armado.armarMatches(propuesta.huella), ocupado: armado.ocupado != null,
              abierta: verPropuesta.ver, onAbrir: verPropuesta.abrir, onCerrar: verPropuesta.cerrar,
            } : null}
            equipos={equiposPropuestos ? {
              datos: equiposPropuestos, ocupado: armado.ocupado != null,
              onUsar: async () => (await armado.armarGrupos({
                tamano: equiposPropuestos.tamano, orden: 'lista', unidad: equiposPropuestos.unidad, equipos: true,
                propuesta: { huella: equiposPropuestos.huella, eleccion: equiposPropuestos.eleccion },
              })) != null,
              abierta: verPropuesta.ver, onAbrir: verPropuesta.abrir, onCerrar: verPropuesta.cerrar,
            } : null}
          />
        )}
        {pestana === 'preparar' && !panelV4 && (
          <PestanaPreparar
            tournament={tournament} categories={categories} tournamentStatus={tournamentStatus} hoyos={hoyos}
            dosFormatos={dosFormatos} unionPendiente={unionPendiente} members={members} aprobadosCount={aprobadosCount}
          />
        )}

        {pestana === 'inscritos' && (
          <PestanaInscritos
            tournament={tournament}
            tournamentStatus={tournamentStatus}
            players={players}
            portada={portada}
            yaVinculado={yaVinculado}
            teesConError={tees.errorAlCargar}
            onReintentarTees={tees.reintentar}
            onAgregar={agregaDesdeLaBarra ? null : abrirAlta}
            contexto={{
              tournamentStatus, hcpCalcMode: tournament.hcp_calc_mode, sinTeeSoloInforma: sinTeeSoloInforma(tournament.modo_juego),
              esNeto: modoDeJuego(tournament.modo_juego) === 'neto',
              editor: hcpEditor, torneoHcp,
              courseTees: tees.courseTees, catalogo: tees.catalogo, teesCargados: tees.cargados, teeEditable: mostrarTees,
              teesGuardando: tees.loading, teesErrores: tees.errors, onTee: (id, tee) => void onTee(id, tee),
              sugeridos, altoBarra,
              lados, categories, rotuloCategoria: esCopa ? 'Equipo' : 'Categoría',
              onCategoria: categoria.cambiarCategoria, guardandoCategoriaIds: categoria.guardandoIds,
              groups, notaGruposFijos, grupoDe: getPlayerGroupId, onGrupo: (jugador: string, grupo: string) => handleAssignPlayer(jugador, grupo, handicapDeParejas.releer),
              grupoNoDisponible: (id, g) => {
                const p = inscritoPorId.get(id)
                return p ? motivoGrupoNoDisponible(p, g, players, capacidadDelGrupo(g), ladosDeCopa) : null
              },
              onWithdraw: handleDesinscribir, onDisqualify: handleDescalificar,
            }}
          />
        )}

        {pestana === 'grupos' && (
          <PestanaGrupos
            tournament={tournament} tournamentStatus={tournamentStatus} players={players} grupos={grupos} aprobados={idsAprobados}
            anotador={anotadorDeGrupos} armado={armado} handicapDeParejas={handicapDeParejas} parejasActivas={parejasActivas}
            hcpDeJuego={hcpDeJuego} ladosDeCopa={ladosDeCopa} teamFormat={teamFormat} teamSize={teamSize}
            capacidadDelGrupo={capacidadDelGrupo} trioDelGrupo={trioDelGrupo} rearmable={rearmable}
            onInscritosCambiaron={fetchPlayers}
            // El índice se escribe en un solo lugar, la lista de inscritos: el toque lleva ahí con la casilla abierta.
            onFaltaIndice={torneoAdmiteCambiosDeInscritos(tournamentStatus) ? (id) => { irA('inscritos'); hcpEditor.startEdit(id, inscritoPorId.get(id)?.handicap_at_registration ?? null) } : null}
          />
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
          <PestanaCierre
            slug={tournament.slug} tournamentId={tournament.id} tournamentStatus={tournamentStatus} allRoundsClosed={allRoundsClosed}
            compartir={compartir}
            otroFormato={dosFormatos.vinculo ? <TarjetaDelOtroFormato vinculo={dosFormatos.vinculo} torneoId={tournament.id} cerrado /> : null}
            onIrAEnJuego={() => irA('en_juego')}
            opening={opening} deleting={deleting} onCancel={handleCancelTournament} onRevertToDraft={handleRevertToDraft}
          />
        )}
      </div>

      {panelV4 ? (
        <PieDeInicio
          fecha={tournament.date_start ?? null} listo={paraJugar?.sePuedeIniciar ?? false} ocupado={starting || preparandoInicio}
          starting={starting} preparando={preparandoInicio} onRevisar={hojaDeInicio.abrir} onAltura={setAltoBarra}
        />
      ) : <TournamentActionsBar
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
        iniciarSecundario={pestana === 'inscritos' && hayQueConfirmarTees}
      />}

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
        filas={paraJugar?.filas ?? null}
        fecha={tournament.date_start ?? null}
        ocupado={starting || preparandoInicio}
        onElegir={(donde) => elegirDesdeRevisar(donde, hojaDeInicio.cerrar, { irA, editar: () => router.push(rutaEditarTorneo(tournament.slug)), abrirPropuesta })}
        errorDeLectura={errorDeLectura}
        onIniciar={() => { void handleStartTournament(sinIndiceVistosEnRevisar(paraJugar?.filas ?? []), hojaDeInicio.cerrar) }}
      />

      {/* Modales de confirmación (reemplazan window.confirm nativo) */}
      <ConfirmModal {...lifecycleModalProps} />
      <ConfirmModal {...playersModalProps} />
      <ConfirmModal {...categoria.confirmModalProps} />
    </div>
  )
}
