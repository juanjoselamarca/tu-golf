// ─── Capa de datos — carga de una ronda libre para ANOTAR ───────────────────
//
// Lo que los dos scorers (`score/hooks/useRondaScoreData` y
// `score-grupo/hooks/useRondaGrupoData`) necesitan leer antes de mostrar el
// primer hoyo: la ronda con sus jugadores, el par / stroke index / yardaje de
// cada hoyo DE LA RONDA (no del catálogo) y el course handicap de cada jugador
// (el que puntúa y el que se muestra). Antes cada scorer tenía su copia de
// las tres cosas, y una sola de las copias contestaba bien en una cancha de
// 27 hoyos o en una vuelta de 9 sobre una cancha de 18.
//
// La vista en vivo (`ronda-libre.ts::loadRondaLibre`) sigue con su propia
// carga: necesita un SI normalizado y no yardajes, y trata distinto a los
// invitados sin índice. Unificarlas es un follow-up anotado en
// REORDENAMIENTO_TRACKING.

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  resolverHandicapDisplayDeRonda,
  type CourseData,
} from '@/golf/core/course-handicap'
import { parTotalEstandar } from '@/golf/core/round-score'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { isTeamFormat } from '@/golf/formats'
import { esFormatoSkins } from '@/golf/formats/skins/clave'
import { hoyosFueraDesdeLaBase, type HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { admiteJugadorSinIndice } from '@/golf/ronda-libre/validar-nueva-ronda'
import { teeDelJugador } from '@/golf/ronda-libre/tee-del-jugador'
import { getTeeYardageColumn } from '@/lib/ronda/helpers'
import { fetchHoyosDeLaRondaLibre } from './course-holes'
import { conPlazoCancelable } from '@/lib/red/con-timeout'
import { captureError } from '@/lib/error-tracking'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import { esFilaInexistente } from '@/lib/red/codigos-postgrest'
import { fetchEquiposConAnotador, courseHandicapsDeRonda } from './ronda-libre'
import { COLUMNA_SELLO_TARDIOS } from './anotador-de-tarjeta'
import type { LeerIndicesDePerfil } from './indices-de-perfil-lectura'
import { crearHcpAMostrar, loadRondaLibre, type HcpAMostrar } from './ronda-libre-live-api'
import type { HoleData, RondaLibre } from '@/types/ronda'
import { conJugadoresOrdenados } from '@/lib/ronda/orden-jugadores'
import { fetchHoyosDelHcpVisiblePorTarjeta, hoyosDelHcpVisibleDe, type HoyosDelHcpVisible } from '@/lib/data/tournaments/hcp-visible-de-las-tarjetas'
import type { Equipo } from '@/app/ronda-libre/[codigo]/types'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'

type Client = Pick<SupabaseClient, 'from'>

/**
 * Columnas que necesitan los scorers. Fuente única del SELECT de los dos. Las lee también `anon`: el scorer
 * individual anota sin sesión (#511), así que solo columnas del grant de anon (`ANON_COLUMN_SELECT`; lo vigila
 * `ronda-libre-scorer.test.ts`). Una columna fuera del grant hace fallar la lectura entera (42501) y el scorer queda
 * en "sin conexión" para siempre.
 */
export const COLUMNAS_RONDA_SCORER =
  'id, codigo, course_name, course_id, tees, holes, fecha, estado, modo_juego, formato_juego, admin_mode, admin_user_id, creador_id, hoyo_inicio, recorridos, es_demo, hcp_pct, drives_minimo, ronda_libre_jugadores(id, nombre, user_id, scores, handicap, handicap_de_inscripcion, tees)'

/**
 * La tarjeta de torneo con un anotador (migración 20261201100000): turno, anotadores anteriores y los grupos que la
 * apuntan (`soloLaAnotaSuAnotador`); `admin_mode` y `admin_user_id` ya vienen en `COLUMNAS_RONDA_SCORER`. Fuera del
 * grant de anon: solo con sesión (scorer de grupo). Las relee `leerAnotadorVigente`.
 */
export const COLUMNAS_DEL_ANOTADOR = 'anotador_turno, anotadores_previos, grupos_de_torneo:tournament_groups(id)'

/**
 * Más el orden del juego de una Timba (`reglas_juego`, fuera del grant de anon). Solo el scorer de grupo, que exige
 * sesión antes de leer la ronda (`sesionDelScorer`).
 * Y la X del skins (`fuera_del_hoyo`, migración 20261125100000) en un embebido aparte con alias (`jugadores_fuera`):
 * así el SELECT de jugadores que comparten los dos scorers no cambia, y fuera del skins nadie la lee
 * (`fueraDesdeLaRonda`).
 */
/** Con el sello de los tardíos usados (`COLUMNA_SELLO_TARDIOS`, migración 20261207100000): el scorer pinta y lo recuerda. */
export const COLUMNAS_RONDA_SCORER_CON_REGLAS =
  `${COLUMNAS_RONDA_SCORER}, reglas_juego, jugadores_fuera:ronda_libre_jugadores(id, fuera_del_hoyo), ${COLUMNAS_DEL_ANOTADOR}, ${COLUMNA_SELLO_TARDIOS}`

/**
 * `COLUMNAS_RONDA_SCORER_CON_REGLAS` sin el sello: respaldo si la base tiene el anotador pero no la migración del sello
 * (el anotador sigue andando; solo no se repinta por tardíos usados).
 */
export const COLUMNAS_RONDA_SCORER_SIN_SELLO = COLUMNAS_RONDA_SCORER_CON_REGLAS.replace(`, ${COLUMNA_SELLO_TARDIOS}`, '')

/** `COLUMNAS_RONDA_SCORER_SIN_SELLO` sin `COLUMNAS_DEL_ANOTADOR`: respaldo si la base no tiene la migración del anotador. */
export const COLUMNAS_RONDA_SCORER_SIN_ANOTADOR = COLUMNAS_RONDA_SCORER_SIN_SELLO.replace(`, ${COLUMNAS_DEL_ANOTADOR}`, '')

/**
 * Columna inexistente (42703, PGRST204) o relación embebida inexistente (PGRST200): lo que responde PostgREST si la
 * migración 20261201100000 no está aplicada.
 */
function esFaltaDeColumnaDelAnotador(code: string | undefined): boolean {
  return code === '42703' || code === 'PGRST204' || code === 'PGRST200'
}

/** Plazo para leer la ronda: con la base saturada PostgREST tardaba 20-80 s (caída 04-oct-2026). */
export const PLAZO_CARGA_SCORER_MS = 10_000

/**
 * Resultado de leer la ronda para anotar. `no_existe` SÓLO cuando PostgREST
 * confirma que no hay fila (PGRST116); cualquier otra falla (timeout, 5xx, red)
 * es `sin_conexion` y el scorer NUNCA debe tratarla como "la ronda no existe".
 * Caída del 04-oct-2026: un timeout devolvía `null` y los dos scorers mandaban
 * al marcador al dashboard en plena ronda.
 */
/** Cada cuánto reintentan los scorers hablar con el servidor cuando no responde. */
export const REINTENTO_CARGA_MS = 15_000
/** Lo que ven los dos scorers mientras el servidor no responde (reintentan solos). */
export const MENSAJE_SCORER_SIN_CONEXION =
  `Sin conexión con el servidor. La app reintenta sola cada ${REINTENTO_CARGA_MS / 1000} s…`

export type CargaRondaScorer =
  | { estado: 'ok'; ronda: RondaLibre }
  | { estado: 'no_existe' }
  | { estado: 'sin_conexion' }

export async function fetchRondaLibreParaScorer(
  supabase: Client,
  codigo: string,
  {
    conReglasDelJuego = false,
    signal,
  }: {
    conReglasDelJuego?: boolean
    /**
     * La del que llama (p. ej. la vuelta de lectura de una pantalla que se desmontó): abortada, la lectura se corta y
     * devuelve `sin_conexion`. Quien pasa señal mira `signal.aborted` después de leer y descarta el resultado; si no,
     * pintaría «sin conexión» desde una pantalla que ya se cerró.
     */
    signal?: AbortSignal
  } = {},
): Promise<CargaRondaScorer> {
  try {
    // Al vencer el plazo la lectura se cancela de verdad (no queda ocupando la conexión ni contesta tarde).
    const leerSolo = (columnas: string) => conPlazoCancelable(
      s => supabase
        .from('rondas_libres')
        .select(columnas)
        .eq('codigo', codigo)
        .abortSignal(s)
        .single(),
      PLAZO_CARGA_SCORER_MS,
      { signal },
    )
    // Siempre con la tabla de puntos de la tarjeta (`rondas_libres.stableford_points`, `tablaStablefordDeLaRonda`); una
    // base sin esa columna relee sin ella y la tarjeta puntúa con la oficial.
    const leer = (columnas: string) => leerConColumnaOpcional(leerSolo, columnas, 'stableford_points')
    let { data, error } = await leer(conReglasDelJuego ? COLUMNAS_RONDA_SCORER_CON_REGLAS : COLUMNAS_RONDA_SCORER)
    // La base todavía sin la migración del anotador (columna o relación inexistente): se relee sin esas columnas y el
    // scorer sigue como siempre (ronda libre, Timba, skins y torneos sin un anotador). Se reporta: la función queda
    // apagada hasta aplicar la migración, nunca en silencio.
    // Primero sin el sello de tardíos (migración 20261207100000); si aún falta, sin el anotador.
    if (conReglasDelJuego && !data && esFaltaDeColumnaDelAnotador(error?.code) && !signal?.aborted) {
      const codigoSinSello = error?.code
      ;({ data, error } = await leer(COLUMNAS_RONDA_SCORER_SIN_SELLO))
      if (!data && esFaltaDeColumnaDelAnotador(error?.code) && !signal?.aborted) {
        void captureError(new Error('Scorer sin las columnas del anotador (¿migración 20261201100000 sin aplicar?)'), {
          context: 'fetchRondaLibreParaScorer', level: 'warning', meta: { code: error?.code },
        })
        ;({ data, error } = await leer(COLUMNAS_RONDA_SCORER_SIN_ANOTADOR))
      } else if (data) {
        void captureError(new Error('Scorer sin el sello de tardíos (¿migración 20261207100000 sin aplicar?)'), {
          context: 'fetchRondaLibreParaScorer', level: 'warning', meta: { code: codigoSinSello },
        })
      }
    }
    // Orden estable de los jugadores: el embebido llega en orden físico, que cambia con cada guardado. En una Timba,
    // el del juego (`reglas_juego`, solo con `conReglasDelJuego`: el scorer de grupo), sin esperar a `GET /juego`.
    if (data) return { estado: 'ok', ronda: conJugadoresOrdenados(data as unknown as RondaLibre) }
    if (esFilaInexistente(error?.code)) return { estado: 'no_existe' }
    // Transitorio (`esCodigoTransitorio`: 57014, PGRST003…) o sin `code` (red): releer lo arregla. Un código
    // permanente (42501, 42703) también cae acá a propósito: el scorer reintenta y nunca saca al marcador de su ronda.
    return { estado: 'sin_conexion' }
  } catch {
    return { estado: 'sin_conexion' }
  }
}

export interface HoyosDelScorer {
  parMap: Record<number, number>
  holeDataMap: Record<number, HoleData>
  /** Par total de la ronda (suma del catálogo; el estándar 36/72 si no hay dato). */
  finalParTotal: number
}

/**
 * Par 4 / SI = número de hoyo / sin yardaje: lo que muestra el scorer sin catálogo.
 * Sobre los hoyos QUE SE JUEGAN (`hoyosDeLaRonda`): una cancha escrita a mano jugada
 * en la vuelta son los hoyos 10-18; armar 1-9 dejaba el neto sin golpes.
 */
export function hoyosPorDefecto(holes: number, hoyoInicio?: number | null): HoyosDelScorer {
  const parMap: Record<number, number> = {}
  const holeDataMap: Record<number, HoleData> = {}
  for (const i of hoyosDeLaRonda(hoyoInicio, holes)) {
    parMap[i] = 4
    holeDataMap[i] = { numero: i, par: 4, stroke_index: i, yardaje: null }
  }
  return { parMap, holeDataMap, finalParTotal: parTotalEstandar(holes) }
}

/**
 * Par, stroke index y yardajes de cada hoyo DE LA RONDA.
 *
 * Fuente única `fetchHoyosDeLaRondaLibre`: ya viene en el orden en que se juegan
 * los recorridos elegidos y renumerada (en un complejo de 27 hoyos el par
 * cuelga de los recorridos hijos). Una cancha de 9 en una ronda de 18 se
 * recorre dos veces (`hoyosDeLaVuelta`): los hoyos 10-18 son los 1-9 otra
 * vez, y de qué hoyo del catálogo salió cada uno lo dice `origen` (así el
 * yardaje sale del hoyo correcto también en una cancha 27h). Sólo se exponen
 * yardajes auditados (`yardaje_verificado_at`). Sin catálogo → defaults.
 */
export async function cargarHoyosDelScorer(
  supabase: Client,
  ronda: Pick<RondaLibre, 'id' | 'course_id' | 'recorridos' | 'holes' | 'tees' | 'hoyo_inicio' | 'formato_juego' | 'modo_juego'>,
): Promise<HoyosDelScorer> {
  const defaults = hoyosPorDefecto(ronda.holes, ronda.hoyo_inicio)
  if (!ronda.course_id) return defaults

  const holes = await fetchHoyosDeLaRondaLibre(supabase, {
    id: ronda.id,
    course_id: ronda.course_id,
    recorridos: ronda.recorridos as string[] | null,
    formato_juego: ronda.formato_juego,
    modo_juego: ronda.modo_juego,
  })
  if (holes.length === 0) return defaults

  const teeCol = getTeeYardageColumn(teeDelJugador(null, ronda))
  const base = holes.map((h) => ({
    numero: h.numero,
    par: h.par,
    stroke_index: h.stroke_index as number,
    yardaje: (h as Record<string, unknown>).yardaje_verificado_at && teeCol
      ? ((h as Record<string, unknown>)[teeCol] as number | null) ?? null
      : null,
    yardajes: (h as Record<string, unknown>).yardaje_verificado_at ? {
      negras: (h as Record<string, unknown>).yardaje_negras as number | null ?? null,
      azul: (h as Record<string, unknown>).yardaje_azul as number | null ?? null,
      blanco: (h as Record<string, unknown>).yardaje_blanco as number | null ?? null,
      rojo: (h as Record<string, unknown>).yardaje_rojo as number | null ?? null,
    } : undefined,
  }))
  const porNumero = new Map(base.map((h) => [h.numero, h]))
  const parMap: Record<number, number> = {}
  const holeDataMap: Record<number, HoleData> = {}
  hoyosDeLaVuelta(base, ronda.holes).forEach((h) => {
    const origen = h.origen != null ? porNumero.get(h.origen) ?? null : null
    parMap[h.numero] = h.par
    holeDataMap[h.numero] = {
      numero: h.numero,
      par: h.par,
      stroke_index: h.stroke_index,
      yardaje: origen?.yardaje ?? null,
      yardajes: origen?.yardajes,
    }
  })
  return { parMap, holeDataMap, finalParTotal: Object.values(parMap).reduce((a, b) => a + b, 0) }
}

export interface HandicapsDelScorer {
  /** Handicap que PUNTÚA (en una vuelta de 9, la mitad — WHS; con el % de la ronda — `hcp_pct`). */
  hcpMap: Record<string, number>
  /** Course handicap que se MUESTRA: en escala de 18 hoyos; en una copa de 9, el de los 9 que se juegan (`fetchHoyosDelHcpVisiblePorTarjeta`). */
  /** Sin entrada = el jugador no tiene índice: no hay HCP que mostrar. */
  displayMap: Record<string, number>
  /** Jugadores sin índice declarado o legible (juegan con 0): no se muestra su HCP. */
  sinIndice: Set<string>
  /** HCP a MOSTRAR por jugador (fuente única `crearHcpAMostrar`): número, `SIN_INDICE` o `null` (no se muestra). */
  hcpAMostrar: HcpAMostrar
  /**
   * `false` si no se pudo leer la escala del HCP visible (`fetchHoyosDelHcpVisiblePorTarjeta`): el scorer sigue con la
   * de 18 y la relee (score-grupo en su refresco de fondo; el individual con su propio reintento).
   */
  escalaDelHcpLeida: boolean
  /**
   * La escala no se leyó por señal (red caída o base que no contestó a tiempo: `LecturaFallidaError.deSenal`), así
   * que releerla puede funcionar. Con una falla permanente (permisos, consulta mal armada) es `false`: releer repite
   * el error y el scorer se queda con la de 18.
   */
  escalaReintentable: boolean
}

/**
 * Esperas entre relecturas de la escala del HCP visible en el scorer individual (15, 30 y 60 s, y dos más de 60):
 * cinco intentos y para. Pasado eso el HCP queda a 18 y la falla ya está reportada.
 */
export const ESPERAS_RELECTURA_ESCALA_MS: readonly number[] = [15_000, 30_000, 60_000, 60_000, 60_000]

/** Espera antes de la relectura número `intento` (desde 0); `null` = no se relee más. */
export function esperaParaReleerLaEscala(intento: number): number | null {
  return ESPERAS_RELECTURA_ESCALA_MS[intento] ?? null
}

/**
 * FUENTE ÚNICA — hándicap con que PUNTÚA cada jugador en el scorer, a partir del course handicap de la ronda.
 * Neto individual: sin índice se juega solo en gross (Juanjo, 28-dic-2026), o sea con 0 golpes. El hándicap de cancha
 * de «índice 0» no es 0 donde el rating difiere del par, y movía los golpes propios, los del rival y los del grupo.
 * Match play y equipos quedan como estaban: solo puede ser una ronda ya iniciada.
 */
function hcpQuePuntuaEnElScorer(
  ronda: Pick<RondaLibre, 'modo_juego' | 'formato_juego' | 'ronda_libre_jugadores'>,
  courseHcpMap: Readonly<Record<string, number>>,
  sinIndice: ReadonlySet<string>,
): Record<string, number> {
  const sinIndiceVaConCero = ronda.modo_juego === 'neto' && admiteJugadorSinIndice(ronda.formato_juego)
  const hcpMap: Record<string, number> = {}
  for (const j of ronda.ronda_libre_jugadores) hcpMap[j.id] = sinIndiceVaConCero && sinIndice.has(j.id) ? 0 : courseHcpMap[j.id]
  return hcpMap
}

/**
 * Índice → course handicap (WHS) con el tee de cada jugador. El índice sale
 * de la ronda si el jugador lo fijó; si no, del perfil; un invitado sin nada
 * juega con 0. Las lecturas de perfil y de cancha van en paralelo (sin N+1,
 * post-mortem 30-ago); la resolución del handicap a mostrar es secuencial
 * porque comparte un cache por tee entre awaits.
 */
export async function resolverHandicapsDelScorer(
  supabase: SupabaseClient,
  ronda: Pick<RondaLibre, 'id' | 'course_id' | 'recorridos' | 'holes' | 'hoyo_inicio' | 'tees' | 'hcp_pct' | 'ronda_libre_jugadores' | 'formato_juego' | 'modo_juego'>,
  finalParTotal: number,
  /** Lector de índices (contrato de `courseHandicapsDeRonda`): sin sesión, `null`. */
  leerIndices: LeerIndicesDePerfil | null,
): Promise<HandicapsDelScorer> {
  // Índice y course handicap de scoring: fuente única `courseHandicapsDeRonda`
  // (la misma de la vista en vivo y del GWI). Antes el scorer tenía su propia copia.
  // En paralelo, la escala del HCP visible (copa de 9 hoyos: el de los 9 que se juegan; si no, 18).
  // Si esa lectura falla, el scorer no se queda sin abrir: sigue con 18 y lo avisa (`escalaDelHcpLeida`) para releerla.
  let escalaDelHcpLeida = true
  let escalaReintentable = false
  const [{ courseHcpMap, indexByJugador, courseDataByTee, sinIndice }, escalas] = await Promise.all([
    // Toda fila con hándicap puntúa con él, con o sin sesión (el inscrito, con el índice de su inscripción); así el
    // scorer anota el mismo neto que la vista pública (#1037). Sin `lanzarSiFalla`: el scorer degrada.
    courseHandicapsDeRonda(supabase, ronda, finalParTotal, leerIndices),
    fetchHoyosDelHcpVisiblePorTarjeta(supabase, [ronda], { lanzarSiFalla: true }).catch((e: unknown) => {
      if (!(e instanceof LecturaFallidaError)) throw e
      escalaDelHcpLeida = false
      escalaReintentable = e.deSenal
      void captureError(e, { context: 'data.resolverHandicapsDelScorer.escala', level: 'warning', meta: { rondaId: ronda.id } })
      return new Map<string, HoyosDelHcpVisible>()
    }),
  ])
  const hoyosDelHcpVisible = hoyosDelHcpVisibleDe(escalas, ronda.id)
  const jugadoresConIndice = ronda.ronda_libre_jugadores.map(j => ({ ...j, index: indexByJugador[j.id], playerTee: teeDelJugador(j, ronda) }))

  const hcpMap = hcpQuePuntuaEnElScorer(ronda, courseHcpMap, sinIndice)
  const displayMap: Record<string, number> = {}
  const courseDataFullByTee = new Map<string, CourseData | null>()
  for (const j of jugadoresConIndice) {
    const courseData9h = courseDataByTee[j.playerTee] ?? null
    if (sinIndice.has(j.id)) continue
    displayMap[j.id] = await resolverHandicapDisplayDeRonda(
      j.index,
      courseData9h,
      {
        courseId: ronda.course_id ?? null,
        tee: j.playerTee,
        finalParTotal,
        tieneRecorridos: !!(ronda.recorridos as string[] | null)?.length,
        hoyosDelHcpVisible,
      },
      courseDataFullByTee,
    )
  }
  // El HCP se pinta para todo visor, como en la vista pública (decisión 28-dic); sin sesión, «no se sabe» solo de
  // quien tiene el índice en su perfil (`crearHcpAMostrar`).
  const hcpAMostrar = crearHcpAMostrar(ronda.ronda_libre_jugadores, displayMap, [...sinIndice], leerIndices ? 'todos' : new Set())
  return { hcpMap, displayMap, sinIndice, hcpAMostrar, escalaDelHcpLeida, escalaReintentable }
}

/**
 * Lo que el scorer sin sesión obtiene de la vista pública (`handicapsPublicosDelScorer`). `null`: todavía no se
 * puede (sin señal, 503, el servidor tampoco pudo armar el neto): bruto con aviso y se relee. `NoCoincide`: la
 * respuesta es de otra versión de la ronda que la que tiene este teléfono (una de las dos está vieja): también bruto;
 * quien relee vuelve a leer la ronda y compara con ella la misma respuesta (`respuesta`), sin pedir `/live` de nuevo.
 */
export type NoCoincide = { noCoincide: true; respuesta: Awaited<ReturnType<typeof loadRondaLibre>> }
export type HandicapsPublicosDelScorer = { hcpMap: Record<string, number>; hcpAMostrar: HcpAMostrar } | NoCoincide | null

export function esNoCoincide(pub: HandicapsPublicosDelScorer): pub is NoCoincide {
  return pub != null && 'noCoincide' in pub
}

/** Lo que entra al hándicap que puntúa (`courseHandicapsDeRonda`), de la ronda y de cada fila. */
type InsumosDelHandicap = Pick<RondaLibre, 'course_id' | 'tees' | 'holes' | 'hoyo_inicio' | 'recorridos' | 'hcp_pct' | 'modo_juego' | 'formato_juego'> & {
  ronda_libre_jugadores: ReadonlyArray<Pick<RondaLibre['ronda_libre_jugadores'][number], 'id' | 'user_id' | 'handicap' | 'handicap_de_inscripcion' | 'tees'>>
}

/** Huella de los insumos del hándicap: mismos jugadores (en cualquier orden) con los mismos datos. */
function huellaDelHandicap(r: InsumosDelHandicap): string {
  const filas = [...r.ronda_libre_jugadores]
    .map(j => [j.id, j.user_id ?? null, j.handicap ?? null, !!j.handicap_de_inscripcion, j.tees ?? null])
    .sort((x, y) => String(x[0]).localeCompare(String(y[0])))
  return JSON.stringify([r.course_id ?? null, r.tees ?? null, r.holes, r.hoyo_inicio ?? null, r.recorridos ?? null,
    r.hcp_pct ?? null, r.modo_juego ?? null, r.formato_juego ?? null, filas])
}

/**
 * Lo que arma la tarjeta del scorer (hoyos, par, SI, quiénes juegan y desde qué tee). Si cambia con el scorer abierto,
 * no basta con tomar los hándicaps nuevos: hay que volver a cargar la tarjeta (Fable PR2 v3 P2-1).
 */
function huellaDeLaTarjeta(r: InsumosDelHandicap): string {
  const filas = r.ronda_libre_jugadores.map(j => [j.id, j.tees ?? null]).sort((x, y) => String(x[0]).localeCompare(String(y[0])))
  return JSON.stringify([r.course_id ?? null, r.tees ?? null, r.holes, r.hoyo_inicio ?? null, r.recorridos ?? null,
    r.modo_juego ?? null, r.formato_juego ?? null, filas])
}

/** ¿Las dos versiones de la ronda arman la misma tarjeta? (solo difieren, a lo más, en hándicaps, % o cuentas). */
export function mismaTarjeta(a: InsumosDelHandicap, b: InsumosDelHandicap): boolean {
  return huellaDeLaTarjeta(a) === huellaDeLaTarjeta(b)
}

/** ¿La respuesta pública se armó con los mismos insumos del hándicap que la ronda que leyó este teléfono? */
export function mismosInsumosDelHandicap(local: InsumosDelHandicap, publica: InsumosDelHandicap): boolean {
  return huellaDelHandicap(local) === huellaDelHandicap(publica)
}

/**
 * Scorer SIN sesión de una ronda neto con jugadores cuyo índice vive en su perfil (`faltaIndiceDePerfil`): este
 * teléfono no puede leer `profiles`, pero la respuesta pública `/live` sí lo leyó en el servidor (`indicesDePerfil`,
 * decisión 28-dic: el espectador ve todo). De ella se toman los derivados (lo que puntúa, el HCP de la columna y quién
 * no tiene índice), nunca el índice; así el scorer anota el mismo neto que ve cualquier visor.
 * Sin neto en la respuesta (`vista.soloBruto`: el servidor no lo pudo armar, o una respuesta de un deploy anterior aún
 * en el CDN): `null`, nunca 0 golpes. Tampoco se toma una respuesta armada con otros insumos que la ronda que este
 * teléfono acaba de leer (`mismosInsumosDelHandicap`): el CDN la guarda hasta ~40 s y el creador pudo corregir un
 * hándicap, un tee o el % en el tee del 1. Devuelve `NoCoincide` y quien relee vuelve a leer también la ronda (la vieja
 * puede ser la de este teléfono) hasta que coincidan (Fable PR2 P1 y v2).
 */
export async function handicapsPublicosDelScorer(
  ronda: InsumosDelHandicap & Pick<RondaLibre, 'codigo' | 'modo_juego' | 'formato_juego' | 'ronda_libre_jugadores'>,
  cargar: typeof loadRondaLibre = loadRondaLibre,
): Promise<HandicapsPublicosDelScorer> {
  const res = await cargar(ronda.codigo)
  if (res.status !== 'ok' || res.vista?.soloBruto) return null
  if (!mismosInsumosDelHandicap(ronda, res.ronda)) return { noCoincide: true, respuesta: res }
  return {
    hcpMap: hcpQuePuntuaEnElScorer(ronda, res.courseHcpMap, new Set(res.sinIndice)),
    // `/live` leyó el perfil de todos: quien sigue en `sinIndice` no tiene índice.
    hcpAMostrar: crearHcpAMostrar(ronda.ronda_libre_jugadores, res.displayHcpMap, res.sinIndice, 'todos'),
  }
}

/**
 * Equipo tal como lo anota el scorer de grupo: miembros en orden + sus nombres, y quién lo anota (un celular por
 * equipo, `@/golf/ronda-libre/anotador-de-equipo`). `anotador_*` falta en una copia local de antes de leerlos.
 */
export interface EquipoDelScorer extends Equipo {
  jugadorNombres: string[]
  anotador_user_id?: string | null
  anotador_nombre?: string | null
  /** «Terminar mi equipo»: cuándo cerró su tarjeta (NULL = sigue jugando). */
  terminado_at?: string | null
}

/**
 * Equipos de la ronda (sólo formatos por equipo; `[]` en el resto), con quién anota cada uno. Fuente
 * única `fetchEquiposConAnotador` (la query de `fetchEquiposDeRondas`; el scorer exige sesión, así que puede leer
 * las columnas del anotador); acá sólo se resuelven los nombres de los miembros.
 * Un error de lectura se LANZA y la carga termina en `sin_conexion`: con `[]` el
 * scorer creía que la ronda no tiene equipos y Finalizar decía "Tarjeta completa".
 */
export async function fetchEquiposDelScorer(
  supabase: Client,
  ronda: Pick<RondaLibre, 'id' | 'formato_juego' | 'ronda_libre_jugadores'>,
): Promise<EquipoDelScorer[]> {
  if (!isTeamFormat(ronda.formato_juego)) return []
  const equipos = await fetchEquiposConAnotador(supabase, ronda.id)
  return equipos.map(e => ({
    ...e,
    jugadorNombres: e.jugadorIds.map(id => ronda.ronda_libre_jugadores.find(j => j.id === id)?.nombre || '?'),
  }))
}

/**
 * Skins: los hoyos con X de cada tarjeta, solo los de la ronda (`hoyosFueraDesdeLaBase`). Fuera de un skins, vacío: un
 * hoyo con X ahí es «sin golpes» (solo un UPDATE directo podría dejarla; la RPC la rechaza).
 */
export function fueraDesdeLaRonda(
  ronda: Pick<RondaLibre, 'formato_juego' | 'holes' | 'hoyo_inicio' | 'jugadores_fuera'>,
): Record<string, HoyosFuera> {
  if (!esFormatoSkins(ronda.formato_juego)) return {}
  const orden = hoyosDeLaRonda(ronda.hoyo_inicio ?? 1, ronda.holes)
  return Object.fromEntries((ronda.jugadores_fuera ?? []).map(j => [j.id, hoyosFueraDesdeLaBase(j.fuera_del_hoyo, orden)]))
}

/** Las tarjetas de la BD como estado del scorer (claves numéricas), por jugador. */
export function tarjetasDesdeLaRonda(ronda: Pick<RondaLibre, 'ronda_libre_jugadores'>): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = {}
  for (const j of ronda.ronda_libre_jugadores) {
    const db: Record<number, number> = {}
    if (j.scores) for (const [k, v] of Object.entries(j.scores)) db[parseInt(k)] = v as number
    out[j.id] = db
  }
  return out
}
