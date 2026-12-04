// ─── Capa de datos — hoyos que llegaron tarde (anotador desactivado) ─────────────────────────────────────────────
//
// Únicas llamadas del cliente a `golpes_tardios_del_torneo(p_tournament_id)` y
// `resolver_golpes_tardios(p_ronda_id, p_de_user_id, p_usar)` (migración 20261207100000_golpes_tardios_del_torneo;
// contrato: scripts/ci/pruebas-sql/golpes-tardios.sql). Cuando el organizador cambia el anotador de un grupo en plena
// ronda, lo que anota el teléfono desactivado queda aparte; acá el organizador lo ve y decide: usarlo o descartarlo.
//
// Errores de la RPC → resultado con el copy para el usuario (la pantalla no interpreta códigos SQL):
//   P0001 la tarjeta/torneo no existe · P0002 la tarjeta ya se cerró (solo se puede descartar) · P0003 sin sesión,
//   no es el organizador, tarjeta demo, hoyo dado ('hoyo_concedido', HINT = hoyos "7,8") o equipo terminado
//   ('equipo_terminado'). Fuera de la RPC: 42501 / PGRST301 / PGRST303 = sesión vencida · PGRST202 = la función no
//   existe (migración sin aplicar: la lectura responde «no disponible» y el panel sigue sin el aviso).

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { RONDA_ERRCODE, esRechazoSinSesion } from '@/lib/data/ronda-libre-cierre'
import { captureError } from '@/lib/error-tracking'
import { CONCEDE } from '@/golf/formats/match-play'

/** Plazo de las RPC: el organizador puede estar en la cancha, con señal de cancha. */
const PLAZO_GOLPES_TARDIOS_MS = 12_000

const CODIGOS_SESION_VENCIDA: ReadonlySet<string> = new Set(['42501', 'PGRST301', 'PGRST303'])
const CODIGO_FUNCION_INEXISTENTE = 'PGRST202'

// ── Forma que devuelve la RPC de lectura ─────────────────────────────────────────────────────────────────────────

interface FilaRpc {
  grupo_id: string
  grupo_nombre: string | null
  ronda_id: string
  ronda_estado: string | null
  jugador_id: string | null
  equipo_id: string | null
  nombre: string | null
  hoyo: number
  golpes: number
  golpes_actuales: number | null
  de_user_id: string
  de_nombre: string | null
  llego_at: string
}

interface TarjetaRpc {
  ronda_id: string
  tipo: 'jugador' | 'equipo'
  id: string
  nombre: string | null
  scores: Record<string, unknown> | null
}

// ── Lo que usa la pantalla ───────────────────────────────────────────────────────────────────────────────────────

/** Golpes de una fila de la tarjeta en un hoyo: null = vacío, CONCEDE (-1) = dio el hoyo. */
export interface GolpesDeFila {
  nombre: string
  golpes: number | null
  /** En «Llegó»: este valor es distinto del de «Ahora» (lo que de verdad cambia si se usa). */
  cambia: boolean
}

export interface HoyoTardio {
  hoyo: number
  ahora: GolpesDeFila[]
  llego: GolpesDeFila[]
}

/** Todo lo que un teléfono desactivado dejó en una tarjeta: se usa o se descarta junto. */
export interface EnvioTardio {
  /** `${rondaId}:${deUserId}`. */
  clave: string
  rondaId: string
  grupoId: string
  grupoNombre: string
  deUserId: string
  /** Nombre de quien lo anotó; null si su perfil no tiene nombre. */
  deNombre: string | null
  /** false = la tarjeta ya se cerró: solo se puede descartar. */
  tarjetaEnCurso: boolean
  /** El más reciente, ISO. */
  llegoAt: string
  hoyos: HoyoTardio[]
}

export type LecturaDeTardios =
  | { estado: 'ok'; envios: EnvioTardio[] }
  | { estado: 'error'; motivo: MotivoDeError; mensaje: string }

export type ResultadoDeResolver =
  | { estado: 'ok'; accion: 'usado' | 'descartado' | 'nada' }
  | { estado: 'error'; motivo: MotivoDeError; mensaje: string }

export type MotivoDeError =
  | 'cerrada' | 'hoyo_dado' | 'equipo_terminado' | 'demo' | 'sin_permiso' | 'sin_sesion' | 'no_existe'
  | 'no_disponible' | 'sin_respuesta'

const MENSAJES = {
  cerrada: 'Esta tarjeta ya se cerró: solo puedes descartar lo que llegó.',
  hoyo_dado: 'Ese hoyo ya se dio por ganado. Descarta lo que llegó o corrige el hoyo en la tarjeta.',
  equipo_terminado: 'Ese equipo ya terminó su tarjeta. Descarta lo que llegó o reabre el equipo.',
  demo: 'Es una tarjeta de demo.',
  sin_permiso: 'Solo el organizador resuelve los hoyos que llegaron tarde.',
  sin_sesion: 'Tu sesión venció. Inicia sesión y vuelve a intentarlo.',
  no_existe: 'Esa tarjeta ya no está en el torneo.',
  no_disponible: 'No se pudieron revisar los hoyos que llegaron tarde. Ya nos llegó el aviso del error.',
  sin_respuesta: 'Sin señal. Prueba de nuevo.',
} as const satisfies Record<MotivoDeError, string>

/** «Ese hoyo» → «El hoyo 8» / «Los hoyos 7 y 8» con el HINT de la RPC ("7,8"). */
function mensajeHoyoDado(hint: string | null | undefined): string {
  const hoyos = (hint ?? '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s))
  if (hoyos.length === 0) return MENSAJES.hoyo_dado
  const lista = hoyos.length === 1 ? hoyos[0] : `${hoyos.slice(0, -1).join(', ')} y ${hoyos[hoyos.length - 1]}`
  const sujeto = hoyos.length === 1 ? `El hoyo ${lista} ya se dio por ganado` : `Los hoyos ${lista} ya se dieron por ganados`
  return `${sujeto}. Descarta lo que llegó o corrige el hoyo en la tarjeta.`
}

function errorDe(error: Pick<PostgrestError, 'code' | 'details' | 'hint'>): { estado: 'error'; motivo: MotivoDeError; mensaje: string } {
  const motivo: MotivoDeError = CODIGOS_SESION_VENCIDA.has(error.code) ? 'sin_sesion'
    : error.code === CODIGO_FUNCION_INEXISTENTE ? 'no_disponible'
    : error.code === RONDA_ERRCODE.FINALIZED ? 'cerrada'
    : error.code === RONDA_ERRCODE.NOT_FOUND ? 'no_existe'
    : esRechazoSinSesion(error) ? 'sin_sesion'
    : error.code === RONDA_ERRCODE.FORBIDDEN
      ? (error.details === 'hoyo_concedido' ? 'hoyo_dado'
        : error.details === 'equipo_terminado' ? 'equipo_terminado'
        : error.details === 'ronda demo' ? 'demo'
        : 'sin_permiso')
    : 'sin_respuesta'
  const mensaje = motivo === 'hoyo_dado' ? mensajeHoyoDado(error.hint) : MENSAJES[motivo]
  return { estado: 'error', motivo, mensaje }
}

const golpesONull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * Arma la hoja de cada envío: por hoyo, lo que tiene la tarjeta ahora y lo que quedaría si se usa lo que llegó, con
 * todas las filas de la tarjeta del mismo tipo (jugadores o equipos) para que se lea el hoyo completo. Puro.
 */
export function enviosTardios(filas: readonly FilaRpc[], tarjetas: readonly TarjetaRpc[]): EnvioTardio[] {
  const porEnvio = new Map<string, FilaRpc[]>()
  for (const f of filas) {
    const clave = `${f.ronda_id}:${f.de_user_id}`
    const lista = porEnvio.get(clave)
    if (lista) lista.push(f)
    else porEnvio.set(clave, [f])
  }

  const envios: EnvioTardio[] = []
  for (const [clave, lista] of porEnvio) {
    const primera = lista[0]
    const tipos = new Set(lista.map(f => (f.equipo_id ? 'equipo' : 'jugador')))
    const llegoPorFila = new Map(lista.map(f => [`${f.equipo_id ?? f.jugador_id}:${f.hoyo}`, f.golpes]))
    const filasDeTarjeta = tarjetas.filter(t => t.ronda_id === primera.ronda_id && tipos.has(t.tipo))
    // Sin la tarjeta (no debería pasar: la RPC la trae), al menos las filas que llegaron.
    const filasAMostrar: Array<{ id: string; nombre: string; scores: Record<string, unknown> }> = filasDeTarjeta.length > 0
      ? filasDeTarjeta.map(t => ({ id: t.id, nombre: t.nombre ?? '', scores: t.scores ?? {} }))
      : [...new Map(lista.map(f => [f.equipo_id ?? f.jugador_id ?? '', {
          id: f.equipo_id ?? f.jugador_id ?? '', nombre: f.nombre ?? '', scores: {} as Record<string, unknown>,
        }])).values()]
    const actualPorFila = new Map(lista.map(f => [`${f.equipo_id ?? f.jugador_id}:${f.hoyo}`, f.golpes_actuales]))

    const hoyos = [...new Set(lista.map(f => f.hoyo))].sort((a, b) => a - b).map((hoyo): HoyoTardio => {
      const ahora = filasAMostrar.map(fila => {
        const k = `${fila.id}:${hoyo}`
        const golpes = actualPorFila.has(k) ? golpesONull(actualPorFila.get(k)) : golpesONull(fila.scores[String(hoyo)])
        return { nombre: fila.nombre, golpes, cambia: false }
      })
      const llego = filasAMostrar.map((fila, i) => {
        const k = `${fila.id}:${hoyo}`
        const golpes = llegoPorFila.has(k) ? golpesONull(llegoPorFila.get(k)) : ahora[i].golpes
        return { nombre: fila.nombre, golpes, cambia: golpes !== ahora[i].golpes }
      })
      return { hoyo, ahora, llego }
    })

    envios.push({
      clave,
      rondaId: primera.ronda_id,
      grupoId: primera.grupo_id,
      grupoNombre: primera.grupo_nombre ?? '',
      deUserId: primera.de_user_id,
      deNombre: primera.de_nombre,
      tarjetaEnCurso: primera.ronda_estado === 'en_curso',
      llegoAt: lista.reduce((max, f) => (f.llego_at > max ? f.llego_at : max), primera.llego_at),
      hoyos,
    })
  }
  return envios
}

/** «4», «–» (vacío) o «concede» (CONCEDE, dio el hoyo). */
export function textoDeGolpes(golpes: number | null): string {
  if (golpes == null) return '–'
  if (golpes === CONCEDE) return 'concede'
  return String(golpes)
}

/** Lee lo que llegó tarde a las tarjetas del torneo. Nunca lanza; todo error va a `captureError`. */
export async function leerGolpesTardios(
  supabase: Pick<SupabaseClient, 'rpc'>,
  tournamentId: string,
): Promise<LecturaDeTardios> {
  const meta = { tournamentId }
  let data: unknown
  let error: PostgrestError | null
  try {
    ;({ data, error } = await conTimeout(
      supabase.rpc('golpes_tardios_del_torneo', { p_tournament_id: tournamentId }),
      PLAZO_GOLPES_TARDIOS_MS,
    ))
  } catch (err) {
    void captureError(err, { context: 'organizador.golpes-tardios.leer', level: 'warning', meta })
    return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
  }
  if (error) {
    void captureError(new Error(`golpes_tardios_del_torneo: ${error.code} ${error.details ?? ''}`.trim()), {
      context: 'organizador.golpes-tardios.leer', level: error.code === CODIGO_FUNCION_INEXISTENTE ? 'error' : 'warning', meta,
    })
    return errorDe(error)
  }
  const d = (data ?? {}) as { filas?: unknown; tarjetas?: unknown }
  if (!Array.isArray(d.filas) || !Array.isArray(d.tarjetas)) {
    void captureError(new Error('golpes_tardios_del_torneo: respuesta desconocida'), { context: 'organizador.golpes-tardios.leer', meta })
    return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
  }
  return { estado: 'ok', envios: enviosTardios(d.filas as FilaRpc[], d.tarjetas as TarjetaRpc[]) }
}

/**
 * Usa (`usar` true) o descarta lo que un teléfono dejó en una tarjeta. Todo o nada: si un hoyo ya se dio por ganado o
 * el equipo terminó, no se aplica nada. Nunca lanza; todo error va a `captureError`.
 */
export async function resolverGolpesTardios(
  supabase: Pick<SupabaseClient, 'rpc'>,
  envio: Pick<EnvioTardio, 'rondaId' | 'deUserId'>,
  usar: boolean,
): Promise<ResultadoDeResolver> {
  const meta = { rondaId: envio.rondaId, usar }
  let data: unknown
  let error: PostgrestError | null
  try {
    ;({ data, error } = await conTimeout(
      supabase.rpc('resolver_golpes_tardios', { p_ronda_id: envio.rondaId, p_de_user_id: envio.deUserId, p_usar: usar }),
      PLAZO_GOLPES_TARDIOS_MS,
    ))
  } catch (err) {
    void captureError(err, { context: 'organizador.golpes-tardios.resolver', level: 'warning', meta })
    return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
  }
  if (error) {
    void captureError(new Error(`resolver_golpes_tardios: ${error.code} ${error.details ?? ''}`.trim()), {
      context: 'organizador.golpes-tardios.resolver', level: error.code === CODIGO_FUNCION_INEXISTENTE ? 'error' : 'warning', meta,
    })
    return errorDe(error)
  }
  const estado = (data as { estado?: string } | null)?.estado
  if (estado === 'usado' || estado === 'descartado' || estado === 'nada') return { estado: 'ok', accion: estado }
  void captureError(new Error('resolver_golpes_tardios: respuesta desconocida'), {
    context: 'organizador.golpes-tardios.resolver', meta: { ...meta, estado: estado ?? null },
  })
  return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
}
