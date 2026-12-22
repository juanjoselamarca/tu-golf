'use client'
import type { ComiteQueInscribe } from '@/lib/data/torneos-dos-formatos'
import { SIN_DATOS_DE_LA_INVITACION, type DatosDeLaInvitacion } from '@/lib/data/tournaments/datos-de-la-invitacion-tipos'
import { useState, useEffect, useCallback } from 'react'
import { campoHandicapSePuedeEnviar, leerCampoHandicap, mensajeHandicapNoEsNumero, REGLA_INVITADO } from '@/golf/handicap-index-range'
import { MENSAJE_NOMBRE_INVITADO_CORTO, nombreDeInvitadoValido } from '@/lib/inscripcion/nombre-invitado'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { faltaElegirTee, MENSAJE_ELIGE_TEE } from '@/components/torneo/SelectorTeeInvitado'
import { FICHA_EN_BORRADOR } from '@/golf/tournament-status'
import type {
  JoinInfoTournament,
  JoinInfoProfile,
} from '@/lib/data/tournaments/joinFlow'
import type { CapacityInfo } from '@/lib/data/tournaments/enrollPlayer'
import { clearGuestSession, getGuestToken, obtenerOCrearIdentidadInvitado, setGuestHandicap as saveGuestHandicap, setGuestName as saveGuestName, setGuestToken } from '@/lib/guest-session'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_INSCRIPCION_MS } from '@/lib/red/plazos'

/**
 * `fetch` + cuerpo bajo un plazo duro (fuente única `fetchJsonConPlazo`, 12 s): una
 * conexión que abre pero nunca responde, o un 200 que estanca el cuerpo (señal móvil
 * pobre en cancha), no deja la UI atrapada en su estado de carga. Se leen también
 * los cuerpos de error (`already_registered`); 204/205 → `body: null`. Un cuerpo no
 * JSON (proxy de club que inyecta HTML) lanza, como antes.
 */
type RespuestaJson = { status: number; ok: boolean; body: unknown }
const aRespuestaJson = ({ res, json }: { res: Response; json: unknown }): RespuestaJson =>
  ({ status: res.status, ok: res.ok, body: json })

/**
 * Estado y acciones de la inscripción a un torneo por link: carga de join-info,
 * inscripción con cuenta e inscripción como invitado (redirige al scorer).
 */
export function useInscripcionTorneo(slug: string) {
  const router = useRouter()
  const { showWarning } = useToast()

  const [loading, setLoading] = useState(true)
  const [tournament, setTournament] = useState<JoinInfoTournament | null>(null)
  const [profile, setProfile] = useState<JoinInfoProfile | null>(null)
  const [alreadyRegistered, setAlreadyRegistered] = useState(false)
  const [capacity, setCapacity] = useState<CapacityInfo | null>(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [inscribing, setInscribing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  /** La carga falló y no hay torneo que mostrar → ofrecer reintento, no una
   *  pantalla en blanco con un banner rojo huérfano. */
  const [loadFailed, setLoadFailed] = useState(false)
  /** El torneo existe pero sigue en borrador (join-info `{ estado: 'borrador' }`, sin ficha): LB-13. */
  const [enBorrador, setEnBorrador] = useState(false)
  const [esOrganizador, setEsOrganizador] = useState(false)
  // Torneo de un evento (LB Open): inscribe el comité. `portada`: adónde mandarlo (null = la ficha del torneo).
  const [comite, setComite] = useState<ComiteQueInscribe | null>(null)
  // Quién organiza y los equipos de la copa (filas de la invitación). Lo que falte no se muestra.
  const [invitacion, setInvitacion] = useState<DatosDeLaInvitacion>(SIN_DATOS_DE_LA_INVITACION)

  // Guest form state
  const [guestName, setGuestName] = useState('')
  const [guestHandicap, setGuestHandicap] = useState('')
  const [courseTees, setCourseTees] = useState<CourseTeeRow[]>([])
  const [teesNoLeidos, setTeesNoLeidos] = useState(false)
  /** Tee TOCADO por el invitado. Sin tocar nada no se manda: hereda el del torneo, que es el que se ve marcado. */
  const [teeElegido, setTeeElegido] = useState<string | null>(null)
  const [guestJoining, setGuestJoining] = useState(false)
  // Ya inscrito en ESTE torneo y el teléfono sin cómo probarlo: no hay formulario que sirva (Fable #833 v2).
  const [accesoInvitadoPerdido, setAccesoInvitadoPerdido] = useState(false)

  const loadData = useCallback(async () => {
    setError(null)
    let res: RespuestaJson
    try {
      res = aRespuestaJson(await fetchJsonConPlazo(`/api/torneos/${encodeURIComponent(slug)}/join-info`, {
        cache: 'no-store',
      }, PLAZO_INSCRIPCION_MS, { leerCuerpoSiNoOk: true }))
    } catch {
      // Sin red, timeout, o cuerpo ilegible (proxy de club que inyecta HTML).
      // El escenario real es el jugador en la cancha con señal mala: antes la
      // promesa quedaba sin capturar y la pantalla se congelaba en
      // "Cargando..." para siempre.
      setError('No pudimos cargar el torneo. Revisa tu señal y vuelve a intentarlo.')
      // Un solo estado en pantalla: el error con «Reintentar», nunca junto al aviso de borrador (Fable E v1).
      setEnBorrador(false)
      setLoadFailed(true)
      setLoading(false)
      return
    }

    if (res.status === 404) {
      setError('Este torneo no existe o el link es incorrecto.')
      setEnBorrador(false)
      setLoadFailed(true)
      setLoading(false)
      return
    }
    if (!res.ok) {
      setError('No se pudo cargar la información del torneo. Intenta nuevamente.')
      setEnBorrador(false)
      setLoadFailed(true)
      setLoading(false)
      return
    }

    if ((res.body as { estado?: string } | null)?.estado === FICHA_EN_BORRADOR) {
      setTournament(null)
      setEnBorrador(true)
      setLoadFailed(false)
      setLoading(false)
      return
    }

    const data = res.body as {
      tournament: JoinInfoTournament
      profile: JoinInfoProfile | null
      alreadyRegistered: boolean
      authenticated: boolean
      esOrganizador?: boolean
      capacity?: CapacityInfo | null
      courseTees?: CourseTeeRow[]
      teesNoLeidos?: boolean
      comite?: ComiteQueInscribe | null
      invitacion?: DatosDeLaInvitacion | null
    }
    setTournament(data.tournament)
    setComite(data.comite ?? null)
    setInvitacion(data.invitacion ?? SIN_DATOS_DE_LA_INVITACION)
    setProfile(data.profile)
    setAlreadyRegistered(data.alreadyRegistered)
    setCapacity(data.capacity ?? null)
    setAuthenticated(data.authenticated ?? false)
    const tees = data.courseTees ?? []
    setCourseTees(tees)
    setTeesNoLeidos(data.teesNoLeidos === true)
    // Al recargar, un tee que ya no está en la lista no puede quedar elegido sin verse.
    setTeeElegido(previo => (tees.some(t => t.id === previo) ? previo : null))
    setEsOrganizador(data.esOrganizador === true)
    setEnBorrador(false)
    setLoadFailed(false)
    setLoading(false)
  }, [slug])

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const reintentarCarga = () => {
    setLoading(true)
    setLoadFailed(false)
    loadData()
  }

  const handleInscribirse = async () => {
    if (!tournament || !profile || inscribing) return
    setInscribing(true)
    setError(null)

    let res: RespuestaJson
    try {
      res = aRespuestaJson(await fetchJsonConPlazo(`/api/torneos/${encodeURIComponent(slug)}/inscribirse`, {
        method: 'POST',
      }, PLAZO_INSCRIPCION_MS, { leerCuerpoSiNoOk: true }))
    } catch {
      // El botón quedaba en "Inscribiendo..." para siempre. Peor todavía: el
      // jugador no sabía si quedó inscrito o no. Lo dejamos reintentar — la
      // inscripción es idempotente: si el POST sí llegó, el backend responde
      // already_registered y la UI lo trata como éxito.
      setError('No pudimos confirmar tu inscripción. Revisa tu señal y vuelve a intentarlo.')
      setInscribing(false)
      return
    }

    if (res.ok) {
      setSuccess(true)
      setInscribing(false)
      return
    }

    const body = (res.body ?? {}) as { error?: string; message?: string }
    if (body.error === 'already_registered') {
      setAlreadyRegistered(true)
      // Sin error: el aviso «Ya estás inscrito» ya lo dice (con el error se decía dos veces, una en rojo).
    } else {
      setError(body.message ?? 'No se pudo completar la inscripción. Intenta nuevamente.')
    }
    setInscribing(false)
  }

  const teeDelTorneo = resolvePlayerTee({
    playerTeeId: null, categoryDefaultTeeColor: null, tournamentTeesGlobal: tournament?.tees ?? null, courseTees,
  }).tee
  const teeDelInvitado = { courseTees, teeId: teeElegido ?? teeDelTorneo?.id ?? null, onTee: setTeeElegido }

  const handleGuestJoin = async () => {
    if (!tournament || guestJoining) return
    const trimmedName = guestName.trim()
    // FormInvitado ya avisa en cada campo y no llama aquí con un nombre corto o un hándicap que no es número;
    // esto es la red de seguridad para otro llamador: nunca se vuelve sin decir nada.
    if (!nombreDeInvitadoValido(trimmedName)) {
      setError(MENSAJE_NOMBRE_INVITADO_CORTO)
      return
    }
    // "+2" es un plus (−2) y "18,5" lleva coma: se lee como en el resto de la app. parseFloat("+2") daba 2.
    if (!campoHandicapSePuedeEnviar(guestHandicap, REGLA_INVITADO)) {
      setError(mensajeHandicapNoEsNumero(REGLA_INVITADO.opcional))
      return
    }
    if (faltaElegirTee(teeDelInvitado)) {
      setError(MENSAJE_ELIGE_TEE)
      return
    }
    setGuestJoining(true)
    setError(null)

    const handicapNum = leerCampoHandicap(guestHandicap).valor ?? undefined
    const postGuestJoin = async ({ guestId, prueba }: { guestId: string; prueba: string | null }, guestToken: string | undefined) =>
      aRespuestaJson(await fetchJsonConPlazo(`/api/torneos/${encodeURIComponent(slug)}/guest-join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId,
          name: trimmedName,
          handicap: handicapNum,
          teeId: teeElegido ?? undefined,
          guestToken,
          guestProof: prueba ?? undefined,
        }),
      }, PLAZO_INSCRIPCION_MS, { leerCuerpoSiNoOk: true }))

    let res: RespuestaJson
    try {
      // Si este guestId ya tiene jugador, el server sólo le reemite el token a quien pruebe que es
      // su dueño: va el token guardado y la prueba de la que se derivó el guestId (ésta no se pierde
      // con la respuesta, así que el reintento tras una respuesta perdida recupera su jugador).
      res = await postGuestJoin(await obtenerOCrearIdentidadInvitado(), getGuestToken() ?? undefined)
      // 403 guest_token_required: el guestId tiene jugador en OTRO torneo y aquí no hay cómo probarlo.
      // En este torneo no hay nadie con él, así que se entra una vez con un invitado nuevo.
      // (guest_access_lost, ya inscrito en ESTE torneo, NO se reintenta: sería la misma persona dos veces.)
      if (res.status === 403 && (res.body as { error?: string } | null)?.error === 'guest_token_required') {
        clearGuestSession()
        res = await postGuestJoin(await obtenerOCrearIdentidadInvitado(), undefined)
      }
    } catch {
      setError('No pudimos confirmar tu inscripción. Revisa tu señal y vuelve a intentarlo.')
      setGuestJoining(false)
      return
    }

    if (res.ok) {
      const body = res.body as { guestToken?: string; teeSinGuardar?: boolean }
      // Guardar datos de sesión de invitado
      saveGuestName(trimmedName)
      if (handicapNum != null) {
        saveGuestHandicap(handicapNum)
      }
      if (body.guestToken) {
        setGuestToken(body.guestToken)
      }
      if (body.teeSinGuardar) {
        showWarning('Tu tee no quedó guardado', 'Pídele al organizador que lo ponga antes de salir.', { duration: 12_000 })
      } else if (teesNoLeidos) {
        // Nunca vio los tees: no se le dice que «no quedó» algo que no eligió.
        showWarning('No pudimos mostrarte los tees', 'Confirma el tuyo con el organizador antes de salir.', { duration: 12_000 })
      }
      // Redirigir directo al scorer
      router.push(`/torneo/${slug}/score`)
      return
    }

    const body = (res.body ?? {}) as { message?: string; error?: string }
    if (res.status === 403 && body.error === 'guest_access_lost') {
      setAccesoInvitadoPerdido(true)
      setGuestJoining(false)
      return
    }
    setError(body.message ?? 'No se pudo completar la inscripción. Intenta nuevamente.')
    setGuestJoining(false)
  }

  return {
    loading,
    tournament,
    invitacion,
    profile,
    alreadyRegistered,
    capacity,
    authenticated,
    inscribing,
    error,
    success,
    loadFailed,
    enBorrador,
    esOrganizador,
    comite,
    guestName,
    setGuestName,
    guestHandicap,
    setGuestHandicap,
    teeDelInvitado,
    guestJoining,
    accesoInvitadoPerdido,
    reintentarCarga,
    handleInscribirse,
    handleGuestJoin,
  }
}
