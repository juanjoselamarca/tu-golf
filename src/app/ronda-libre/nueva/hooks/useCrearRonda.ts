'use client'

import { useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { trackEvent } from '@/lib/analytics'
import { captureError } from '@/lib/error-tracking'
import { useToast } from '@/hooks/useToast'
import { isTeamFormat } from '@/golf/formats'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { validarNuevaRonda, type EquipoDeClubAValidar, type ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import type { QuienAnota } from '@/golf/ronda-libre/equipos-de-club'
import { FORMATO_PERSONALIZADO, type ConfigJuego } from '@/golf/formats/personalizado'
import { FORMATO_SKINS } from '@/golf/formats/skins/clave'
import type { ConfigSkins } from '@/golf/formats/skins'
import { MENSAJE_NETO_PRO, MENSAJE_PLAN_NO_VERIFICADO } from '@/golf/billing/modo-por-plan'
import type { FormaDeLaRonda } from '@/golf/ronda-libre/forma-de-la-ronda'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { ID_DEL_CREADOR, teeDelRival, type EquipoDeLaRonda, type RivalDelCreador } from './useFormularioDeRonda'
import { esFalloTransitorioDeAuth } from '@/lib/auth/fallo-transitorio-auth'
import { loginUrl } from '@/lib/auth/login-url'
import { rutaDeNuevaRonda } from './ruta-de-nueva-ronda'
import { EVENTOS_DEL_EMBUDO, type DatosDelEmbudo } from './embudo-de-nueva-ronda'

/**
 * Un jugador de la ronda, ya resuelto: el creador y los rivales con nombre, en
 * el MISMO orden que van a tener en la API y en la asignación de equipos.
 *
 * Existe porque el armado del payload indexaba `adminPlayers[i - 1]` sobre la
 * lista SIN filtrar mientras recorría la lista filtrada. Con un rival sin nombre
 * en el medio, el handicap, el tee y el teléfono se le pegaban al jugador
 * equivocado — y los equipos, que sí usaban la lista filtrada, apuntaban a otro.
 */
export interface JugadorDeLaRonda {
  /** Identidad estable del formulario. Los equipos referencian esto. */
  id: string
  nombre: string
  indice: number | null
  /** `profiles.genero`; null = no se sabe. No viaja: el servidor lo lee de la cuenta. */
  genero: string | null
  /** null = un rival que no puede heredar el tee de la ronda y todavía no eligió el suyo (`teeDelRival`). */
  tees: string | null
  esCreador: boolean
  esInvitado: boolean
  telefono: string
  /**
   * Cuenta de Golfers+ que el creador eligió para este rival en el buscador.
   * Viaja como `perfil_sugerido_id`: solo referencia, sin poderes sobre la ronda.
   * `null` para el creador (entra con su sesión) y para un invitado.
   */
  perfilId: string | null
  /** «HCP a mano» (`conHcpAMano`): el HCP escrito; `indice` ya es el que lo da. Ausente o `null` = sin HCP a mano. */
  hcpManual?: number | null
  /** El índice propio del jugador, antes del HCP a mano (`null` = no tenía). */
  indicePropio?: number | null
}

export function jugadoresDeLaRonda(args: {
  creador: { nombre: string; indice: number | null; genero?: string | null }
  teeGlobal: string
  rivales: RivalDelCreador[]
}): JugadorDeLaRonda[] {
  const { creador, teeGlobal, rivales } = args
  return [
    {
      id: ID_DEL_CREADOR,
      nombre: creador.nombre,
      indice: creador.indice,
      genero: creador.genero ?? null,
      tees: teeGlobal,
      esCreador: true,
      esInvitado: false,
      telefono: '',
      perfilId: null,
    },
    ...rivales
      .filter(r => r.nombre.trim())
      .map(r => ({
        id: r.id,
        nombre: r.nombre.trim(),
        indice: r.handicap,
        genero: r.genero ?? null,
        tees: teeDelRival(r, teeGlobal),
        esCreador: false,
        esInvitado: r.tipo === 'invitado',
        telefono: r.telefono,
        perfilId: r.tipo === 'cuenta' ? r.profileId : null,
      })),
  ]
}

/**
 * Traduce los equipos (que referencian jugadores por id) al `jugadorIndices`
 * posicional que espera la API.
 *
 * La traducción ocurre acá, en el borde: adentro del formulario los equipos
 * nunca guardan posiciones, así que agregar, quitar o dejar sin nombre a un
 * rival no puede correr a nadie de equipo. El route handler indexa
 * `insertedPlayers[idx]` con este mismo orden, que es el de `jugadores`.
 *
 * Un id que ya no resuelve (el rival se borró o se quedó sin nombre) se cae de
 * la lista: el equipo queda incompleto y la validación lo frena antes de crear
 * la ronda. Es el resultado correcto — mejor un equipo que falta que un
 * jugador puntuando para el equipo equivocado.
 */
export function equiposConIndices(
  equipos: EquipoDeLaRonda[],
  jugadores: JugadorDeLaRonda[],
): Array<{ nombre: string; jugadorIndices: number[] }> {
  const posicionPorId = new Map(jugadores.map((j, i) => [j.id, i]))
  // El nombre que se graba es el que muestra la pantalla: vacío o solo espacios → "Equipo N" (antes, un
  // nombre borrado llegaba vacío y la API respondía 400 con un mensaje en inglés).
  return equipos.map((e, i) => ({
    nombre: nombreVisibleDeEquipo(e.nombre, i),
    jugadorIndices: e.miembros
      .map(id => posicionPorId.get(id))
      .filter((i): i is number => i != null),
  }))
}

/**
 * Los jugadores como los recibe `POST /api/ronda-libre/create`, en el mismo
 * orden (el servidor indexa los equipos con él).
 *
 * `user_id` solo para el creador: el de un rival lo decide el servidor (null,
 * #581). La cuenta que el creador eligió para un rival va en
 * `perfil_sugerido_id`, que no le da a esa cuenta ningún poder sobre la ronda.
 */
export function jugadoresParaLaApi(jugadores: JugadorDeLaRonda[], userId: string | null) {
  return jugadores.map(j => ({
    nombre: j.nombre,
    user_id: j.esCreador ? userId : null,
    perfil_sugerido_id: j.esCreador || j.esInvitado ? null : j.perfilId,
    handicap: j.indice,
    tees: j.tees,
    is_guest: j.esInvitado,
    telefono_invitado: j.esInvitado ? j.telefono || undefined : undefined,
    nombre_invitado: j.esInvitado ? j.nombre : undefined,
    // El HCP a mano vale solo para esta ronda: viaja con el índice propio para que repetir, las sugerencias y el
    // tope WHS no tomen el del HCP escrito (`indiceFueraDeLaRonda`).
    ...(j.hcpManual != null ? { hcp_a_mano: j.hcpManual, indice_propio: j.indicePropio ?? null } : {}),
  }))
}

export interface Args {
  userId: string | null
  courseId: string | null
  cancha: string
  /** Tee de la ronda. Cada jugador puede tener el suyo, pero la ronda guarda uno. */
  teeGlobal: string
  jugadores: JugadorDeLaRonda[]
  equipos: EquipoDeLaRonda[]
  formato: FormatoJuego
  modo: ModoJuego
  fecha: string
  forma: FormaDeLaRonda
  recorridos: string[]
  llevaElScoreDelGrupo: boolean
  /**
   * Timba libre elegida: la ronda viaja como `personalizado` con su `reglas_juego`. `problema` lo calcula
   * `problemaParaCrearLaTimba`, la misma función que corre la API. `formato` sigue siendo el individual de base.
   */
  timba?: { reglasJuego: ConfigJuego; problema: ProblemaDeLaRonda | null } | null
  /** Skins elegido: la ronda viaja como `skins` con su `reglas_juego` (lo arma `useSkinsDeLaRonda`). Excluyente con `timba`. */
  skins?: { reglasJuego: ConfigSkins; problema: ProblemaDeLaRonda | null } | null
  /**
   * Scramble rápido («Solo equipos»): los equipos como viajan (`equiposDeClubParaEnviar`). Presente, la ronda
   * va con `equipos_de_club` y sin `equipos`; `jugadores` es solo el creador (lo arma la página).
   */
  equiposDeClub?: EquipoDeClubAValidar[] | null
  /** Con equipos de club: quién anota (`useEquiposDeClub.quienAnotaParaEnviar`; `null` con 1 equipo o sin elegir). */
  quienAnotaEquiposDeClub?: QuienAnota | null
  /** Con equipos de club: «¿Anotar drives?» Sí (`useEquiposDeClub.anotarDrivesParaEnviar`). */
  anotarDrivesEquiposDeClub?: boolean
  /** Con drives: el mínimo por jugador elegido (0 = sin mínimo; `useEquiposDeClub.drivesMinimoParaEnviar`). */
  drivesMinimoEquiposDeClub?: number
  /** Visita y segundos desde abrir, para `ronda_creada` (`useEmbudoDeNuevaRonda`). Solo medición. */
  datosDelEmbudo?: () => DatosDelEmbudo
}

export interface RondaCreada {
  codigo: string
}

/**
 * El formato que viaja a la API, y con el MISMO se valida acá: la API corre `validarNuevaRonda` con
 * `personalizado` en una Timba (el `formato` del formulario es el individual de base).
 */
export function formatoQueViaja(formatoDelFormulario: FormatoJuego, conTimba: boolean, conSkins = false): FormatoJuego {
  // El tipo de la app aún no incluye `personalizado` ni `skins` (la API los acepta aparte).
  if (conTimba) return FORMATO_PERSONALIZADO as unknown as FormatoJuego
  if (conSkins) return FORMATO_SKINS as unknown as FormatoJuego
  return formatoDelFormulario
}

/**
 * El body de `POST /api/ronda-libre/create`. Con equipos de club viaja `equipos_de_club` y NO `equipos` (la
 * API los rechaza juntos); `admin_mode` lo decide el servidor en ese caso (`adminModeDeEquiposDeClub`).
 * `equipos` son los MISMOS que se validaron (`equiposConIndices`), no una segunda resolución.
 */
export function cuerpoParaCrearRonda(args: Args, equipos: ReturnType<typeof equiposConIndices>) {
  const formatoAEnviar = formatoQueViaja(args.formato, !!args.timba, !!args.skins)
  const club = args.equiposDeClub ?? null
  return {
    course_id: args.courseId || null,
    course_name: args.cancha,
    tees: args.teeGlobal,
    holes: args.forma.holes,
    fecha: args.fecha,
    hoyo_inicio: args.forma.hoyoInicio,
    formato_juego: formatoAEnviar,
    modo_juego: args.modo,
    admin_mode: args.llevaElScoreDelGrupo,
    recorridos: args.recorridos.length > 0 ? args.recorridos : undefined,
    jugadores: jugadoresParaLaApi(args.jugadores, args.userId),
    equipos: isTeamFormat(formatoAEnviar) && !club ? equipos : undefined,
    equipos_de_club: club
      ? {
        equipos: club,
        quien_anota: args.quienAnotaEquiposDeClub ?? null,
        // Solo con drives: sin ellos el body es byte a byte el de antes.
        ...(args.anotarDrivesEquiposDeClub ? { anotar_drives: true } : {}),
        ...(args.anotarDrivesEquiposDeClub && args.drivesMinimoEquiposDeClub != null ? { drives_minimo: args.drivesMinimoEquiposDeClub } : {}),
      }
      : undefined,
    reglas_juego: args.timba?.reglasJuego ?? args.skins?.reglasJuego,
  }
}

export function useCrearRonda(args: Args) {
  const { showError } = useToast()
  const [creando, setCreando] = useState(false)
  // El candado va en un ref: dos toques antes del siguiente render leen el mismo `creando` y crearían dos rondas.
  const enVuelo = useRef(false)
  const [creada, setCreada] = useState<RondaCreada | null>(null)

  /** Problema que impide crear la ronda, o `null` si está lista. */
  // Los equipos se resuelven UNA vez y se usan para validar y para enviar: dos
  // resoluciones distintas podrían aprobar una repartición y mandar otra.
  const equipos = equiposConIndices(args.equipos, args.jugadores)

  const formatoAEnviar = formatoQueViaja(args.formato, !!args.timba, !!args.skins)
  const club = args.equiposDeClub ?? null

  // Sin el juego: la ronda se valida aparte, porque las parejas de la Timba se eligen después, en su sección.
  const problemaDeLaRonda = validarNuevaRonda({
    cancha: args.cancha,
    formato: formatoAEnviar,
    modo: args.modo,
    jugadores: jugadoresParaLaApi(args.jugadores, args.userId).map(j => ({
      nombre: j.nombre,
      indice: j.handicap,
      perfilId: j.perfil_sugerido_id,
    })),
    equipos: club ? [] : equipos,
    creadorId: args.userId,
    ...(club
      ? {
        equiposDeClub: {
          equipos: club,
          holes: args.forma.holes,
          quienAnota: args.quienAnotaEquiposDeClub ?? null,
          anotarDrives: !!args.anotarDrivesEquiposDeClub,
          drivesMinimo: args.anotarDrivesEquiposDeClub ? args.drivesMinimoEquiposDeClub : undefined,
        },
      }
      : {}),
  })
  const problema = problemaDeLaRonda ?? args.timba?.problema ?? args.skins?.problema ?? null

  const avisarSesionExpirada = () => {
    showError(
      'Sesión expirada',
      'Tu sesión se cerró. Vamos a redirigirte para que inicies sesión.',
    )
    setTimeout(() => {
      window.location.href = loginUrl(rutaDeNuevaRonda())
    }, 2000)
  }

  const avisarSinConexion = () => showError('Error al crear la ronda', 'No pudimos contactar el servidor. Revisa tu conexión.')

  const crear = async () => {
    if (enVuelo.current) return

    // Antes: si userId era null (sesión vencida, computador recién abierto),
    // la función retornaba en silencio y el botón no hacía nada — "corría en
    // falso". Ahora re-verificamos la sesión y damos feedback claro.
    if (!args.userId) {
      const supabase = createClient()
      const { data: { user }, error } = await supabase.auth.getUser()
      if (!user) {
        if (esFalloTransitorioDeAuth(error)) { avisarSinConexion(); return }
        avisarSesionExpirada()
        return
      }
      // getUser() devolvió user pero el hook no lo tenía — estado inconsistente.
      showError(
        'Error de sesión',
        'Hubo un problema cargando tu sesión. Recarga la página e intenta de nuevo.',
      )
      return
    }

    if (problema) {
      showError(problema.titulo, problema.detalle)
      return
    }

    // Al tocar «Crear»: lo que demoró el usuario, sin sumarle la red.
    const embudo = args.datosDelEmbudo?.()
    enVuelo.current = true
    let creo = false
    setCreando(true)
    try {
      const cuerpo = JSON.stringify(cuerpoParaCrearRonda(args, equipos))
      const enviar = () => fetch('/api/ronda-libre/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: cuerpo,
      })
      let res = await enviar()
      // La sesión venció con el formulario abierto: con 401 el servidor no creó nada, así que se renueva y se envía una vez más.
      if (res.status === 401) {
        const { data, error } = await createClient().auth.refreshSession()
        // Sin señal para renovarla no se sabe si se cerró: sacarlo al login perdería el formulario. Que reintente.
        if (!data.session && esFalloTransitorioDeAuth(error)) { avisarSinConexion(); return }
        if (data.session) res = await enviar()
      }
      if (res.status === 401) {
        avisarSesionExpirada()
        return
      }

      const result = await res.json()
      if (!res.ok || !result.ok) {
        // 403 del gate de plan: `error` es un código ('pro_required') y el
        // texto para el jugador viene en `message`.
        if (result.error === 'pro_required') {
          showError('Neto es del plan Pro', result.message || MENSAJE_NETO_PRO)
          return
        }
        // 503: el servidor no pudo leer el plan (no es un "no"); reintentable.
        if (result.error === 'plan_unavailable') {
          showError('No se pudo crear la ronda', result.message || MENSAJE_PLAN_NO_VERIFICADO)
          return
        }
        showError('Error al crear la ronda', result.error || 'Algo salió mal. Intenta nuevamente.')
        return
      }

      creo = true
      setCreada({ codigo: result.codigo })

      // La ronda ya existe: la medición va después, nadie la espera y un fallo suyo no llega al jugador. Con mala
      // señal este insert puede no volver nunca; esperarlo dejaba el botón en «Creando…» con la ronda ya creada.
      try {
        void trackEvent(createClient(), args.userId, EVENTOS_DEL_EMBUDO.creada, {
          codigo: result.codigo,
          cancha: args.cancha,
          holes: args.forma.holes,
          ...embudo,
        })
      } catch (err) {
        void captureError(err, { context: 'ronda-libre.nueva.crear.medicion', userId: args.userId })
      }
    } catch (err) {
      captureError(err, {
        context: 'ronda-libre.nueva.crear',
        userId: args.userId,
        meta: { cancha: args.cancha, formato: formatoAEnviar },
      })
      avisarSinConexion()
    } finally {
      // En el `finally`: antes el flag quedaba en true si el fetch tiraba, y el
      // botón se quedaba en "Creando ronda..." para siempre. En cancha, con
      // señal intermitente, eso obligaba a recargar la página.
      setCreando(false)
      enVuelo.current = creo // Con la ronda ya creada no se crea otra; si falló, se puede reintentar.
    }
  }

  return { crear, creando, creada, problema, problemaDeLaRonda, formatoQueViaja: formatoAEnviar }
}
