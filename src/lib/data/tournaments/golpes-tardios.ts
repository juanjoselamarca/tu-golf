// ─── Capa de datos — hoyos que llegaron tarde (anotador desactivado) ─────────────────────────────────────────────
//
// Únicas llamadas del cliente a `golpes_tardios_del_torneo(p_tournament_id)` y
// `resolver_golpes_tardios(p_ronda_id, p_de_user_id, p_vistos, p_usar)` (migración 20261207100000_golpes_tardios_del_torneo;
// contrato: scripts/ci/pruebas-sql/golpes-tardios.sql). Cuando el organizador cambia el anotador de un grupo en plena
// ronda, lo que anota el teléfono desactivado queda aparte; acá el organizador lo ve y decide: usarlo o descartarlo.
// Se resuelve SOLO lo que la hoja mostró (`vistos`): lo que llegue mientras tanto queda para la próxima. Un hoyo ya dado
// (CONCEDE) no se reabre: la RPC lo omite, lo informa en `omitidos` y queda pendiente para descartarlo.
// Usado lo que llegó, se avisa a quienes siguen la tarjeta (el mismo push que un guardado de golpes).
//
// Errores de la RPC → resultado con el copy para el usuario (la pantalla no interpreta códigos SQL):
//   P0001 la tarjeta/torneo no existe · P0002 la tarjeta ya se cerró (solo se puede descartar) · P0003 sin sesión,
//   no es el organizador, tarjeta demo o equipo terminado ('equipo_terminado') · P0004 pedido inválido (un bug, no
//   falta de señal). Fuera de la RPC: 42501 / PGRST301 / PGRST303 = sesión vencida · PGRST202 = la función no existe
//   (migración sin aplicar: la lectura responde «no disponible» y el panel sigue sin el aviso).

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { RONDA_ERRCODE, esRechazoSinSesion } from '@/lib/data/ronda-libre-cierre'
import { captureError } from '@/lib/error-tracking'
import { CONCEDE } from '@/golf/formats/match-play'
import { nombresDeCelda } from '@/golf/ronda-libre/tabla-del-juego'
import { triggerRoundUpdatePush } from '@/lib/round-notifications'

/** Plazo de las RPC: el organizador puede estar en la cancha, con señal de cancha. */
const PLAZO_GOLPES_TARDIOS_MS = 12_000

const CODIGOS_SESION_VENCIDA: ReadonlySet<string> = new Set(['42501', 'PGRST301', 'PGRST303'])
const CODIGO_FUNCION_INEXISTENTE = 'PGRST202'

// ── Forma que devuelve la RPC de lectura ─────────────────────────────────────────────────────────────────────────

interface FilaRpc {
  id: string
  grupo_id: string
  grupo_nombre: string | null
  ronda_id: string
  codigo: string
  ronda_estado: string | null
  jugador_id: string | null
  equipo_id: string | null
  nombre: string | null
  hoyo: number
  golpes: number
  /** El valor crudo de la tarjeta en ese hoyo (lo que la hoja muestra en «Ahora»); null = vacío. */
  golpes_actuales: unknown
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
  /** Corto, para la celda (`nombresDeCelda`). */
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

/** Un golpe tardío que la hoja mostró y lo que la tarjeta tenía en «Ahora» (crudo, como vino; null = vacío). */
export interface VistoTardio {
  id: string
  actual: unknown
}

/** Todo lo que un teléfono desactivado dejó en una tarjeta: se usa o se descarta junto. */
export interface EnvioTardio {
  /** `${rondaId}:${deUserId}`. */
  clave: string
  /**
   * Los golpes tardíos que la hoja muestra, con lo que la tarjeta tenía al leer: se resuelven estos y no otros, y
   * «Usar» no pisa un hoyo cuyo valor cambió desde entonces (vuelve en `cambiados`).
   */
  vistos: VistoTardio[]
  rondaId: string
  /** Código de la tarjeta (para avisar a quienes la siguen). */
  codigo: string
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
  | {
      estado: 'ok'
      accion: 'usado' | 'descartado' | 'nada'
      /** Hoyos ya dados que no se usaron (quedan pendientes, para descartarlos). */
      omitidos: number[]
      /** Hoyos que cambiaron en la tarjeta con la hoja abierta: no se usaron (quedan pendientes, releídos). */
      cambiados: number[]
      /** Copy si hubo omitidos o cambiados; null si se resolvió todo. */
      aviso: string | null
    }
  | { estado: 'error'; motivo: MotivoDeError; mensaje: string }

export type MotivoDeError =
  | 'cerrada' | 'equipo_terminado' | 'demo' | 'sin_permiso' | 'sin_sesion' | 'no_existe' | 'invalido'
  | 'no_disponible' | 'sin_respuesta'

const MENSAJES = {
  cerrada: 'Esta tarjeta ya se cerró: solo puedes descartar lo que llegó.',
  equipo_terminado: 'Ese equipo ya terminó su tarjeta. Descarta lo que llegó o reabre el equipo.',
  demo: 'Es una tarjeta de demo.',
  sin_permiso: 'Solo el organizador resuelve los hoyos que llegaron tarde.',
  sin_sesion: 'Tu sesión venció. Inicia sesión y vuelve a intentarlo.',
  no_existe: 'Esa tarjeta ya no está en el torneo.',
  invalido: 'No se pudo resolver. Cierra y vuelve a abrir los hoyos que llegaron tarde. Ya nos llegó el aviso del error.',
  no_disponible: 'No se pudieron revisar los hoyos que llegaron tarde. Ya nos llegó el aviso del error.',
  sin_respuesta: 'Sin señal. Prueba de nuevo.',
} as const satisfies Record<MotivoDeError, string>

/** Lo que no se usó por estar dado: «El hoyo 8 ya se dio por ganado: no se usó…» / «Los hoyos 8 y 11 …». */
export function avisoDeHoyosDados(hoyos: readonly number[]): string | null {
  if (hoyos.length === 0) return null
  if (hoyos.length === 1) return `El hoyo ${hoyos[0]} ya se dio por ganado: no se usó. Descártalo o corrige el hoyo en la tarjeta.`
  const lista = `${hoyos.slice(0, -1).join(', ')} y ${hoyos[hoyos.length - 1]}`
  return `Los hoyos ${lista} ya se dieron por ganados: no se usaron. Descártalos o corrige los hoyos en la tarjeta.`
}

/** Lo que no se usó porque cambió en la tarjeta: «El hoyo 7 cambió en la tarjeta: revísalo.» */
export function avisoDeHoyosCambiados(hoyos: readonly number[]): string | null {
  if (hoyos.length === 0) return null
  if (hoyos.length === 1) return `El hoyo ${hoyos[0]} cambió en la tarjeta: revísalo.`
  const lista = `${hoyos.slice(0, -1).join(', ')} y ${hoyos[hoyos.length - 1]}`
  return `Los hoyos ${lista} cambiaron en la tarjeta: revísalos.`
}

const hoyosDe = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((h): h is number => typeof h === 'number' && Number.isInteger(h)) : []

function errorDe(error: Pick<PostgrestError, 'code' | 'details'>): { estado: 'error'; motivo: MotivoDeError; mensaje: string } {
  const motivo: MotivoDeError = CODIGOS_SESION_VENCIDA.has(error.code) ? 'sin_sesion'
    : error.code === CODIGO_FUNCION_INEXISTENTE ? 'no_disponible'
    : error.code === RONDA_ERRCODE.FINALIZED ? 'cerrada'
    : error.code === RONDA_ERRCODE.NOT_FOUND ? 'no_existe'
    : error.code === RONDA_ERRCODE.INVALID_DELTA ? 'invalido'
    : esRechazoSinSesion(error) ? 'sin_sesion'
    : error.code === RONDA_ERRCODE.FORBIDDEN
      ? (error.details === 'equipo_terminado' ? 'equipo_terminado'
        : error.details === 'ronda demo' ? 'demo'
        : 'sin_permiso')
    : 'sin_respuesta'
  return { estado: 'error', motivo, mensaje: MENSAJES[motivo] }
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
    const filasCompletas: Array<{ id: string; nombre: string; scores: Record<string, unknown> }> = filasDeTarjeta.length > 0
      ? filasDeTarjeta.map(t => ({ id: t.id, nombre: t.nombre ?? '', scores: t.scores ?? {} }))
      : [...new Map(lista.map(f => [f.equipo_id ?? f.jugador_id ?? '', {
          id: f.equipo_id ?? f.jugador_id ?? '', nombre: f.nombre ?? '', scores: {} as Record<string, unknown>,
        }])).values()]
    // Nombres cortos de celda (la misma fuente que la tira del juego): la hoja se lee a 360 px.
    const cortos = nombresDeCelda(filasCompletas.map(fila => fila.nombre))
    const filasAMostrar = filasCompletas.map((fila, i) => ({ ...fila, nombre: cortos[i] }))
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
      vistos: lista.map(f => ({ id: f.id, actual: f.golpes_actuales ?? null })),
      rondaId: primera.ronda_id,
      codigo: primera.codigo,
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
 * Usa (`usar` true) o descarta lo que la hoja mostró (`envio.vistos`). Un hoyo ya dado no se usa: vuelve en `omitidos`
 * con su `aviso` y queda pendiente. Un hoyo que cambió en la tarjeta desde que la hoja lo leyó tampoco: vuelve en
 * `cambiados` (la hoja relee y avisa). Equipo terminado: no se aplica nada. Usado algo, avisa a quienes siguen la
 * tarjeta. Nunca lanza; todo error va a `captureError`.
 */
export async function resolverGolpesTardios(
  supabase: Pick<SupabaseClient, 'rpc'>,
  envio: Pick<EnvioTardio, 'rondaId' | 'deUserId' | 'vistos' | 'codigo'>,
  usar: boolean,
): Promise<ResultadoDeResolver> {
  const meta = { rondaId: envio.rondaId, usar }
  let data: unknown
  let error: PostgrestError | null
  try {
    ;({ data, error } = await conTimeout(
      supabase.rpc('resolver_golpes_tardios', {
        p_ronda_id: envio.rondaId, p_de_user_id: envio.deUserId, p_vistos: envio.vistos, p_usar: usar,
      }),
      PLAZO_GOLPES_TARDIOS_MS,
    ))
  } catch (err) {
    void captureError(err, { context: 'organizador.golpes-tardios.resolver', level: 'warning', meta })
    return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
  }
  if (error) {
    void captureError(new Error(`resolver_golpes_tardios: ${error.code} ${error.details ?? ''}`.trim()), {
      context: 'organizador.golpes-tardios.resolver', level: error.code === CODIGO_FUNCION_INEXISTENTE || error.code === RONDA_ERRCODE.INVALID_DELTA ? 'error' : 'warning', meta,
    })
    return errorDe(error)
  }
  const d = (data ?? {}) as { estado?: string; filas?: unknown; omitidos?: unknown; cambiados?: unknown }
  const estado = d.estado
  if (estado === 'usado' || estado === 'descartado' || estado === 'nada') {
    const omitidos = hoyosDe(d.omitidos)
    const cambiados = hoyosDe(d.cambiados)
    if (estado === 'usado' && typeof d.filas === 'number' && d.filas > 0) triggerRoundUpdatePush(envio.codigo)
    const avisos = [avisoDeHoyosDados(omitidos), avisoDeHoyosCambiados(cambiados)].filter((a): a is string => a !== null)
    return { estado: 'ok', accion: estado, omitidos, cambiados, aviso: avisos.length > 0 ? avisos.join(' ') : null }
  }
  void captureError(new Error('resolver_golpes_tardios: respuesta desconocida'), {
    context: 'organizador.golpes-tardios.resolver', meta: { ...meta, estado: estado ?? null },
  })
  return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
}
