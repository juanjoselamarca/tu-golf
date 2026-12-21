import { useRef, useState } from 'react'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { idsSinTee } from '@/golf/courses/jugadores-sin-tee'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { useConfirmModal, type ConfirmOptions } from '@/hooks/useConfirmModal'
import type { Player, Tournament, TournamentGroup } from '../types'
import { resolveFormatoJuego } from '@/golf/formats'
import { ultimaRondaCerrada } from '@/lib/data/tournaments/ultima-ronda-cerrada'
import {
  avisoSinIndice,
  CODIGO_CONFIRMAR_SIN_INDICE,
  motivoParaNoIniciarDesdeInscritos,
  sinIndiceNoVistos,
  type JugadorSinIndice,
} from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { inscritoAprobado } from '@/golf/tournament-status'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { abrirInscripcionesDelTorneo } from '@/lib/data/tournaments/abrir-inscripciones'
import type { PestanaDelPanel } from './usePestanaDelPanel'

/** Donde aterriza el organizador tras iniciar el torneo. */
export const PESTANA_AL_INICIAR: PestanaDelPanel = 'en_juego'

/** Tope de vueltas confirmar → 409: la lista de sin índice no puede cambiar sin fin. */
const MAX_CONFIRMACIONES_DE_INICIO = 3

/** La lista `sinIndice` de la ruta, tolerante a una respuesta sin ella. */
/** Respuesta de POST /api/torneos/[slug]/start (éxito o error). */
interface RespuestaInicio {
  error?: string
  codigo?: string
  sinIndice?: unknown
  /** Fecha (YYYY-MM-DD) a la que se corrió el torneo, o null si no se movió. */
  fechaMovidaA?: string | null
}

function listaSinIndice(v: unknown): JugadorSinIndice[] {
  if (!Array.isArray(v)) return []
  return v.filter(
    (j): j is JugadorSinIndice => typeof j?.id === 'string' && typeof j?.nombre === 'string',
  )
}

/** El texto del modal de inicio: el aviso de sin índice (si hay) va primero; la pregunta, al final. */
export function descripcionDeInicio(
  aprobados: number,
  sinIndice: JugadorSinIndice[],
  hcpCalcMode: string | null | undefined,
): string {
  const pregunta = `¿Iniciar con ${aprobados} jugador${aprobados !== 1 ? 'es' : ''}? Se crearán las rondas para todos.`
  const aviso = avisoSinIndice(sinIndice, hcpCalcMode)
  return aviso ? `${aviso} ${pregunta}` : pregunta
}

/** Deleting a started tournament: what is lost, and the name has to be typed to confirm. */
export function startedTournamentDeleteConfirm(name: string, registered: number): ConfirmOptions {
  const inscritos = `${registered} inscrito${registered !== 1 ? 's' : ''}`
  return {
    title: 'Eliminar torneo en curso',
    description: `Se borran ${inscritos}, todos los golpes anotados y las tarjetas que ya pasaron al historial de cada jugador. El Índice Golfers+ de cada uno se recalcula. Esto no se puede deshacer.`,
    confirmText: 'Eliminar',
    variant: 'danger',
    confirmPhrase: name.trim() ? name : 'eliminar',
  }
}

interface UseTournamentLifecycleArgs {
  tournament: Tournament & { codigo?: string | null }
  /** Live status (the panel's, not `tournament.status`): it changes when starting or closing without reloading. */
  tournamentStatus: string
  players: Player[]
  groups: TournamentGroup[]
  /** false hasta la primera lectura buena de grupos (ver `useGroups`). */
  gruposCargados: boolean
  /** Tees de la cancha (`useTees`) y si ya se leyeron: sin leerlos, el motivo no afirma nada sobre los tees. */
  courseTees?: CourseTeeRow[]
  teesCargados?: boolean
  /** Las categorías del torneo: en una copa, sus dos equipos (el motivo del panel dice lo mismo que la ruta). */
  categorias: ReadonlyArray<{ id: string; name: string }>
  setTournamentStatus: (status: string) => void
  /** Torneo de un evento de dos formatos: inscribe el comité, nadie se inscribe con el link. */
  inscribeElComite?: boolean
}

/** Lo que dice el aviso al abrir inscripciones: en un evento de dos formatos el comité agrega a los jugadores. */
/** Título del aviso al abrir: en un evento, el mismo concepto que el chip («Armando lista»), no «Inscripciones abiertas». */
export function tituloAlAbrirInscripciones(inscribeElComite: boolean): string {
  return inscribeElComite ? 'Ya puedes armar la lista' : 'Inscripciones abiertas'
}

export function avisoAlAbrirInscripciones(inscribeElComite: boolean): string {
  return inscribeElComite
    ? 'Agrega a los jugadores con «Agregar jugador». Puedes iniciar el torneo cuando quieras.'
    : 'Comparte el link para que se inscriban. Puedes iniciar el torneo cuando quieras.'
}

/**
 * Ciclo de vida del torneo (iniciar / cancelar / cerrar) + chequeo de rondas
 * cerradas. Extraído verbatim de JugadoresPanel — sin cambio de comportamiento.
 *
 * `tournamentStatus` se queda en el componente (lo consume usePlayers) y acá
 * sólo recibimos `setTournamentStatus` para evitar dependencia circular
 * (lifecycle necesita players+groups; usePlayers necesita tournamentStatus).
 */
export function useTournamentLifecycle({
  tournament,
  tournamentStatus,
  players,
  groups,
  gruposCargados,
  courseTees = [],
  teesCargados = false,
  categorias,
  setTournamentStatus,
  inscribeElComite = false,
}: UseTournamentLifecycleArgs) {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const { confirm, modalProps } = useConfirmModal()

  const [starting, setStarting] = useState(false)
  // Antes de confirmar (GET de lo que ve el servidor): el botón no dice
  // "Iniciando..." porque todavía no se inició nada.
  const [preparandoInicio, setPreparandoInicio] = useState(false)
  const [closing, setClosing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [opening, setOpening] = useState(false)
  const [allRoundsClosed, setAllRoundsClosed] = useState(false)
  // Candado síncrono del inicio: dos toques en el mismo cuadro ven `preparandoInicio` todavía en false (el estado
  // llega con el siguiente render) y lanzaban dos inicios contra un servidor que tarda ~5 s (simulación 08-dic).
  const iniciandoRef = useRef(false)
  // A delete that got no useful answer may have landed: only then does a later 404 mean it is gone.
  const deleteMayHaveLandedRef = useRef(false)

  // ¿Están cerradas todas las tarjetas de la última ronda? Habilita "Cerrar torneo". Se revisa también en juego cada
  // 30 s (`useRefrescoDelCierre`): una lectura fallida (null) no toca lo que se muestra, y una respuesta vieja que
  // llega después de una nueva se descarta.
  const revisionDelCierre = useRef(0)
  const checkAllRoundsClosed = async () => {
    const esta = ++revisionDelCierre.current
    const cerrada = await ultimaRondaCerrada(createClient(), tournament.id)
    if (cerrada !== null && esta === revisionDelCierre.current) setAllRoundsClosed(cerrada)
  }

  // Por qué todavía no se puede iniciar: el MISMO cálculo que la ruta de inicio
  // (fuente única), sobre los inscritos y grupos que el panel ya tiene. El
  // organizador lo ve junto al botón antes de apretarlo, no como un 400.
  // Sin grupos cargados no se adivina: no hay motivo pre-clic y la ruta, que lee los grupos en el servidor, decide.
  // (La hoja de inicio, en cambio, espera la lista: si la lectura falló ofrece «Reintentar».)
  const motivoNoIniciar = gruposCargados
    ? motivoParaNoIniciarDesdeInscritos(resolveFormatoJuego(tournament), players, groups, tournament.team_config, {
        // Los grupos del panel traen hándicap del comité y anotador (`grupoDelPanel`): el panel y la ruta dicen lo mismo.
        holeCount: tournament.hole_count,
        organizerId: tournament.organizer_id,
        hoyoInicio: tournament.hoyo_inicio,
        totalRounds: tournament.total_rounds,
        hcpCalcMode: tournament.hcp_calc_mode,
        modoJuego: tournament.modo_juego,
        // Los mismos sin tee que la hoja y la ruta (`idsSinTee`); sin los tees leídos, undefined: no frena por eso.
        sinTeeIds: teesCargados ? idsSinTee(players, courseTees, tournament.tees ?? null) : undefined,
        categorias,
      })
    : null
  const aprobadosCount = players.filter((p) => inscritoAprobado(p.status)).length

  const handleCancelTournament = async () => {
    // Eliminar es un DELETE duro: borra rondas, grupos, players, categorías y el
    // torneo. Con inscripciones abiertas puede haber jugadores reales ya inscritos
    // vía /unirse — el confirm DEBE decir cuántos se borran, no un genérico
    // "no se puede deshacer" (CERO FALLOS: un fat-finger no puede tragarse 30
    // inscripciones en silencio). Si hay inscritos, sugerimos volver a borrador.
    const n = players.length
    const msg = n > 0
      ? `Este torneo tiene ${n} jugador${n !== 1 ? 'es' : ''} inscrito${n !== 1 ? 's' : ''}. Eliminarlo borra sus inscripciones de forma PERMANENTE (esto no se puede deshacer). Si solo quieres cerrar inscripciones, usa "Volver a borrador". ¿Eliminar igual?`
      : 'Eliminar este torneo? Esta acción no se puede deshacer.'
    const ok = await confirm(tournamentStatus === 'in_progress' ? startedTournamentDeleteConfirm(tournament.name, n) : {
      title: n > 0 ? 'Eliminar torneo con jugadores' : 'Eliminar torneo',
      description: msg,
      confirmText: 'Eliminar',
      variant: 'danger',
    })
    if (!ok) return
    setDeleting(true)
    try {
      const res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel_tournament', tournament_id: tournament.id }),
      })
      const alreadyDeleted = res.status === 404 && deleteMayHaveLandedRef.current
      if (!res.ok && !alreadyDeleted) {
        if (res.status >= 500) deleteMayHaveLandedRef.current = true
        const data = await res.json().catch(() => ({}))
        showError('Error', data.error || 'No se pudo eliminar el torneo.')
        setDeleting(false)
        return
      }
    } catch {
      deleteMayHaveLandedRef.current = true
      showError('Sin conexión', 'No se pudo eliminar el torneo. Revisa tu conexión e intenta de nuevo.')
      setDeleting(false)
      return
    }
    showSuccess('Torneo eliminado', 'El torneo fue eliminado.')
    router.push('/dashboard')
  }

  // Abre las inscripciones (draft → open): el pedido es el de `abrirInscripcionesDelTorneo` (fuente única, también la
  // usa el panel del evento). No lanza, así el flag nunca queda pegado en «Abriendo...» (wifi de cancha entre hoyos).
  const handleOpenInscriptions = async () => {
    if (opening) return
    setOpening(true)
    try {
      const r = await abrirInscripcionesDelTorneo(tournament.id)
      if (!r.ok) {
        showError(r.titulo, r.texto)
        return
      }
      setTournamentStatus('open')
      showSuccess(tituloAlAbrirInscripciones(inscribeElComite), avisoAlAbrirInscripciones(inscribeElComite))
    } finally {
      setOpening(false)
    }
  }

  // Vuelve a borrador (open → draft) conservando los jugadores ya inscritos.
  const handleRevertToDraft = async () => {
    if (opening) return
    const ok = await confirm({
      title: 'Volver a borrador',
      description: '¿Cerrar las inscripciones? Los jugadores ya inscritos se conservan.',
      confirmText: 'Volver a borrador',
      variant: 'warning',
    })
    if (!ok) return
    setOpening(true)
    try {
      const res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revert_to_draft', tournament_id: tournament.id }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showError('Error', data.error || 'No se pudo volver a borrador.')
        return
      }
      setTournamentStatus('draft')
      showSuccess('Inscripciones cerradas', 'El torneo volvió a borrador. Los jugadores inscritos se conservan.')
    } catch {
      showError('Sin conexión', 'No se pudo volver a borrador. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setOpening(false)
    }
  }

  // Iniciar: 1) GET de lo que ve el servidor (motivo + jugadores sin índice);
  // 2) UN modal de confirmación que, si hay sin índice, los nombra; 3) POST con
  // los que el organizador vio. Si entre el GET y el POST alguien quedó sin
  // índice, el servidor responde 409 con la lista nueva y se vuelve a confirmar
  // (un modal por intento, nunca dos seguidos). Sin índice nunca bloquea.
  //
  // `vistosEnLaHoja`: los sin índice que el organizador ya vio nombrados en la hoja «Iniciar torneo» (su botón es
  // la confirmación). Si el servidor no ve a nadie más, no se pide una segunda; si ve a alguien nuevo, sí.
  // `alPedirConfirmacion`: la hoja queda abierta mostrando «Iniciando…» (y su botón bloqueado ante un doble toque) y
  // se cierra solo si hay que mostrar el modal de confirmación encima; al iniciar se cierra sola (deja de estar sin empezar).
  const handleStartTournament = async (vistosEnLaHoja?: readonly string[], alPedirConfirmacion?: () => void) => {
    // Un `onClick` le pasa el evento: solo cuenta una lista de ids.
    const vistosAntes = Array.isArray(vistosEnLaHoja) ? vistosEnLaHoja : null
    if (motivoNoIniciar) {
      showError('Aún no se puede iniciar', motivoNoIniciar)
      return
    }
    if (iniciandoRef.current) return
    iniciandoRef.current = true
    const url = `/api/torneos/${tournament.slug}/start`

    setPreparandoInicio(true)
    try {
      const pre = await fetch(url, { method: 'GET' })
      const preData = await pre.json().catch(() => ({}))
      if (!pre.ok) {
        showError('Error al iniciar', preData.error || 'No se pudo preparar el inicio del torneo.')
        return
      }
      // El servidor manda: puede ver algo que el panel todavía no (otra pestaña).
      if (preData.motivo) {
        showError('Aún no se puede iniciar', preData.motivo)
        return
      }
      let sinIndice = listaSinIndice(preData.sinIndice)

      for (let intento = 0; intento < MAX_CONFIRMACIONES_DE_INICIO; intento++) {
        setPreparandoInicio(false)
        setStarting(false)
        const yaVisto = intento === 0 && vistosAntes != null && sinIndiceNoVistos(sinIndice, vistosAntes).length === 0
        if (!yaVisto) alPedirConfirmacion?.()
        const ok = yaVisto || await confirm({
          title: 'Iniciar torneo',
          description: descripcionDeInicio(aprobadosCount, sinIndice, tournament.hcp_calc_mode),
          confirmText: 'Iniciar torneo',
          variant: 'warning',
        })
        if (!ok) return
        setStarting(true)

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sinIndiceVistos: sinIndice.map((j) => j.id) }),
        })
        const data: RespuestaInicio = await res.json().catch(() => ({}))

        if (res.status === 409 && data.codigo === CODIGO_CONFIRMAR_SIN_INDICE) {
          sinIndice = listaSinIndice(data.sinIndice)
          continue
        }
        if (!res.ok) {
          showError('Error al iniciar', data.error || 'No se pudo iniciar el torneo.')
          return
        }

        setTournamentStatus('in_progress')
        // Se inició después de su última fecha: el servidor la corrió a hoy.
        const movida = typeof data.fechaMovidaA === 'string' ? ' Movimos la fecha del torneo a hoy.' : ''
        showSuccess('Torneo iniciado', `Las rondas fueron creadas. Los jugadores ya pueden cargar scores.${movida}`)
        // Al panel, en «En juego» (la torre de control), no al scoring: es donde el organizador sigue el torneo.
        // `replace`: «atrás» no vuelve al panel antes de iniciar.
        router.replace(rutaPanelDelTorneo(tournament.slug, PESTANA_AL_INICIAR))
        return
      }
      showError('No se pudo iniciar', 'La lista de jugadores cambió mientras confirmabas. Recarga la página e intenta de nuevo.')
    } catch {
      showError('Sin conexión', 'No se pudo iniciar el torneo. Revisa tu conexión e intenta de nuevo.')
    } finally {
      iniciandoRef.current = false
      setPreparandoInicio(false)
      setStarting(false)
    }
  }

  const handleReopenTournament = async () => {
    const ok = await confirm({
      title: 'Reabrir torneo',
      description: '¿Reabrir el torneo? Los resultados dejarán de ser definitivos y se podrán editar scores.',
      confirmText: 'Reabrir torneo',
      variant: 'danger',
    })
    if (!ok) return
    setClosing(true)
    try {
      const res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reopen_tournament', tournament_id: tournament.id }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showError('Error', data.error || 'No se pudo reabrir el torneo.')
        return
      }
      setTournamentStatus('in_progress')
      showSuccess('Torneo reabierto', 'Los scores pueden volver a editarse.')
    } catch {
      showError('Sin conexión', 'No se pudo reabrir el torneo. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setClosing(false)
    }
  }

  const handleCloseTournament = async () => {
    const ok = await confirm({
      title: 'Cerrar torneo',
      description: '¿Cerrar el torneo? Los resultados serán definitivos y los scores no podrán modificarse.',
      confirmText: 'Cerrar torneo',
      variant: 'danger',
    })
    if (!ok) return
    setClosing(true)
    // Vía /api/game (como open/revert/cancel): el server valida organizador y
    // CONGELA las rondas (individual + equipos) con el service client. El update
    // directo anterior solo marcaba status y dependía 100% del RLS del cliente,
    // dejando los scores de equipo editables tras el cierre (P0 de congelado).
    try {
      const res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close_tournament', tournament_id: tournament.id }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showError('Error', data.error || 'No se pudo cerrar el torneo.')
        return
      }
      setTournamentStatus('closed')
      showSuccess('Torneo cerrado', 'Los resultados son definitivos.')
    } catch {
      showError('Sin conexión', 'No se pudo cerrar el torneo. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setClosing(false)
    }
  }

  return {
    starting, preparandoInicio, closing, deleting, opening, allRoundsClosed,
    checkAllRoundsClosed, handleStartTournament,
    motivoNoIniciar, aprobadosCount,
    handleOpenInscriptions, handleRevertToDraft,
    handleCancelTournament, handleCloseTournament,
    handleReopenTournament,
    confirmModalProps: modalProps,
  }
}
