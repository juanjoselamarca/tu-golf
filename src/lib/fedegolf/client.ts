/**
 * Cliente HTTP para la API de fedegolf.cl
 *
 * Usa fetch nativo de Node 18+ (Next.js 14).
 * Todos los endpoints verificados contra el servidor real.
 */

import {
  FEDEGOLF_CLUBES,
  FEDEGOLF_TEE_LABELS,
  type FedegolfCancha,
  type FedegolfCourseData,
  type FedegolfDownloadProgress,
  type FedegolfIndice,
  type FedegolfInfoCancha,
  type FedegolfMiembro,
  type FedegolfPerfil,
  type FedegolfSession,
  type FedegolfTeeColor,
  type FedegolfTeeInfo,
} from './types'

import { esIndiceDeHandicapValido } from '@/golf/handicap-index-range'
import { FEDEGOLF_BASE_URL as BASE_URL, FEDEGOLF_USER_AGENT, FedegolfError, fedegolfFetch } from './http'
const TEE_COLORS: FedegolfTeeColor[] = ['azul', 'blanco', 'rojo', 'negro', 'rojov']

// ─── Helpers ─────────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Extrae PHPSESSID de un header Set-Cookie.
 * Soporta tanto string como string[] (múltiples Set-Cookie).
 */
function extractPhpSessionId(headers: Headers): string | null {
  // getSetCookie() disponible en Node 18.14+
  const cookies =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : (headers.get('set-cookie')?.split(', ') ?? [])

  for (const cookie of cookies) {
    const match = cookie.match(/PHPSESSID=([^;]+)/)
    if (match) return match[1]
  }
  return null
}

// ─── Perfil del socio ────────────────────────────────────────────────

/**
 * Normaliza el `sexo` de FedeGolf ("Varon"/"Dama"/…) a la convención de la app
 * (`profiles.genero` = 'M' | 'F'). Robusto a variantes; null si no reconoce.
 * Fuente única del mapeo sexo→genero para el flujo de vinculación.
 */
export function fedegolfSexoToGenero(sexo: unknown): 'M' | 'F' | null {
  if (typeof sexo !== 'string') return null
  const s = sexo.trim().toLowerCase()
  if (!s) return null
  if (/^(var|masc|hom|m$)/.test(s)) return 'M'
  if (/^(dam|muj|fem|f$)/.test(s)) return 'F'
  return null
}

/**
 * Normaliza `fecha_nacimiento` de FedeGolf a ISO `YYYY-MM-DD`, o null si viene
 * ausente / malformada / con fecha imposible. Acepta el formato que entrega el
 * servidor ("1997-05-19"); rechaza placeholders como "0000-00-00" y basura.
 */
export function fedegolfFechaNacimiento(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const [, y, mo, da] = m
  const year = Number(y)
  const month = Number(mo)
  const day = Number(da)
  // Fecha real (no 0000-00-00 ni 2020-13-40) y rango de nacimiento plausible.
  // Cota superior = año actual: un nacimiento futuro daría edad negativa aguas
  // abajo (edad → tees senior), así que se descarta.
  const currentYear = new Date().getUTCFullYear()
  if (year < 1900 || year > currentYear || month < 1 || month > 12 || day < 1 || day > 31) return null
  const iso = `${y}-${mo}-${da}`
  const dt = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(dt.getTime()) || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) return null
  return iso
}

/**
 * Extrae el subconjunto útil del `data` del socio (nombre, género, nacimiento).
 * Sirve tanto para el `data` del login como para la respuesta de `getUserByRut`
 * (mismo registro de usuario). No asume que todos los campos vengan — todo es
 * best-effort y null-safe.
 */
export function parseFedegolfPerfil(data: Record<string, unknown> | null | undefined): FedegolfPerfil {
  const d = data ?? {}
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const nombreCompleto =
    [str(d.Nombres), str(d.Apellido_Paterno), str(d.Apellido_Materno)].filter(Boolean).join(' ') || null
  const usuarioRaw = d.Usuario
  const usuarioId =
    typeof usuarioRaw === 'number'
      ? usuarioRaw
      : typeof usuarioRaw === 'string' && usuarioRaw.trim() !== '' && Number.isFinite(Number(usuarioRaw))
        ? Number(usuarioRaw)
        : null
  return {
    usuarioId,
    nombreCompleto,
    genero: fedegolfSexoToGenero(d.sexo),
    sexoRaw: str(d.sexo) || null,
    fechaNacimiento: fedegolfFechaNacimiento(d.fecha_nacimiento),
  }
}

// ─── Login ───────────────────────────────────────────────────────────

/**
 * Autentica contra fedegolf.cl en dos pasos:
 * 1. GET / para obtener PHPSESSID
 * 2. POST services.php con credenciales (responde 302 en éxito)
 *
 * En éxito devuelve la cookie de sesión + el perfil del socio (nombre, género)
 * parseado del body del login, que la ruta de vinculación usa para
 * autocompletar el perfil del usuario.
 */
export async function fedegolfLogin(
  rut: string,
  password: string
): Promise<FedegolfSession> {
  // Paso 1: obtener cookie de sesión
  const initRes = await fedegolfFetch(BASE_URL, {
    redirect: 'manual',
  })
  const sessionId = extractPhpSessionId(initRes.headers)
  if (!sessionId) {
    throw new FedegolfError('no_disponible', 'no se pudo obtener PHPSESSID inicial')
  }

  // Paso 2: login con JSON body
  const loginRes = await fedegolfFetch(`${BASE_URL}/code/ajax/services.php`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `PHPSESSID=${sessionId}`,
    },
    body: JSON.stringify({
      service: 'login',
      action: 'login',
      rut,
      pass: password,
    }),
    redirect: 'manual', // 302 = éxito, no seguir redirect
  })

  // El servidor responde 302 en login exitoso
  if (loginRes.status !== 302) {
    // Clave/RUT rechazado: fedegolf.cl responde 400 + {"msg":"Usuario o contraseña
    // incorrectos"} (sondeado 19-oct-2026). Solo ESA forma (400 + "incorrect…") es
    // "credenciales": sync-tarjetas desvincula con esto, así que otro 400 (cuenta
    // bloqueada, demasiados intentos) es inesperado y NO se trata como clave mala.
    let msg: unknown = null
    try {
      msg = ((await loginRes.json()) as { msg?: unknown } | null)?.msg ?? null
    } catch {
      msg = null
    }
    if (loginRes.status === 400 && typeof msg === 'string' && /incorrect/i.test(msg)) {
      throw new FedegolfError('credenciales', msg)
    }
    throw new FedegolfError('respuesta_inesperada', `login respondió ${loginRes.status}`)
  }

  // Puede venir un nuevo PHPSESSID en la respuesta del login
  const newSessionId = extractPhpSessionId(loginRes.headers)
  const cookie = `PHPSESSID=${newSessionId ?? sessionId}`

  // El body del 302 trae { data: { Nombres, sexo, ... } }. Best-effort: si no
  // parsea, la vinculación igual funciona (solo no autocompleta el perfil).
  let perfil: FedegolfPerfil | undefined
  try {
    const body = (await loginRes.json()) as { data?: Record<string, unknown> } | null
    if (body?.data) perfil = parseFedegolfPerfil(body.data)
  } catch {
    // body no-JSON o vacío — perfil queda undefined
  }

  return { cookie, perfil }
}

// ─── Canchas de un club ──────────────────────────────────────────────

/**
 * Obtiene las canchas (recorridos) de un club.
 * Endpoint: modMantenedorCanchas/ajax.php con accion=ObtenerCanchas
 */
export async function fedegolfGetCanchas(
  session: FedegolfSession,
  clubId: number
): Promise<FedegolfCancha[]> {
  const body = new URLSearchParams({
    accion: 'ObtenerCanchas',
    club: String(clubId),
  })

  const res = await fedegolfFetch(
    `${BASE_URL}/sistema/admin/modMantenedorCanchas/ajax.php`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: session.cookie,
      },
      body: body.toString(),
      redirect: 'manual', // PHP endpoints return 302 with JSON body
    }
  )

  // PHP endpoints may return 302 with valid JSON body
  if (!res.ok && res.status !== 302) {
    throw new Error(`fedegolf: error obteniendo canchas del club ${clubId} (${res.status})`)
  }

  const data: FedegolfCancha[] = await res.json()
  return data
}

// ─── Info de cancha (slope/rating) ───────────────────────────────────

/**
 * Obtiene slope, rating y par de una cancha específica.
 * Endpoint: modMantenedorCanchas/json.php con action=get_info_cancha
 * NOTA: este endpoint usa "action" (no "accion")
 */
export async function fedegolfGetInfoCancha(
  session: FedegolfSession,
  clubId: number,
  canchaId: string
): Promise<FedegolfInfoCancha> {
  const body = new URLSearchParams({
    action: 'get_info_cancha',
    club: String(clubId),
    cancha: canchaId,
  })

  const res = await fedegolfFetch(
    `${BASE_URL}/sistema/admin/modMantenedorCanchas/json.php`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: session.cookie,
      },
      body: body.toString(),
      redirect: 'manual',
    }
  )

  if (!res.ok && res.status !== 302) {
    throw new Error(
      `fedegolf: error obteniendo info cancha ${canchaId} del club ${clubId} (${res.status})`
    )
  }

  const raw: Record<string, string> = await res.json()

  // Parsear tees
  const tees: FedegolfTeeInfo[] = TEE_COLORS.map((color) => {
    const rtKey = `rt-${color}`
    const slKey = `sl-${color}`
    const rating = parseFloat(raw[rtKey] || '0')
    const slope = parseFloat(raw[slKey] || '0')

    // El servidor marca los tees activos con checked="checked"
    // La key varía: puede ser "azul", "blanco", etc.
    const checkedKey = color
    const active = raw[checkedKey] === 'checked'

    return {
      color,
      label: FEDEGOLF_TEE_LABELS[color],
      rating: isNaN(rating) ? 0 : rating,
      slope: isNaN(slope) ? 0 : slope,
      active,
    }
  }).filter((tee) => tee.rating > 0 || tee.slope > 0) // Solo tees con datos

  // Determinar género
  let genero: 'masculino' | 'femenino' | null = null
  if (raw.seleccionMasculino === 'selected') genero = 'masculino'
  else if (raw.seleccionFemenino === 'selected') genero = 'femenino'

  return {
    nombre: raw.nombre || '',
    par: parseInt(raw.par || '72', 10),
    genero,
    tees,
    raw,
  }
}

// ─── Índice de jugador ───────────────────────────────────────────────

/**
 * Índice tal como lo entrega get_indice_rut ("8.3"). Estricto a propósito: un
 * formato nuevo NO puede colarse como índice válido — parseFloat("12,3") da 12 y
 * se persistiría un índice falso para TODOS con aviso de "cambió". Vacío (o solo
 * espacios) → null (sin índice); cualquier otra forma (coma decimal, "+2.0",
 * texto) o un número fuera del rango WHS → respuesta_inesperada, que el sync
 * trata como degradado y el cron cuenta como falla.
 *
 * "100.0" es el marcador de FedeGolf para "sin índice" (observado 19-oct con el
 * RUT de prueba 1-9, que no tiene índice vigente): es null, no
 * un índice 100 que entraría al neto.
 */
const SIN_INDICE_FEDEGOLF = 100

export function parseIndiceFedegolf(valor: unknown): number | null {
  const texto = typeof valor === 'string' ? valor.trim() : null
  // undefined NO es "sin índice": es un campo ausente (formato nuevo) → lanza abajo.
  if (valor === null || texto === '') return null
  let n: number | null = null
  if (typeof valor === 'number' && Number.isFinite(valor)) n = valor
  else if (texto !== null && /^-?\d{1,3}(\.\d+)?$/.test(texto)) n = Number(texto)
  if (n === SIN_INDICE_FEDEGOLF) return null
  if (esIndiceDeHandicapValido(n)) return n
  throw new FedegolfError('respuesta_inesperada', 'get_indice_rut devolvió un índice con formato o valor inesperado')
}

/**
 * Consulta el índice de handicap del socio de la sesión, por RUT.
 * Necesita sesión de PÁGINA (`fedegolfPageLogin`). Hasta el 17-dic-2026 el endpoint
 * era público; desde el 18-dic, sin sesión, responde 302 a `/?redirect=…` con el
 * cuerpo vacío. RUT inexistente → 400 cuyo body trae el RUT (nunca se propaga el
 * body: el RUT es dato personal).
 */
export async function fedegolfGetIndice(session: FedegolfSession, rut: string): Promise<FedegolfIndice> {
  const body = new URLSearchParams({
    action: 'get_indice_rut',
    rut,
  })

  const res = await fedegolfFetch(
    `${BASE_URL}/sistema/publico/modVeinteMejoresPalos/json.php`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': FEDEGOLF_USER_AGENT,
        Cookie: session.cookie,
      },
      body: body.toString(),
      redirect: 'manual',
    }
  )

  // El 302 con JSON es una respuesta sana de este endpoint; el que manda a
  // `?redirect=` es el guard de FedeGolf: la sesión no está autenticada.
  if (res.status === 302 && /[?&]redirect=/.test(res.headers.get('location') ?? '')) {
    throw new FedegolfError('respuesta_inesperada', 'get_indice_rut pide iniciar sesión')
  }

  // Sin el RUT en el mensaje: es dato personal y el error viaja a los logs.
  if (!res.ok && res.status !== 302) {
    throw new FedegolfError('respuesta_inesperada', `get_indice_rut respondió ${res.status}`)
  }

  let data: unknown
  try {
    data = await res.json()
  } catch {
    throw new FedegolfError('respuesta_inesperada', 'get_indice_rut devolvió JSON inválido')
  }
  // Sin el campo `indice` NO es "sin índice" (eso FedeGolf lo dice con el campo
  // presente: {"indice":"100.0"}, verificado 19-oct): es un formato nuevo, y
  // tratarlo como "sin índice" congelaría a todos sin que salte la alarma.
  if (typeof data !== 'object' || data === null || Array.isArray(data) || !('indice' in data)) {
    throw new FedegolfError('respuesta_inesperada', 'get_indice_rut respondió sin el campo indice')
  }
  return { rut, indice: parseIndiceFedegolf((data as { indice: unknown }).indice) }
}

// ─── Perfil del socio por RUT (fuente verificada de enriquecimiento) ──

/**
 * Obtiene el registro completo del socio por RUT desde el endpoint unificado
 * `code/ajax/services.php` (service `usuario`, action `getUserByRut`). Es la
 * fuente PÚBLICA y verificada del perfil (nombre, sexo, fecha_nacimiento) — más
 * confiable que reparsear el `data` del login. Devuelve un `FedegolfPerfil`;
 * best-effort: si algo falla, devuelve un perfil con todos los campos en null.
 */
export async function fedegolfGetUsuario(
  session: FedegolfSession,
  rut: string
): Promise<FedegolfPerfil> {
  const empty: FedegolfPerfil = {
    usuarioId: null,
    nombreCompleto: null,
    genero: null,
    sexoRaw: null,
    fechaNacimiento: null,
  }

  const res = await fedegolfFetch(`${BASE_URL}/code/ajax/services.php`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: session.cookie,
    },
    body: JSON.stringify({ service: 'usuario', action: 'getUserByRut', rut }),
    redirect: 'manual', // 302 con body JSON en éxito
  })

  if (!res.ok && res.status !== 302) return empty

  try {
    const body = (await res.json()) as { data?: Record<string, unknown> | null }
    if (!body?.data) return empty
    return parseFedegolfPerfil(body.data)
  } catch {
    return empty
  }
}

// ─── Miembros de un club ─────────────────────────────────────────────

/**
 * Obtiene la lista de miembros de un club.
 * Endpoint: modMantenedorUsuarios/accionesAJAX.php con accion=CargaUsuariosClub
 */
export async function fedegolfGetMiembrosClub(
  session: FedegolfSession,
  clubId: number
): Promise<FedegolfMiembro[]> {
  const body = new URLSearchParams({
    accion: 'CargaUsuariosClub',
    id_club: String(clubId),
  })

  const res = await fedegolfFetch(
    `${BASE_URL}/sistema/admin/modMantenedorUsuarios/accionesAJAX.php`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: session.cookie,
      },
      body: body.toString(),
      redirect: 'manual',
    }
  )

  if (!res.ok && res.status !== 302) {
    throw new Error(`fedegolf: error obteniendo miembros del club ${clubId} (${res.status})`)
  }

  const data: FedegolfMiembro[] = await res.json()
  return data
}

// ─── Descarga masiva ─────────────────────────────────────────────────

/**
 * Descarga canchas + info de todos los clubes federados.
 * Incluye delay de 500ms entre requests para no saturar el servidor.
 */
export async function fedegolfDownloadAll(
  session: FedegolfSession,
  onProgress?: (progress: FedegolfDownloadProgress) => void
): Promise<FedegolfCourseData[]> {
  const results: FedegolfCourseData[] = []

  for (let i = 0; i < FEDEGOLF_CLUBES.length; i++) {
    const club = FEDEGOLF_CLUBES[i]

    onProgress?.({
      phase: 'canchas',
      clubIndex: i,
      totalClubs: FEDEGOLF_CLUBES.length,
      clubName: club.nombre,
    })

    // Obtener canchas del club
    let canchasRaw: FedegolfCancha[]
    try {
      canchasRaw = await fedegolfGetCanchas(session, club.id)
    } catch {
      // Si falla un club, continuar con el siguiente
      results.push({ club, canchas: [] })
      await delay(500)
      continue
    }

    await delay(500)

    // Obtener info de cada cancha
    const canchasConInfo: FedegolfCourseData['canchas'] = []
    for (let j = 0; j < canchasRaw.length; j++) {
      const cancha = canchasRaw[j]

      onProgress?.({
        phase: 'info',
        clubIndex: i,
        totalClubs: FEDEGOLF_CLUBES.length,
        clubName: club.nombre,
        canchaIndex: j,
        totalCanchas: canchasRaw.length,
      })

      let info: FedegolfInfoCancha | null = null
      try {
        info = await fedegolfGetInfoCancha(session, club.id, cancha.cancha)
      } catch {
        // Info no disponible, continuar
      }

      canchasConInfo.push({ ...cancha, info })
      await delay(500)
    }

    results.push({ club, canchas: canchasConInfo })
  }

  return results
}
