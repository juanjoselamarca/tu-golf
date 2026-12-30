// ─── Capa de datos — cierre de una ronda libre (historial, índice, nivel) ───
//
// Lo que los dos finalizadores (`score/hooks/useFinalizeRonda` y
// `score-grupo/hooks/useFinalizeGrupo`) necesitan leer y escribir al cerrar
// una ronda, en UN solo lugar. Antes cada uno tenía su copia de: el guard de
// "¿ya está finalizada?", la búsqueda de ratings del tee (con fallback a la
// cancha y rating de 9 de la mitad jugada), el guardado en `historical_rounds`
// (con su idempotencia por 23505) y el recálculo de índice y nivel.
//
// Cerrar la ronda en sí (`finalizarRondaLibre`) y descartarla
// (`descartarRondaLibre`) siguen en `ronda-libre-scores.ts` /
// `ronda-libre-cierre.ts`: son los únicos caminos que empujan el push.

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { teeDeLaFichaPorNombre } from '@/lib/data/course-tees'
import { elGeneroDecideElRating, teeSoloDelOtroGenero } from '@/lib/data/genero-del-tee'
import { lanzarSiLecturaFallo } from '@/lib/red/lectura-fallida'
import { captureError } from '@/lib/error-tracking'
import { esColumnaAusente } from '@/lib/data/pg-errors'
import { indiceFueraDeLaRonda } from '@/golf/ronda-libre/hcp-a-mano'
import type { IndicesDelJugador } from '@/lib/ronda/aviso-indices-ronda'
import { calcularNivel, diferencialDeTarjeta } from '@/lib/indice-golfers'
import { hoyosConGolpes, mitadJugada } from '@/golf/core/hoyos-jugados'
import { ratingsPublicadosDe9 } from '@/golf/core/course-handicap'
import { hoyosNoJugadosEstimados, type HoyoEstimado } from '@/golf/core/ajuste-whs'
import { isSharedBallFormat, isTeamFormat } from '@/golf/formats'
import { tarjetaVaAlHistorial } from '@/golf/formats/skins/clave'
import { torneoCuentaParaEstadisticas, type TorneoParaEstadisticas } from '@/golf/torneo/cuenta-para-estadisticas'
import { tarjetaParaHistorial } from '@/golf/ronda-libre/tarjeta-para-historial'
import {
  armarTarjetaHistorica,
  filaHistorialRondaLibre,
  type RatingsDelTee,
  type ScoresDeTarjeta,
  type TarjetaHistorica,
} from '@/golf/ronda-libre/tarjeta-historica'
import { teeDelJugador } from '@/golf/ronda-libre/tee-del-jugador'
import { generoYFichaDeLaTarjeta } from '@/lib/data/ficha-de-la-tarjeta'
import type { HoyoDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'
import { courseHcpConLaFicha } from '@/golf/ronda-libre/ficha-del-jugador'
import {
  equiposConGolpesEnPantalla, tarjetaPropiaParaElHistorial, type EquipoParaElHistorial, type RondaParaElHistorial,
} from '@/golf/ronda-libre/tarjeta-propia-por-guardar'
import { courseHandicapsDeRonda } from '@/lib/data/ronda-libre'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { leerGeneroDelPerfil } from '@/lib/data/perfil'
import { normalizeGender } from '@/golf/courses/gender-variant'
import { cargarHoyosDelScorer, fetchEquiposDelScorer } from '@/lib/data/ronda-libre-scorer'
import { conTimeout } from '@/lib/red/con-timeout'
import { RONDA_ERRCODE } from '@/lib/data/ronda-libre-cierre'
import { RONDA_NO_EXISTE } from '@/lib/data/ronda-libre-estado'
import {
  fetchIndiceParaTope,
  grossAjustadoAlGuardar,
  type FilaParaAjuste,
  type GrossAjustadoDeFila,
} from '@/lib/data/ajuste-whs-fila'
import type { Jugador, RondaLibre } from '@/types/ronda'
import { golpesHastaElRetiro } from '@/golf/formats/personalizado/retiro'

type Client = Pick<SupabaseClient, 'from' | 'rpc'>

/**
 * Plazo para guardar la tarjeta en el historial y para recalcular el índice. Son
 * varias lecturas y una escritura en cadena: con la base saturada o mala señal
 * pueden no responder nunca, y el jugador quedaba mirando "Guardando…".
 */
export const PLAZO_GUARDAR_TARJETA_MS = 20_000

// Viven en un módulo liviano: también los usa el banner de "Sincronizando…", que va en todas las páginas.
export { RONDA_NO_EXISTE, esRondaCerrada, fetchEstadoRondaLibre } from '@/lib/data/ronda-libre-estado'

/**
 * Estado + tarjetas frescas de todos los jugadores (¿terminaron todos?). `null` =
 * la lectura falló (red); una ronda borrada vuelve con `estado: RONDA_NO_EXISTE`
 * para no confundirla con falta de señal.
 */
export async function fetchRondaParaCierre(
  supabase: Client,
  codigo: string,
): Promise<{ estado: string | null; jugadores: Array<{ id: string; scores: Record<string, number> | null }> } | null> {
  const { data, error } = await supabase
    .from('rondas_libres')
    .select('estado, ronda_libre_jugadores(id, scores)')
    .eq('codigo', codigo)
    .single()
  // PGRST116 = `.single()` sin filas: la ronda no existe (no es un error de red).
  if (error?.code === 'PGRST116') return { estado: RONDA_NO_EXISTE, jugadores: [] }
  if (!data) return null
  return {
    estado: (data.estado as string | undefined) ?? null,
    jugadores: ((data.ronda_libre_jugadores ?? []) as Array<{ id: string; scores: Record<string, number> | null }>),
  }
}

/**
 * CR y slope del tee jugado. Primero el tee (`course_tees`, más preciso), y
 * si no publica rating/slope, los de la cancha. El rating de 9 es el de la
 * MITAD jugada (back 9 → back_*); un shotgun que cruza no tiene rating de 9.
 * Sin `courseId` o sin tee no hay nada que buscar.
 *
 * Con `genero` (M/F) y un tee que en esta ficha solo tiene rating del otro género, no hay rating (#1236, decisión de
 * Juanjo 25-dic: sin rating de su género la ronda no aporta diferencial), ni siquiera el de la cancha. Quien llama ya
 * buscó la carta del género del jugador (`generoYFichaDeLaTarjeta`); si esa búsqueda falló (`noSeLeyoSuCarta`), en
 * vez de «sin rating» LANZA: su carta puede tener el tee, y el jugador reintenta. Sin género, como siempre.
 *
 * LANZA si una lectura falla (red, base): «no pude leer» no es «no hay rating». Guardar la tarjeta con el rating de
 * la cancha por un corte de señal la dejaría mal medida para siempre; así `guardarTarjetaEnHistorial` la devuelve
 * como `error` y el jugador reintenta.
 */
export async function fetchRatingsDelTee(
  supabase: Client,
  courseId: string | null | undefined,
  tee: string | null | undefined,
  hoyos: readonly number[],
  genero?: 'M' | 'F' | null,
  { noSeLeyoSuCarta = false }: { noSeLeyoSuCarta?: boolean } = {},
): Promise<RatingsDelTee> {
  let slope: number | null = null
  let cr: number | null = null
  let nineHole: RatingsDelTee['nineHole'] = null
  if (!courseId) return { slope, cr, nineHole }

  if (tee && genero && await teeSoloDelOtroGenero(supabase, courseId, tee, genero)) {
    if (noSeLeyoSuCarta) throw new Error('no se pudo leer la carta del género del jugador')
    return { slope, cr, nineHole }
  }

  if (tee) {
    // Misma búsqueda que el board y la tarjeta en vivo (`teeDeLaFichaPorNombre`, con la regla del rojo de damas).
    const { data: teeData, error: errorTee } = await teeDeLaFichaPorNombre(supabase, courseId, tee)
    lanzarSiLecturaFallo(errorTee, 'el rating del tee')
    if (teeData?.rating && teeData?.slope) { cr = teeData.rating; slope = teeData.slope }
    const mitad = mitadJugada(hoyos)
    if (mitad) nineHole = ratingsPublicadosDe9(teeData as Parameters<typeof ratingsPublicadosDe9>[0], mitad)
  }
  if (!slope || !cr) {
    const { data: cd, error: errorCancha } = await supabase.from('courses').select('slope_rating, course_rating').eq('id', courseId).maybeSingle()
    lanzarSiLecturaFallo(errorCancha, 'el rating de la cancha')
    slope = slope ?? cd?.slope_rating ?? null
    cr = cr ?? cd?.course_rating ?? null
  }
  return { slope, cr, nineHole }
}

/** Cache de ratings por ficha y tee (`<courseId>|<tee>|<género>`) para una misma finalización (varios jugadores, mismo tee). */
export type RatingsPorTee = Map<string, RatingsDelTee>

export type ResultadoGuardarTarjeta =
  | { status: 'sin_hoyos'; tarjeta: TarjetaHistorica }
  /** `id` de la fila nueva (para el coach: plan-outcome, post-round); `null` si el servidor no lo devolvió. */
  | { status: 'insertada'; tarjeta: TarjetaHistorica; id: string | null }
  | { status: 'duplicada'; tarjeta: TarjetaHistorica }
  /**
   * Tarjeta de grupo de un torneo que no afecta estadísticas (`torneoCuentaParaEstadisticas`): no se guardó, a propósito.
   * No es un error ni un «guardado»: el que llama no anuncia nada ni recalcula el índice.
   */
  | { status: 'no_cuenta'; tarjeta: TarjetaHistorica }
  /** PostgREST rechazó el guardado, o falló una lectura previa (red): `Error`. */
  | { status: 'error'; tarjeta: TarjetaHistorica; error: PostgrestError | Error }

export interface GuardarTarjetaInput {
  ronda: RondaLibre
  jugador: Pick<Jugador, 'id' | 'tees'>
  /** Dueño del historial: siempre quien guarda, y sólo su propia tarjeta (`esMiTarjeta`). */
  userId: string
  /** Golpes de la tarjeta que se guarda (la del equipo en bola compartida). */
  scores: ScoresDeTarjeta
  /** Golpes de TODOS los jugadores (id → hoyo → golpes): el match necesita al rival. */
  scoresPorJugador: Record<string, ScoresDeTarjeta | null | undefined>
  /** Hoyos de la ronda en orden de juego (`hoyosDeLaRonda`). */
  hoyos: readonly number[]
  parMap: Record<number, number>
  /**
   * Timba libre: hoyo desde el que el jugador se retiró (`VistaDelJuego.retiros`). Lo anotado desde ahí no va al
   * historial (`golpesHastaElRetiro`); el servidor lo conserva.
   */
  retiradoDesde?: number | null
  /** Golpes corregidos por el jugador en hoyos estimados (sólo índice; ver `tarjetaParaHistorial`). */
  correcciones?: Readonly<Record<number, number>>
  ratingsPorTee: RatingsPorTee
}

/**
 * Guarda UNA tarjeta en `historical_rounds`. FUENTE ÚNICA para los tres caminos
 * (scorer individual, scorer de grupo y "Guardar en mi historial"), así ninguno
 * se salta un paso: resultado del match y equipo (`contextoDeTarjeta`), ajuste
 * WHS de los hoyos que no se terminaron (concedidos, ganados sin terminar, no
 * jugados tras decidirse el match), tarjeta canónica, ratings, diferencial y
 * guardado (RPC `guardar_tarjeta_ronda_libre`, con la ronda tomada). Idempotente:
 * si la fila ya existe (23505: el jugador la cerró desde su teléfono, o es un
 * reintento) devuelve `duplicada` y la primera queda. Devuelve siempre el id de
 * la fila nueva. No lanza por errores de PostgREST.
 */
export async function guardarTarjetaEnHistorial(
  // Cliente completo: el match resuelve hoyos y course handicaps con las mismas
  // funciones que el scorer (`cargarHoyosDelScorer`, `courseHandicapsDeRonda`).
  supabase: SupabaseClient,
  input: GuardarTarjetaInput,
): Promise<ResultadoGuardarTarjeta> {
  // Nunca lanza: una lectura que falla (red) vuelve como `error` y el que llama
  // ofrece reintentar; un throw dejaba el botón "Guardando…" colgado para siempre.
  // El plazo no cancela el guardado: si igual llega, el reintento cae en 23505 (`duplicada`).
  // Timba: lo anotado desde el retiro no cuenta (el motor tampoco lo cuenta) y no llega al historial.
  const sinRetiro = { ...input, scores: golpesHastaElRetiro(input.scores, input.retiradoDesde, input.hoyos) }
  try {
    return await conTimeout(guardarTarjeta(supabase, sinRetiro), PLAZO_GUARDAR_TARJETA_MS)
  } catch (e) {
    const tarjeta = armarTarjetaHistorica({ scores: sinRetiro.scores, hoyos: input.hoyos, roundHoles: input.ronda.holes ?? 18, parMap: input.parMap })
    return { status: 'error', tarjeta, error: e instanceof Error ? e : new Error(String(e)) }
  }
}

/**
 * Adjusted Gross Score de la tarjeta que se guarda (#545). Índice para el tope:
 * el declarado en la tarjeta de la ronda, salvo un HCP a mano (vale solo para la
 * ronda: cuenta el índice propio, `indiceDeclaradoFueraDeLaRonda`) y, si no hay,
 * el del dueño de la fila el día de la ronda (`fetchIndiceParaTope` → `indiceDelDia`). El course handicap del tope
 * sale de los MISMOS ratings que el diferencial (`ratings`). Nunca lanza: si algo
 * falla se reporta y la ronda se guarda con el diferencial sobre el bruto.
 */
async function ajusteWHSDeLaFila(
  supabase: SupabaseClient,
  fila: FilaParaAjuste & { played_at: string },
  input: Pick<GuardarTarjetaInput, 'ronda' | 'jugador' | 'userId'>,
  ratings: RatingsDelTee,
): Promise<GrossAjustadoDeFila | null> {
  const enLaRonda = input.ronda.ronda_libre_jugadores?.find(j => j.id === input.jugador.id)?.handicap ?? null
  const delDiferencial = ratings.cr && ratings.slope
    ? { cr: Number(ratings.cr), slope: Number(ratings.slope), nineHoleRatings: ratings.nineHole }
    : undefined
  return grossAjustadoAlGuardar(supabase, fila, {
    indice: async () => fetchIndiceParaTope(supabase, input.userId, { playedAt: fila.played_at },
      await indiceDeclaradoFueraDeLaRonda(supabase, input.jugador.id, enLaRonda)),
    ratings: delDiferencial,
  }, { context: 'ronda-libre.tope-whs', meta: { rondaId: input.ronda.id } })
}

/**
 * El índice declarado que cuenta para el tope WHS: el de la fila, salvo que se le haya escrito el HCP a mano. Ese HCP
 * vale solo para la ronda (`indiceFueraDeLaRonda`): entonces cuenta su índice propio y, si no tenía, el de su perfil
 * del día (`fetchIndiceParaTope` con null). Base sin la migración 20261230120000, o la lectura falla o lanza: el de la
 * fila, como antes (el error se reporta, salvo la columna ausente). Nunca lanza: no le quita el tope a la tarjeta.
 */
async function indiceDeclaradoFueraDeLaRonda(
  supabase: SupabaseClient,
  jugadorId: string,
  enLaRonda: number | null,
): Promise<number | null> {
  let leido
  try {
    leido = await supabase
      .from('ronda_libre_jugadores')
      .select('hcp_a_mano, indice_propio')
      .eq('id', jugadorId)
      .maybeSingle()
  } catch (e) {
    void captureError(e, { context: 'ronda-libre.tope-whs.hcp-a-mano', level: 'warning', meta: { jugadorId } })
    return enLaRonda
  }
  const { data, error } = leido
  if (error) {
    if (!esColumnaAusente(error, 'hcp_a_mano') && !esColumnaAusente(error, 'indice_propio')) {
      void captureError(error, { context: 'ronda-libre.tope-whs.hcp-a-mano', level: 'warning', meta: { jugadorId } })
    }
    return enLaRonda
  }
  return data ? indiceFueraDeLaRonda({ ...data, handicap: enLaRonda }) : enLaRonda
}

async function guardarTarjeta(supabase: SupabaseClient, input: GuardarTarjetaInput): Promise<ResultadoGuardarTarjeta> {
  const { ronda, jugador } = input
  const roundHoles = ronda.holes ?? 18
  // Tarjeta de grupo de un torneo de práctica: no va al historial ni al índice. Sin poder leer el torneo no se guarda
  // como si contara: error reintentable (los tres caminos ofrecen reintentar), igual que cualquier lectura que falla.
  const { cuenta, deTorneo } = await leerTorneoDeLaTarjeta(supabase, ronda.id)
  if (cuenta !== true) {
    const tarjetaSinGuardar = armarTarjetaHistorica({ scores: input.scores, hoyos: input.hoyos, roundHoles, parMap: input.parMap })
    if (cuenta === false) return { status: 'no_cuenta', tarjeta: tarjetaSinGuardar }
    return { status: 'error', tarjeta: tarjetaSinGuardar, error: new Error('no se pudo leer el torneo de la tarjeta') }
  }
  const tee = teeDelJugador(jugador, ronda)
  // La ficha de SU género (#1055): la ronda apunta a la que eligió el creador, y en un grupo mixto un varón no puede
  // quedar medido con la carta DAMAS (ni una dama con la VARONES). Si cambia, de esa ficha salen el course_id, el
  // nombre, los ratings (de su tee verificado), el par por hoyo, el SI de los estimados y el catálogo del tope.
  // Las tarjetas de grupo de torneo NO cambian: su tee y su carta los resuelve el torneo (`players.genero`,
  // `teeDeLaTarjetaDeTorneo`) y el board tiene que coincidir con el historial.
  const leida = deTorneo
    ? { genero: null, ficha: null, fichaFallo: undefined, generoFallo: undefined }
    : await generoYFichaDeLaTarjeta(supabase, { ronda, userId: input.userId, tee, hoyos: input.hoyos })
  const propia = leida.ficha
  let { genero } = leida
  let fichaFallo = leida.fichaFallo === true
  // El perfil no contestó en el plazo corto de la ficha: se relee dentro del plazo del guardado. Si tampoco y el tee
  // tiene rating de un solo género, LANZA (error reintentable): guardar sin género mediría a una jugadora con el
  // rating de varones (#1236). Un tee con rating de ambos se mide igual sin saberlo. Su carta no se buscó, así que
  // tampoco se concluye «sin rating».
  if (leida.generoFallo) {
    try {
      genero = normalizeGender(await leerGeneroDelPerfil(supabase, input.userId, { lanzarSiFalla: true }))
      fichaFallo = genero != null
    } catch (e) {
      if (!ronda.course_id || !tee || await elGeneroDecideElRating(supabase, ronda.course_id, tee)) throw e
    }
  }
  const parMap = propia?.parMap ?? input.parMap
  const contexto = await contextoDeTarjeta(supabase, {
    ronda, jugadorId: jugador.id, scores: input.scores, scoresPorJugador: input.scoresPorJugador,
    hoyos: input.hoyos, parMap, fichaDelJugador: propia ? { hoyos: propia.hoyos, ratings: propia.ratings } : undefined, correcciones: input.correcciones,
  })
  const tarjeta = armarTarjetaHistorica({ scores: contexto.scores, hoyos: input.hoyos, roundHoles, parMap })
  if (tarjeta.holesPlayed === 0) return { status: 'sin_hoyos', tarjeta }

  let ratings = propia?.ratings
  if (!ratings) {
    const claveRatings = `${ronda.course_id ?? ''}|${tee}|${genero ?? ''}`
    ratings = input.ratingsPorTee.get(claveRatings)
    if (!ratings) {
      ratings = await fetchRatingsDelTee(supabase, ronda.course_id, tee, input.hoyos, genero, { noSeLeyoSuCarta: fichaFallo })
      input.ratingsPorTee.set(claveRatings, ratings)
    }
  }
  const filaBase = {
    ronda: propia ? { ...ronda, course_id: propia.courseId, course_name: propia.courseName } : ronda, userId: input.userId, jugadorId: jugador.id, tarjeta, tee, ratings,
    matchResult: contexto.matchResult, teamName: contexto.teamName, estimados: contexto.estimados,
  }
  // WHS 3.1: el diferencial sale del gross AJUSTADO, calculado sobre la MISMA fila
  // que se guarda y con la MISMA función que cualquier recálculo posterior. Sin
  // ajuste (bola compartida, falla al leer) queda el bruto: nunca baja el índice.
  const ajuste = await ajusteWHSDeLaFila(supabase, filaHistorialRondaLibre({ ...filaBase, diferencial: null }), input, ratings)
  const diferencial = diferencialDeTarjeta({
    grossAjustado: ajuste?.grossAjustado ?? tarjeta.totalGross,
    holesPlayed: tarjeta.holesPlayed,
    hoyosNoJugados: hoyosNoJugadosEstimados(contexto.estimados),
    hoyosJugados: hoyosConGolpes(tarjeta.scores, tarjeta.hoyos),
    ratings,
    bolaCompartida: isSharedBallFormat(ronda.formato_juego),
  })
  const fila = filaHistorialRondaLibre({
    ...filaBase, diferencial,
    ajusteWHS: ajuste ? { grossAjustado: ajuste.grossAjustado, metadata: ajuste.metadata } : null,
  })

  // Por RPC, no INSERT directo: `guardar_tarjeta_ronda_libre` toma la ronda FOR SHARE y así no se cruza con «Descartar
  // ronda» (que la toma FOR UPDATE): o el descarte ve esta tarjeta y no borra, o la ronda ya no está y no queda una
  // fila apuntando a una ronda borrada (P0001). Mismos permisos que la RLS (42501) y misma unicidad (23505).
  const { data, error } = await supabase.rpc('guardar_tarjeta_ronda_libre', { p_fila: fila })
  // Respaldo SOLO con PGRST202 (PostgREST no tiene el RPC: la migración aún no está aplicada). Más estricto que
  // `esFuncionInexistente` a propósito: un 42883 sólo puede venir de DENTRO del RPC ya instalado (una función que
  // él llama), y tomarlo como "no hay RPC" guardaría por INSERT directo saltándose el lock de la ronda.
  if (error?.code === 'PGRST202') return guardarSinRpc(supabase, fila, tarjeta, input.userId)
  if (error?.code === '23505') return { status: 'duplicada', tarjeta }
  if (error) return { status: 'error', tarjeta, error }
  return { status: 'insertada', tarjeta, id: typeof data === 'string' ? data : null }
}

/**
 * ¿La tarjeta de esta ronda libre cuenta para las estadísticas de quien la guarda? Una ronda libre suelta, sí. Una
 * tarjeta de grupo de torneo (`tournament_groups.ronda_libre_id`) cuenta si el torneo afecta estadísticas
 * (`torneoCuentaParaEstadisticas`, la misma regla que el camino de `rounds`). `null` = no se sabe: la lectura falló o
 * el grupo existe pero su torneo no se pudo leer (RLS). Se reporta: el que llama no la guarda.
 */
export async function fetchTarjetaCuentaParaEstadisticas(supabase: Client, rondaId: string): Promise<boolean | null> {
  return (await leerTorneoDeLaTarjeta(supabase, rondaId)).cuenta
}

/** `cuenta` como arriba; `deTorneo` = la ronda es la tarjeta de un grupo de torneo (aunque su torneo no se lea). */
async function leerTorneoDeLaTarjeta(supabase: Client, rondaId: string): Promise<{ cuenta: boolean | null; deTorneo: boolean }> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('tournament_id, tournaments(afecta_estadisticas)')
    .eq('ronda_libre_id', rondaId)
    .limit(1)
  if (error) {
    void captureError(error, { context: 'historial.torneo-de-la-tarjeta', level: 'warning', meta: { rondaId } })
    return { cuenta: null, deTorneo: false }
  }
  const grupo = ((data ?? []) as Array<{ tournament_id?: string | null; tournaments?: TorneoParaEstadisticas | TorneoParaEstadisticas[] | null }>)[0]
  if (!grupo) return { cuenta: true, deTorneo: false }
  const torneo = Array.isArray(grupo.tournaments) ? grupo.tournaments[0] : grupo.tournaments
  if (!torneo) {
    void captureError(new Error('tarjeta de grupo sin torneo legible'), {
      context: 'historial.torneo-de-la-tarjeta', level: 'warning', meta: { rondaId, torneoId: grupo.tournament_id ?? null },
    })
    return { cuenta: null, deTorneo: true }
  }
  return { cuenta: torneoCuentaParaEstadisticas(torneo), deTorneo: true }
}

/**
 * El RPC respondió P0001 = «ronda o jugador no encontrado», sin dejar fila. Puede ser la ronda descartada (o borrada
 * por un admin) mientras se guardaba, o la ronda en pie sin ese jugador: lo sacaron de la ronda (borrado del torneo
 * o retiro; mover de grupo no da P0001, la fila conserva su id). Por eso el llamador
 * confirma con `confirmarRondaBorrada` antes de limpiar nada o decir «Esta ronda ya no existe».
 */
export function esTarjetaDeRondaDescartada(r: ResultadoGuardarTarjeta): boolean {
  return r.status === 'error' && (r.error as { code?: unknown }).code === RONDA_ERRCODE.NOT_FOUND
}

/**
 * RESPALDO TEMPORAL: la base todavía no tiene `guardar_tarjeta_ronda_libre` (el código llegó a prod antes de que se
 * aprobara la migración 20261125120000). Sin esto nadie podría guardar su ronda. Es el INSERT directo de antes, con
 * los mismos permisos (RLS) y la misma unicidad (23505); solo vuelve la carrera con «Descartar ronda» que el RPC
 * cierra. Se reporta con `historial.respaldo_sin_rpc`: cuando deje de aparecer, este camino se borra.
 */
async function guardarSinRpc(
  supabase: Client, fila: ReturnType<typeof filaHistorialRondaLibre>, tarjeta: TarjetaHistorica, userId: string,
): Promise<ResultadoGuardarTarjeta> {
  void captureError(new Error('guardar_tarjeta_ronda_libre no existe: historial por INSERT directo'), {
    context: 'historial.respaldo_sin_rpc', level: 'warning', meta: { userId },
  })
  const { data, error } = await supabase.from('historical_rounds').insert(fila).select('id').single()
  if (error?.code === '23505') return { status: 'duplicada', tarjeta }
  if (error) return { status: 'error', tarjeta, error }
  return { status: 'insertada', tarjeta, id: (data?.id as string | undefined) ?? null }
}

/**
 * Los dos índices del perfil (para el aviso al finalizar): el de la Federación y
 * el Golfers+. Null si la lectura falló: el aviso no inventa un número.
 */
export async function fetchIndicesDeUsuario(supabase: Client, userId: string): Promise<IndicesDelJugador | null> {
  const { data, error } = await supabase.from('profiles').select('indice, indice_golfers').eq('id', userId).single()
  if (error || !data) return null
  return {
    federacion: (data.indice as number | null | undefined) ?? null,
    golfers: (data.indice_golfers as number | null | undefined) ?? null,
  }
}

/** SQLSTATE de Postgres: `insufficient_privilege`. Determinista: no se reintenta. */
export const PG_INSUFFICIENT_PRIVILEGE = '42501'

export interface RecalcularIndiceOptions {
  /** Intentos en total (backoff 1s, 2s, …). Default 1. */
  reintentos?: number
  context?: string
  level?: 'error' | 'warning'
  /** Se suma a `{ historicalUserId, attempts }`. */
  meta?: Record<string, unknown>
}

/**
 * Recalcula el Índice Golfers+ (RPC `calcular_indice_golfers`). Con
 * `reintentos` > 1 reintenta con backoff exponencial (1s, 2s, …) y reporta
 * sólo si agota los intentos. Devuelve si alguna llamada tuvo éxito.
 *
 * El RPC es SECURITY DEFINER sin `EXCEPTION WHEN OTHERS`: sus errores llegan
 * acá y se reportan siempre, nunca se tragan.
 */
export async function recalcularIndiceGolfers(
  supabase: Client,
  userId: string,
  opts: RecalcularIndiceOptions = {},
): Promise<boolean> {
  const reintentos = Math.max(1, opts.reintentos ?? 1)
  const reportar = (error: PostgrestError, attempts: number) => {
    void captureError(error, {
      context: opts.context ?? 'finalize-ronda.calcular_indice_golfers',
      level: opts.level ?? 'error',
      meta: { historicalUserId: userId, attempts, ...(opts.meta ?? {}) },
    })
  }
  for (let attempt = 0; attempt < reintentos; attempt++) {
    const { error } = await supabase.rpc('calcular_indice_golfers', { p_user_id: userId })
    if (!error) return true
    // Sin permiso (42501) es determinista: reintentar no cambia nada. Se
    // reporta de inmediato con los intentos que realmente se hicieron.
    if (error.code === PG_INSUFFICIENT_PRIVILEGE) {
      reportar(error, attempt + 1)
      return false
    }
    if (attempt < reintentos - 1) {
      await new Promise(r => setTimeout(r, 1000 * Math.pow(2, attempt)))
    } else {
      reportar(error, reintentos)
    }
  }
  return false
}

/**
 * Nivel del jugador = rondas de los últimos 90 días (`calcularNivel`), con
 * vigencia de 60 días. Los finalizadores lo disparan sin esperar. Sin conteo no se
 * escribe nada: `count ?? 0` dejaba en "Rookie" a quien reintentaba con mala señal.
 */
export async function actualizarNivelDelJugador(supabase: Client, userId: string): Promise<void> {
  const hace90 = new Date()
  hace90.setDate(hace90.getDate() - 90)
  const { count, error } = await supabase
    .from('historical_rounds')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('played_at', hace90.toISOString())
  if (error || count == null) return
  const nivel = calcularNivel(count)
  const expira = new Date()
  expira.setDate(expira.getDate() + 60)
  await supabase.from('profiles').update({
    nivel,
    nivel_updated_at: new Date().toISOString(),
    nivel_expires_at: expira.toISOString(),
  }).eq('id', userId)
}

/** Nombre del equipo del jugador en una ronda por equipos (va a `team_name`). */
export async function fetchNombreDeEquipoDelJugador(
  supabase: Client,
  rondaId: string,
  jugadorId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('ronda_equipo_jugadores')
    .select('ronda_equipos!inner(nombre)')
    .eq('jugador_id', jugadorId)
    .eq('ronda_equipos.ronda_id', rondaId)
    .limit(1)
    .single()
  const eq = data ? (data as Record<string, unknown>).ronda_equipos as { nombre?: string } | null : null
  return eq?.nombre ?? null
}

export interface ContextoDeTarjeta {
  /** Golpes listos para el historial (con los hoyos sin terminar ya estimados). */
  scores: ScoresDeTarjeta
  /** "Ganó 3&2" / "Perdió 1 UP" / "Empate" / "Sin terminar (2 UP)"; `null` fuera de match play. */
  matchResult: string | null
  teamName: string | null
  /** Hoyos cuyo score es una estimación WHS (van a `metadata.estimados`). */
  estimados: HoyoEstimado[]
}

/**
 * Lo que la tarjeta necesita de la RONDA y no sólo de los golpes del jugador:
 * el match play (mismo cálculo que el scorer: `matchDeLaRonda` con los hoyos de
 * la vuelta y el course handicap de scoring), el ajuste WHS de los hoyos que no
 * terminó (`ajustarTarjetaParaHistorial`) y el nombre del equipo. Sólo el match
 * play tiene hoyos concedidos: en el resto de formatos la tarjeta pasa tal cual.
 */
export async function contextoDeTarjeta(
  supabase: SupabaseClient,
  input: {
    ronda: RondaLibre
    jugadorId: string
    scores: ScoresDeTarjeta
    scoresPorJugador: Record<string, ScoresDeTarjeta | null | undefined>
    hoyos: readonly number[]
    parMap: Record<number, number>
    /**
     * La ficha del jugador si no es la de la ronda (#1055): par, SI y ratings de SUS estimados WHS (su CH completo sale
     * de ahí). El match y el rival siguen con la ficha de la ronda.
     */
    fichaDelJugador?: { hoyos: readonly HoyoDelMatch[]; ratings: RatingsDelTee }
    correcciones?: Readonly<Record<number, number>>
  },
): Promise<ContextoDeTarjeta> {
  const { ronda, jugadorId, scoresPorJugador, hoyos, parMap } = input
  const teamName = isTeamFormat(ronda.formato_juego)
    ? await fetchNombreDeEquipoDelJugador(supabase, ronda.id, jugadorId)
    : null
  if (ronda.formato_juego !== 'match_play') {
    return { scores: input.scores, matchResult: null, teamName, estimados: [] }
  }

  const { holeDataMap, finalParTotal } = await cargarHoyosDelScorer(supabase, ronda)
  const { courseHcpMap, courseHcpCompletoMap: completoDeLaRonda, indexByJugador, sinIndice } = await courseHandicapsDeRonda(supabase, ronda, finalParTotal, leerIndicesDelCliente(supabase))
  // Con ficha propia, el CH completo del DUEÑO (solo sus estimados) sale de su ficha; el del rival y el de juego del
  // match no se tocan. Si su rating no es creíble contra ese par, se queda el de la ronda.
  const propia = input.fichaDelJugador
  const chPropio = propia && !sinIndice.has(jugadorId)
    ? courseHcpConLaFicha(indexByJugador[jugadorId] ?? 0, propia.ratings, propia.hoyos, ronda.holes)
    : null
  const courseHcpCompletoMap = chPropio != null ? { ...completoDeLaRonda, [jugadorId]: chPropio } : completoDeLaRonda
  const tarjeta = tarjetaParaHistorial({
    ronda, jugadorId, scores: input.scores, scoresPorJugador, hoyos, parMap,
    hoyosConSi: Object.values(holeDataMap).map(h => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index })),
    handicapDeJuegoPorJugador: courseHcpMap, courseHcpPorJugador: courseHcpCompletoMap,
    sinIndice, correcciones: input.correcciones, hoyosDelJugador: propia?.hoyos,
  })
  return { ...tarjeta, teamName }
}

/**
 * Avisa al coach que hay una ronda nueva en el historial (no bloquea): el plan
 * aprende del resultado (plan-outcome, Cerebro v2). Fuente única para los
 * finalizadores.
 */
export function avisarAlCoachRondaNueva(historicalRoundId: string): void {
  void fetch('/api/coach/plan-outcome', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ historical_round_id: historicalRoundId }),
  }).catch(() => {})
}

/**
 * ¿La tarjeta de este jugador de ronda libre ya está en el historial de quien
 * consulta? Busca por `metadata.ronda_libre_jugador_id` (índice único). La RLS
 * own_rounds sólo deja ver lo propio. `null` si la lectura falló.
 */
export async function tarjetaYaEnMiHistorial(supabase: Client, jugadorId: string): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('historical_rounds')
    .select('id')
    .eq('metadata->>ronda_libre_jugador_id', jugadorId)
    .limit(1)
  if (error) return null
  return (data ?? []).length > 0
}

/**
 * Quien anota una ronda CERRADA tiene su tarjeta fuera de su historial (`tarjetaPropiaParaElHistorial` + no está en
 * `historical_rounds`): la ronda terminada se la ofrece. Decide si una tarjeta de copa cerrada (Finalizar, reabrir el
 * scorer, la cerró otro) lleva a la copa o a la ronda (Fable LB-I P1-1). Los equipos se leen SIEMPRE completos (un
 * celular puede tener solo los suyos, y el de club decide); los golpes de los `equiposEnPantalla` van encima de los
 * leídos, hoyo por hoyo (`equiposConGolpesEnPantalla`).
 * Una tarjeta de grupo de un torneo que no afecta estadísticas no se ofrece (`fetchTarjetaCuentaParaEstadisticas`).
 * Lectura fallida = true: como la ronda terminada, ante la duda se ofrece (el guardado vuelve a preguntar).
 */
export async function tengoTarjetaPorGuardar(
  supabase: Client,
  ronda: RondaParaElHistorial & { id: string },
  userId: string | null | undefined,
  equiposEnPantalla: readonly EquipoParaElHistorial[] = [],
): Promise<boolean> {
  if (!userId || !tarjetaVaAlHistorial(ronda.formato_juego ?? null)) return false
  if (!ronda.ronda_libre_jugadores.some(j => j.user_id === userId)) return false
  const leidos: readonly EquipoParaElHistorial[] = await fetchEquiposDelScorer(supabase, ronda as unknown as Parameters<typeof fetchEquiposDelScorer>[1])
  const mia = tarjetaPropiaParaElHistorial(ronda, userId, equiposConGolpesEnPantalla(leidos, equiposEnPantalla))
  if (!mia) return false
  const [cuenta, yaGuardada] = await Promise.all([
    fetchTarjetaCuentaParaEstadisticas(supabase, ronda.id), tarjetaYaEnMiHistorial(supabase, mia),
  ])
  return cuenta !== false && yaGuardada !== true
}

