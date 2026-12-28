// ─── Capa de datos — vista live de ronda-libre ([codigo]/page.tsx) ──────────
// Arma, en el SERVIDOR, todo lo que muestra la vista pública: la ronda + cancha
// + course handicap + equipos. El navegador ya no lee Supabase directo: pide el
// resultado a `/api/ronda-libre/[codigo]/live` (cacheable en el CDN), que llama a
// `cargarRondaLibreEnVivo` (reemplazo de Supabase Realtime, incidente 04-oct-2026).
//
// El índice de los jugadores se resuelve con un único query batch
// `.in('id', userIds)` en vez de un query por jugador (sin N+1).

import { indiceVieneDelPerfil, type FilaIndice } from '@/golf/ronda-libre/permisos'
import { parTotalEstandar } from '@/golf/core/round-score'
import { resolverCourseHandicap, resolverHandicapDisplayDeRonda, resolverCourseData, type CourseData } from '@/golf/core/course-handicap'
import { fetchHoyosDelHcpVisiblePorTarjeta, hoyosDelHcpVisibleDe } from '@/lib/data/tournaments/hcp-visible-de-las-tarjetas'
import { hcpPctDeRonda, resolverHandicapDeJuego } from '@/golf/core/playing-handicap'
import { normalizeStrokeIndexMap } from '@/golf/core/stroke-index'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { fetchHoyosDeLaRondaLibre } from './course-holes'
import type { CourseHole, RondaLibre } from '@/types/ronda'
import { conJugadoresOrdenados } from '@/lib/ronda/orden-jugadores'
import type { Equipo, LoadRondaResult, MotivoNetoPublicoSinLeer } from '@/app/ronda-libre/[codigo]/types'
import { isTeamFormat } from '@/golf/formats'
import { rondaConFormaDeCopa } from '@/golf/leaderboard/neto-en-vivo'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { fetchTorneoParaNetoDeLaRonda } from './tournaments/tarjetas-que-anoto'
import { esFormatoSkins } from '@/golf/formats/skins/clave'
import { jugadoresDeDrive, leerDrives } from '@/golf/formats/drives-scramble'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import type { HoyosDelHcpVisible } from '@/lib/data/tournaments/hcp-visible-de-las-tarjetas'
import { esFilaInexistente } from '@/lib/red/codigos-postgrest'
import { teeDelJugador } from '@/golf/ronda-libre/tee-del-jugador'
import type { LeerIndicesDePerfil } from './indices-de-perfil-lectura'
import { leerHandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'

/**
 * Equipos de rondas libres (ronda_equipos + sus jugadores en orden). Fuente
 * única: la vista en vivo, el push a seguidores y cualquier board de equipos
 * leen de acá — nunca una segunda query a ronda_equipos.
 * Varias rondas van en una sola query (el feed /en-vivo lista hasta 50 y en un
 * día de torneo varias son scramble: sin esto, N+1 en un endpoint público).
 * Devuelve ronda_id → equipos en orden de creación; una ronda sin equipos no
 * aparece en el mapa. Un error de PostgREST se LANZA: un mapa vacío por error
 * publicaría todos los scramble del feed como "Thru 0", y un resultado final
 * sin puntajes a los seguidores, sin que nadie se entere.
 */
export async function fetchEquiposDeRondas(
  supabase: Pick<SupabaseClient, 'from'>,
  rondaIds: readonly string[],
): Promise<Map<string, Equipo[]>> {
  return leerEquiposDeRondas(supabase, rondaIds, false)
}

/** Equipo leído con quién lo anota (null = nadie lo reclamó). */
export type EquipoConAnotadorLeido = Equipo & { anotador_user_id: string | null; anotador_nombre: string | null; terminado_at: string | null }

/**
 * Los equipos de UNA ronda con quién anota cada uno (`anotador_user_id`, `anotador_nombre`): el scorer de grupo
 * (un celular por equipo, `@/golf/ronda-libre/anotador-de-equipo`). SOLO con sesión: anon no tiene el grant de esas
 * columnas y la lectura entera fallaría. Misma query que `fetchEquiposDeRondas` (un error se lanza igual).
 */
export async function fetchEquiposConAnotador(
  supabase: Pick<SupabaseClient, 'from'>,
  rondaId: string,
): Promise<EquipoConAnotadorLeido[]> {
  return ((await leerEquiposDeRondas(supabase, [rondaId], true)).get(rondaId) ?? []) as EquipoConAnotadorLeido[]
}

const COLUMNAS_EQUIPO = 'id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen, scores, drive_jugadores, drives, ronda_id, ronda_equipo_jugadores(jugador_id, orden)'

async function leerEquiposDeRondas(
  supabase: Pick<SupabaseClient, 'from'>,
  rondaIds: readonly string[],
  conAnotador: boolean,
): Promise<Map<string, Equipo[]>> {
  const porRonda = new Map<string, Equipo[]>()
  if (rondaIds.length === 0) return porRonda
  // `id` desempata equipos insertados en el mismo instante (un solo INSERT comparte
  // now()): sin eso el "1." de dos equipos en cero podía alternar entre requests.
  // `string` y no el literal: con la plantilla, supabase-js no logra tipar la fila; la forma la fija el mapeo de abajo.
  const columnas: string = conAnotador ? `${COLUMNAS_EQUIPO}, anotador_user_id, anotador_nombre, terminado_at` : COLUMNAS_EQUIPO
  const { data: eqData, error } = await supabase
    .from('ronda_equipos')
    .select(columnas)
    .in('ronda_id', [...rondaIds])
    .order('created_at')
    .order('id')
  if (error) throw error
  for (const e of (eqData ?? []) as unknown as Array<Record<string, unknown>>) {
    const rondaId = e.ronda_id as string
    const lista = porRonda.get(rondaId) ?? []
    // Drives del scramble (src/golf/formats/drives-scramble.ts): solo en el equipo que los anota. Sin ellos el
    // equipo queda igual que antes, sin las claves.
    const driveJugadores = jugadoresDeDrive(e.drive_jugadores)
    lista.push({
      id: e.id as string,
      nombre: e.nombre as string,
      handicap_equipo: e.handicap_equipo as number | null,
      handicap_equipo_juego: (e.handicap_equipo_juego as number | null) ?? null,
      handicap_origen: leerHandicapOrigen(e.handicap_origen),
      scores: (e.scores as Record<string, number>) || {},
      jugadorIds: ((e.ronda_equipo_jugadores || []) as Array<{ jugador_id: string; orden: number }>)
        .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
        .map(m => m.jugador_id),
      ...(driveJugadores ? { drive_jugadores: driveJugadores, drives: leerDrives(e.drives, driveJugadores.length) } : {}),
      ...(conAnotador ? {
        anotador_user_id: (e.anotador_user_id as string | null | undefined) ?? null,
        anotador_nombre: (e.anotador_nombre as string | null | undefined) ?? null,
        terminado_at: (e.terminado_at as string | null | undefined) ?? null,
      } : {}),
    })
    porRonda.set(rondaId, lista)
  }
  return porRonda
}

/** `hoyo_inicio` va en el Pick a propósito: una ronda de 9 por el 10 se mide con los ratings y el par de la
 *  vuelta, así que todo select que alimente esto tiene que traerlo. */
type RondaParaHandicap = Pick<RondaLibre, 'course_id' | 'tees' | 'holes' | 'recorridos' | 'hcp_pct' | 'hoyo_inicio'> & {
  ronda_libre_jugadores: Array<FilaIndice & { id: string; tees?: string | null }>
}

/**
 * Índice y course handicap de SCORING de cada jugador de una ronda libre (WHS,
 * tee por jugador; 9 hoyos → índice/2 con ratings de 9). FUENTE ÚNICA: la usan la
 * vista en vivo (`cargarRondaLibreEnVivo`), el scorer y el GWI (`/api/gwi/ronda-libre/[codigo]`,
 * lector de servicio). Antes el GWI repartía golpes con el ÍNDICE crudo, sin
 * slope ni mitad de 9 hoyos.
 *
 * Índice: `handicap` de la tarjeta; si falta y hay cuenta, `profiles.indice`; si
 * no hay índice declarado, 0 (juega sin golpes de ventaja: no se inventan 18).
 * Decisión 01-oct-2026 al unificar con el scorer, que ya usaba 0; en prod los 80
 * invitados sin índice juegan en modo gross, donde no cambia nada.
 * `parDeLaCancha` es el par de la CANCHA (no el de la ronda): escala del rating.
 *
 * Handicap de juego (`rondas_libres.hcp_pct`, lo hereda la tarjeta de un grupo de
 * torneo): `courseHcpMap` es el handicap que PUNTÚA, ya con el % aplicado sobre el
 * course handicap sin redondear (`resolverHandicapDeJuego`, WHS 6.2a). Lo usan el
 * neto, los puntos y el match. `courseHcpCompletoMap` es el course handicap al
 * 100 %: SOLO para los ajustes WHS de la tarjeta que va al índice (doble bogey
 * neto, Regla 3.1b). En una ronda al 100 % los dos mapas son iguales.
 *
 * `leerIndices` (OBLIGATORIO, sin default — #511): quién lee `profiles.indice`.
 * La única policy SELECT de `profiles` es `TO authenticated`: con un cliente
 * anónimo la lectura devuelve 0 filas SIN error y el jugador quedaría con índice 0
 * (neto puntuado como gross). Cada caller decide a conciencia:
 *  - servidor que atiende anónimos → `indicesDePerfil` (`indices-de-perfil.ts`, servicio);
 *  - navegador o ruta con sesión obligatoria → `leerIndicesDelCliente(supabase)` (`indices-de-perfil-lectura.ts`);
 *  - `null` = NO leer perfiles: los jugadores cuyo índice vive en el perfil (`indiceVieneDelPerfil`) quedan en
 *    `sinIndice`. El resto juega con el hándicap de su fila (tipeado o de la inscripción), con o sin sesión
 *    (decisión de Juanjo 28-dic: el espectador sin cuenta ve lo mismo que uno con sesión).
 * Un jugador cuyo índice no se pudo leer NUNCA sale con índice silencioso: queda en `sinIndice`.
 * El índice crudo no sale de acá: lo que viaja son derivados (lo que puntúa y el HCP de la columna).
 */
export async function courseHandicapsDeRonda(
  supabase: SupabaseClient,
  ronda: RondaParaHandicap,
  parDeLaCancha: number,
  leerIndices: LeerIndicesDePerfil | null,
  { lanzarSiFalla = false }: { lanzarSiFalla?: boolean } = {},
): Promise<{
  /** Handicap que PUNTÚA (con el % de la ronda). */
  courseHcpMap: Record<string, number>
  /** Course handicap COMPLETO (100 %): solo ajustes WHS de la tarjeta del historial. */
  courseHcpCompletoMap: Record<string, number>
  indexByJugador: Record<string, number>
  /** Jugadores sin índice declarado (ni en la tarjeta ni en el perfil): juegan con 0, pero WHS 3.1b los topa en par + 5. */
  sinIndice: Set<string>
  courseDataByTee: Record<string, CourseData | null>
}> {
  const idsNeedingIndex = ronda.ronda_libre_jugadores
    .filter(indiceVieneDelPerfil)
    .map(j => j.user_id as string)
  // Lectura que falla CERRADO (`leerIndicesDePerfilCon` lanza ante error): con el
  // error tragado, el jugador quedaría con índice 0 y el neto saldría como gross.
  // En /live eso es un 503 no-store y el visor conserva lo último bueno. Se acepta a conciencia (Fable PR1): es un
  // SELECT de servicio por id, y caer al bruto por un corte de señal haría saltar la tabla a todos los visores.
  const indexByUserId: ReadonlyMap<string, number> =
    idsNeedingIndex.length > 0 && leerIndices ? await leerIndices(idsNeedingIndex) : new Map()

  // Course data de cada tee único EN PARALELO (damas/varones = 2 cadenas de hasta 3
  // queries; en serie alargaban la carga en frío del scorer).
  const tees = Array.from(new Set(ronda.ronda_libre_jugadores.map(j => teeDelJugador(j, ronda))))
  const datos = await Promise.all(tees.map(tee => ronda.course_id
    ? resolverCourseData(supabase, ronda.course_id, tee, ronda.holes, parDeLaCancha, (ronda.recorridos as string[] | null) ?? null, {
      hoyoInicio: ronda.hoyo_inicio,
      // Respuesta pública de una ronda neto (CDN): sin los ratings el HCP caería a índice/2 y ese neto quedaría cacheado.
      // Ahí falla cerrado (503 no-store; el visor conserva lo último bueno). El scorer sigue degradando.
      lanzarSiFalla,
    })
    : Promise.resolve(null)))
  const courseDataByTee: Record<string, CourseData | null> = Object.fromEntries(tees.map((t, i) => [t, datos[i]]))

  const hcpPct = hcpPctDeRonda(ronda)
  const courseHcpMap: Record<string, number> = {}
  const courseHcpCompletoMap: Record<string, number> = {}
  const indexByJugador: Record<string, number> = {}
  const sinIndice = new Set<string>()
  for (const j of ronda.ronda_libre_jugadores) {
    const declarado = indiceVieneDelPerfil(j) ? indexByUserId.get(j.user_id as string) : (j.handicap ?? undefined)
    if (declarado == null) sinIndice.add(j.id)
    const index = declarado ?? 0
    indexByJugador[j.id] = index
    const courseData = courseDataByTee[teeDelJugador(j, ronda)]
    courseHcpMap[j.id] = resolverHandicapDeJuego(index, courseData, ronda.holes, hcpPct)
    courseHcpCompletoMap[j.id] = resolverCourseHandicap(index, courseData, ronda.holes)
  }
  return { courseHcpMap, courseHcpCompletoMap, indexByJugador, sinIndice, courseDataByTee }
}

/** Hoyo de catálogo tal como lo devuelve `fetchHoyosDeLaRondaLibre` (lo que usa la vista en vivo). */
export interface HoyoDeCatalogoEnVivo {
  numero: number
  par: number
  stroke_index: number
}

/**
 * Par y stroke index por hoyo DE LA RONDA para la vista en vivo (función pura).
 *
 * Los hoyos de la RONDA, no los del catálogo: una cancha de 9 hoyos en una ronda
 * de 18 se recorre dos veces y los hoyos 10-18 son los 1-9 otra vez
 * (`@/golf/courses/vueltas`). Tiene que contestar LO MISMO que el scorer: si esta
 * capa dijera par 35 y el scorer 70, el board y la tarjeta del jugador mostrarían
 * netos distintos para la misma ronda.
 *
 * El SI sale normalizado a permutación válida 1..N (un concepto, una fuente):
 * TODOS los consumidores del siMap —leaderboard, tarjeta de compartir, match play,
 * notificaciones y el detalle hoyo-a-hoyo— reparten los golpes de hándicap sobre
 * el MISMO SI. Sin esto, un SI corrupto de catálogo, o el SI 1..18 de una cancha
 * de 18h jugada como loop de 9h, haría que el leaderboard (que normaliza) y la
 * tarjeta de compartir (que no) mostraran netos distintos. Idempotente sobre un SI
 * ya válido. Bug de campo "net +12 Don Jorge" (inbox e6408e3c).
 *
 * El rango se toma sobre los hoyos que SE JUEGAN (`hoyosJugadosDeLaRonda`; con ≤18 hoyos, el mismo criterio del
 * scorer y de los consumidores), no sobre 1..N: una
 * ronda de 9 desde el 10 rankeaba los hoyos 1..9 y el siMap salía sin 10..18 (QA Timba 17-nov, ronda 251825:
 * la Timba neto no calculaba y el leaderboard repartía los golpes por número de hoyo).
 *
 * Sin catálogo → mapas vacíos (los consumidores usan sus defaults) y `parTotal`
 * estándar de la cantidad de hoyos.
 */
export function parYSiDeLaRonda(
  catalogo: readonly HoyoDeCatalogoEnVivo[],
  totalHoyos: number,
  hoyoInicio?: number | null,
): { parMap: Record<number, number>; siMap: Record<number, number>; parTotal: number } {
  const parMap: Record<number, number> = {}
  let siMap: Record<number, number> = {}
  if (catalogo.length === 0) return { parMap, siMap, parTotal: parTotalEstandar(totalHoyos) }

  const base = catalogo.map((h) => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index }))
  for (const h of hoyosDeLaVuelta(base, totalHoyos)) {
    parMap[h.numero] = h.par
    siMap[h.numero] = h.stroke_index
  }
  if (Object.keys(siMap).length > 0) siMap = normalizeStrokeIndexMap(siMap, totalHoyos, hoyosJugadosDeLaRonda(hoyoInicio, totalHoyos))
  const parTotal = Object.values(parMap).reduce((a, b) => a + b, 0)
  return { parMap, siMap, parTotal }
}

/**
 * Tarjetas cuyo torneo no se pudo leer para el neto en vivo y ya se avisaron (`cargarRondaLibreEnVivo`). Una lectura
 * buena saca la tarjeta, así que si el permiso vuelve a caer se avisa de nuevo.
 */
const torneosParaNetoSinLeerAvisados = new Set<string>()

/**
 * Tarjetas cuya escala del HCP visible falló de forma permanente y ya se avisaron (`cargarRondaLibreEnVivo`). Igual que
 * el torneo para el neto: una lectura buena saca la tarjeta y, si vuelve a caer, se avisa de nuevo.
 */
const escalasSinLeerAvisadas = new Set<string>()

/**
 * Rondas neto cuyo neto público no se pudo armar por una falla permanente (cancha sin hoyos, permiso caído en hoyos o
 * ratings) y que ya se avisaron (`cargarRondaLibreEnVivo`). Una lectura buena saca la tarjeta.
 */
const netosPublicosSinLeerAvisados = new Set<string>()

/**
 * Rondas cuya carga en vivo falló y ya se avisó. Cada visor relee cada 10 s: una caída avisa una vez por ronda e
 * instancia, no en cada poll. Una carga buena la saca.
 */
const cargasEnVivoFallidasAvisadas = new Set<string>()

/** ¿Una lectura que falló por la consulta o los permisos (no por la red)? Reintentar no la arregla. */
function esFallaPermanente(e: unknown): e is LecturaFallidaError {
  return e instanceof LecturaFallidaError && !e.deSenal
}

/**
 * Columnas de la ronda que viajan a la vista en vivo (las mismas que leía el navegador). Las usan TODOS los formatos:
 * una columna propia de un juego (la X del Skins, `fuera_del_hoyo`) no entra acá, se lee aparte solo en ese juego
 * (`conLaXDelSkins`). Si llegara a prod sin la columna o sin su grant, `/live` caería en todas las rondas.
 */
export const COLUMNAS_RONDA_EN_VIVO =
  'id, codigo, course_name, course_id, tees, holes, hoyo_inicio, fecha, estado, modo_juego, formato_juego, admin_mode, admin_user_id, creador_id, recorridos, hcp_pct, drives_minimo, ronda_libre_jugadores(id, nombre, user_id, scores, handicap, handicap_de_inscripcion, tees)'

/**
 * Arma TODO lo que muestra la vista en vivo de una ronda libre: la ronda + par/SI
 * por hoyo + course handicap (scoring y display) por jugador + equipos.
 * FUENTE ÚNICA: la usa la ruta pública cacheable `/api/ronda-libre/[codigo]/live`
 * (que reemplazó a Supabase Realtime, incidente Los Leones 04-oct-2026).
 *
 * `supabase` lee las tablas públicas (RLS `true` para SELECT). `leerIndices`
 * (obligatorio, contrato de `courseHandicapsDeRonda`) lee SÓLO el índice de los
 * jugadores con cuenta que no lo fijaron en la tarjeta; `null` = no se leen
 * perfiles (esos jugadores quedan en `sinIndice`). Si la lectura falla, la carga
 * devuelve `error` (nunca índice 0). El índice crudo nunca sale de acá.
 *
 * Devuelve un discriminated union que distingue 404 real de error transitorio,
 * para que la UI conserve la data previa ante caídas (CERO FALLOS).
 */
/**
 * Skins: la X de cada tarjeta (`fuera_del_hoyo`), leída aparte de `COLUMNAS_RONDA_EN_VIVO` y solo en un Skins. Solo
 * alimenta la firma de refresco de la tabla (`useTimbaDeLaRonda`): si la lectura falla, la ronda sigue sin la X (la
 * tabla la trae igual en su próximo refresco) y se reporta; un dato propio del Skins no tumba la vista en vivo.
 * Nunca rechaza: tanto el `error` de PostgREST como una promesa rechazada (red cortada, fetch abortado) caen aquí.
 */
async function conLaXDelSkins(supabase: SupabaseClient, ronda: RondaLibre): Promise<RondaLibre> {
  if (!esFormatoSkins(ronda.formato_juego)) return ronda
  const reportar = (e: unknown) => {
    void captureError(e, { context: 'data.cargarRondaLibreEnVivo.fueraDelHoyo', level: 'warning', meta: { codigo: ronda.codigo } })
  }
  let data: unknown
  try {
    const r = await supabase.from('ronda_libre_jugadores').select('id, fuera_del_hoyo').eq('ronda_id', ronda.id)
    if (r.error) { reportar(r.error); return ronda }
    data = r.data
  } catch (e) {
    reportar(e)
    return ronda
  }
  if (!Array.isArray(data)) { reportar(new Error('sin filas')); return ronda }
  const fuera = new Map((data as { id: string; fuera_del_hoyo: unknown }[]).map(j => [j.id, j.fuera_del_hoyo]))
  return { ...ronda, ronda_libre_jugadores: ronda.ronda_libre_jugadores.map(j => ({ ...j, fuera_del_hoyo: fuera.get(j.id) ?? null })) }
}

export async function cargarRondaLibreEnVivo(
  supabase: SupabaseClient,
  codigo: string,
  leerIndices: LeerIndicesDePerfil | null,
  /**
   * `respuestaPublica`: la carga va a la ruta pública cacheada (`/api/ronda-libre/[codigo]/live`), la misma para
   * todo visor. Ahí cada lectura que arma un neto falla CERRADO (un dato degradado quedaría ~40 s en el CDN). El resto
   * de los callers (`/hcp`, Timba, copa y llave) pasa `false` y degrada como siempre.
   */
  { respuestaPublica }: { respuestaPublica: boolean },
): Promise<LoadRondaResult> {
  try {
    // Con la tabla de puntos de la tarjeta (`tablaStablefordDeLaRonda`); sin la columna en la base, la oficial.
    const { data, error } = await leerConColumnaOpcional(
      (cols) => supabase.from('rondas_libres').select(cols).eq('codigo', codigo).single(),
      COLUMNAS_RONDA_EN_VIVO,
      'stableford_points',
    )

    if (!data) {
      // 404 real → not_found. El resto (transitorio según `esCodigoTransitorio`, red sin `code`, o un código
      // permanente) → reintentar: la vista en vivo nunca dice «no existe» si PostgREST no lo confirmó.
      if (esFilaInexistente(error?.code) || (!error && !data)) {
        return { status: 'not_found' }
      }
      return { status: 'transient' }
    }

    // Orden estable de los jugadores: el embebido llega en orden físico, que cambia con cada guardado.
    const base = conJugadoresOrdenados(data as unknown as RondaLibre)
    // Respuesta pública de una ronda neto: publica su neto completo y queda en el CDN, así que cada lectura que lo arma
    // falla CERRADO (hoyos, ratings): un dato degradado daría otro neto cacheado ~40 s (Fable #1037 P1-2). La Timba no
    // publica neto (su juego llega calculado por `/juego`).
    let netoPublico = respuestaPublica && base.modo_juego === 'neto' && !esJuegoConPlata(base.formato_juego)
    // Si lo que arma ese neto falla de forma PERMANENTE (cancha sin hoyos, permiso caído), un 503 dejaría la vista
    // muerta en cada poll: se publica solo el bruto, con aviso de error y fuera del CDN, para todo visor (con sesión
    // tampoco se rehidrata: dos teléfonos no ven líderes distintos, Fable PR1 P1), y se avisa una
    // vez por tarjeta (Fable #1037 v2, el mismo patrón que la escala). Solo un error de señal da 503.
    // Qué faltó (`MotivoNetoPublicoSinLeer`): si faltan hoyos y ratings, gana `hoyos` (sin SI no hay neto de nadie).
    let netoPublicoSinLeer: MotivoNetoPublicoSinLeer | null = null
    const publicarBruto = (falta: MotivoNetoPublicoSinLeer, causa: unknown) => {
      netoPublico = false
      netoPublicoSinLeer = netoPublicoSinLeer === 'hoyos' ? 'hoyos' : falta
      if (!netosPublicosSinLeerAvisados.has(base.id)) {
        netosPublicosSinLeerAvisados.add(base.id)
        void captureError(causa, { context: 'data.cargarRondaLibreEnVivo.netoPublico', level: 'error', meta: { codigo, falta } })
      }
    }

    // Par / stroke-index por hoyo (solo si la ronda está ligada a una cancha).
    // Fuente única de hoyos: ya viene ordenada por la selección de recorridos y
    // renumerada (en los complejos de 27 hoyos el par cuelga de los recorridos hijos).
    // La X del Skins no depende de los hoyos: se lee en paralelo (y nunca rechaza, ver `conLaXDelSkins`).
    const [ronda, catalogo] = await Promise.all([
      conLaXDelSkins(supabase, base),
      fetchHoyosDeLaRondaLibre(
        supabase,
        {
          id: base.id,
          course_id: base.course_id,
          recorridos: base.recorridos as string[] | null,
          formato_juego: base.formato_juego,
          modo_juego: base.modo_juego,
        },
        'numero, par, stroke_index, recorrido',
        { lanzarSiFalla: netoPublico },
      ).catch((e: unknown) => {
        if (!netoPublico || !esFallaPermanente(e)) throw e
        publicarBruto('hoyos', e)
        return []
      }) as unknown as Promise<CourseHole[]>,
    ])
    // Sin hoyos con cancha no hay SI: el match se repartiría los golpes al azar. En la respuesta pública, solo bruto.
    if (netoPublico && base.course_id && catalogo.length === 0) {
      publicarBruto('hoyos', new Error('ronda neto pública sin los hoyos de su cancha'))
    }
    const { parMap, siMap, parTotal: finalParTotal } = parYSiDeLaRonda(catalogo, ronda.holes, ronda.hoyo_inicio)

    // Course handicap de SCORING por jugador: fuente única `courseHandicapsDeRonda`
    // (la usa también el GWI server-side, con el lector de servicio).
    // En paralelo, la escala del HCP visible (copa de 9 hoyos: el de los 9 que se juegan; si no, 18). Mismo predicado
    // que el scorer y el board (`fetchHoyosDelHcpVisiblePorTarjeta`, Fable #1031 3ª vuelta): consulta solo las rondas
    // de 9 hoyos, sin filtrar por la marca de inscripción (una tarjeta sin `handicap_de_inscripcion` igual es del torneo).
    // Si la lectura falla por señal, lanza → 503 no-store y el visor conserva lo último bueno (Fable #1031 P1-B). Si
    // falla de forma permanente (permisos), un 503 dejaría la vista muerta en cada poll: sigue con la de 18, avisa una
    // vez por tarjeta y la respuesta no queda en el CDN (`escalaDelHcpSinLeer`), igual que el torneo para el neto.
    let escalaDelHcpSinLeer = false
    const leerCourseHandicaps = () => courseHandicapsDeRonda(supabase, ronda, finalParTotal, leerIndices, {
      lanzarSiFalla: netoPublico,
    })
    const [{ courseHcpMap, courseHcpCompletoMap, indexByJugador, sinIndice, courseDataByTee }, escalas] = await Promise.all([
      leerCourseHandicaps().catch((e: unknown) => {
        // Ratings de la respuesta pública sin leer por una falla permanente: solo bruto, con aviso de error.
        if (!netoPublico || !esFallaPermanente(e)) throw e
        publicarBruto('ratings', e)
        return leerCourseHandicaps()
      }),
      fetchHoyosDelHcpVisiblePorTarjeta(supabase, [ronda], { lanzarSiFalla: true }).then((m) => {
        escalasSinLeerAvisadas.delete(ronda.id)
        return m
      }).catch((e: unknown) => {
        if (!(e instanceof LecturaFallidaError) || e.deSenal) throw e
        escalaDelHcpSinLeer = true
        if (!escalasSinLeerAvisadas.has(ronda.id)) {
          escalasSinLeerAvisadas.add(ronda.id)
          void captureError(e, { context: 'data.cargarRondaLibreEnVivo.escala', level: 'error', meta: { codigo } })
        }
        return new Map<string, HoyosDelHcpVisible>()
      }),
    ])
    const hoyosDelHcpVisible = hoyosDelHcpVisibleDe(escalas, ronda.id)

    // Display (columna HCP): el COMPLETO de 18h, para que una ronda de 9h no muestre
    // la mitad y pierda significado (un concepto, una fuente — `course-handicap.ts`).
    // En una copa de 9 hoyos, el de los 9 que se juegan (`hoyosDelHcpVisible`).
    const courseDataFullByTee = new Map<string, CourseData | null>()
    const displayHcpMap: Record<string, number> = {}
    for (const j of ronda.ronda_libre_jugadores) {
      const index = indexByJugador[j.id]
      const playerTee = teeDelJugador(j, ronda)
      const courseData9h = courseDataByTee[playerTee] ?? null

      // Display: en rondas de 9h cargamos los ratings de 18h del MISMO tee y
      // resolvemos el course handicap completo. `finalParTotal` ES el par de 18h
      // SÓLO cuando la ronda NO tiene recorridos (la query de course_holes trae
      // los 18 hoyos). En una cancha multi-recorrido jugada como un loop de 9h,
      // `finalParTotal` es el par del loop (~36) y no podemos derivar el de 18h de
      // forma confiable → mostramos round(index) (handicap completo aprox), nunca
      // un valor inflado. Cacheado por tee.
      displayHcpMap[j.id] = await resolverHandicapDisplayDeRonda(
        index,
        courseData9h,
        {
          courseId: ronda.course_id,
          tee: playerTee,
          finalParTotal,
          tieneRecorridos: !!(ronda.recorridos as string[] | null)?.length,
          hoyosDelHcpVisible,
        },
        courseDataFullByTee,
      )
    }

    // Equipos (solo modalidades por equipo). La lectura que LANZA: un error no puede pasar por "sin equipos"
    // (con [] una ronda de equipos de club se publicaba solo bruto, 200 cacheable en el CDN; revisión PR B 25-nov).
    // El catch devuelve 'error' → 503 no-store y el cliente conserva lo que tenía.
    // Torneo de la tarjeta: con él la tabla de la ronda muestra el neto en vivo de la copa (`netoEnVivoDeLaTarjeta`), el
    // mismo de la tabla del torneo. Se pregunta a la base en toda ronda con la forma de una copa de 9, lleve o no la
    // marca de inscripción (`permisos.ts`, «Tarjeta de torneo»: leer el torneo no se prefiltra; el scorer y el board
    // tampoco lo hacen). Una ronda libre suelta no tiene grupo: `null`. Si la lectura
    // falla: `undefined` («no se pudo leer», como un `parMap` vacío): la ruta omite la clave y no deja la respuesta en el
    // CDN, y el visor conserva el último torneo bueno. Nunca un 503 por esto.
    const formaDeCopa = rondaConFormaDeCopa({ hoyos: ronda.holes, formato: ronda.formato_juego, modo: ronda.modo_juego })
    const [equiposPorRonda, torneo] = await Promise.all([
      isTeamFormat(ronda.formato_juego) ? fetchEquiposDeRondas(supabase, [ronda.id]) : null,
      formaDeCopa
        ? fetchTorneoParaNetoDeLaRonda(supabase, ronda.id).then((t) => {
          // Lectura buena: la tarjeta vuelve a quedar armada para avisar si el permiso cae otra vez.
          torneosParaNetoSinLeerAvisados.delete(ronda.id)
          return t
        }).catch((err): undefined => {
          // Una vez por tarjeta e instancia: cada visor la relee cada 10 s y un permiso caído no debe avisar en cada una.
          if (!torneosParaNetoSinLeerAvisados.has(ronda.id)) {
            torneosParaNetoSinLeerAvisados.add(ronda.id)
            void captureError(err, { context: 'data.cargarRondaLibreEnVivo.torneo', level: 'error', meta: { codigo } })
          }
          return undefined
        })
        : null,
    ])
    const equipos: Equipo[] = equiposPorRonda?.get(ronda.id) ?? []

    // Lectura buena: las tarjetas vuelven a quedar armadas para avisar si algo cae otra vez.
    if (netoPublico) netosPublicosSinLeerAvisados.delete(base.id)
    cargasEnVivoFallidasAvisadas.delete(codigo)
    return {
      status: 'ok', ronda, parMap, siMap, courseHcpMap, courseHcpCompletoMap, displayHcpMap,
      sinIndice: [...sinIndice], equipos, torneo, escalaDelHcpSinLeer, netoPublicoSinLeer,
    }
  } catch (err) {
    if (!cargasEnVivoFallidasAvisadas.has(codigo)) {
      cargasEnVivoFallidasAvisadas.add(codigo)
      void captureError(err, { context: 'data.cargarRondaLibreEnVivo', level: 'warning', meta: { codigo } })
    }
    return { status: 'error' }
  }
}
