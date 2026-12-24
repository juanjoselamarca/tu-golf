/**
 * src/lib/data/tournaments/tarjetas-que-anoto.ts
 *
 * Las tarjetas de grupo (`rondas_libres`) y el torneo al que pertenecen, vistas desde quien las anota.
 *
 * - `fetchTorneoDeLaTarjeta`: ¿esta ronda es la tarjeta de un grupo de torneo? El scorer lo necesita para dos cosas:
 *   el paso de hoyo sin valor por defecto (`usePasoDeHoyo`, LB-16) y la pestaña Leaderboard con TODAS las parejas del
 *   torneo, leída de `/live` igual que el espectador (LB-15).
 * - `fetchTarjetasQueAnoto`: las rondas en curso donde `admin_user_id` = yo (el anotador único de #941). La leen la
 *   portada y el en vivo del evento (`fetchPantallasQueAnotaEnElEvento`): cruza torneos, el 10-dic el anotador del Ryder
 *   (1-9) pasa al Padre-Hijo (10-18). Mi Golf decide su franja con sus propias rondas en juego y la misma regla
 *   (`tarjetaQueLeToca`).
 *
 * El vínculo ronda ↔ torneo es `tournament_groups.ronda_libre_id` (lo escribe `materializeGroupScorecard`).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { formatoRealDelTorneo, isMatchPlayFormat } from '@/golf/formats'
import { filtroQuienAnota } from '@/golf/ronda-libre/permisos'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'
import { jugadorFueraDelTorneo } from '@/golf/tournament-status'
import type { EstadoFueraDelRanking } from '@/golf/leaderboard/fuera-del-ranking'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { TorneoDeLaTarjetaParaNeto } from '@/golf/leaderboard/neto-en-vivo'
import { seAnotanJuntas, type TarjetaDeLaSalida } from '@/golf/torneo/salidas'
import { ladoDeLaCategoria, ladosDeLaCopa } from './copa'
import { tarjetaEsCruceDeLlave } from './cruce-de-la-tarjeta'

type Lector = Pick<SupabaseClient, 'from'>

export interface TorneoDeLaTarjeta {
  slug: string
  nombre: string
  /** Nombre del grupo de salida («Salida 3», «Match 2»). */
  grupo: string | null
}

/** Un inscrito del grupo con su tarjeta: para marcar «Se retiró» (WD) desde el scorer (frente D2). */
export interface InscritoDeLaTarjeta {
  /** `ronda_libre_jugadores.id` (la tarjeta). */
  jugadorRondaId: string
  /** `players.id` (la inscripción): lo que recibe `withdraw_player`. */
  playerId: string
  /** WD/DQ (`jugadorFueraDelTorneo`); null = compite. */
  fuera: EstadoFueraDelRanking | null
  /**
   * Lado de la copa (su categoría, `ladosDeLaCopa`): el anillo y el color del anotador de la copa, también sin señal
   * (viaja en la copia local). null = no se sabe (sin dos categorías, sin categoría o la lectura falló); falta en una
   * copia local anterior al anotador de la copa.
   */
  lado?: LadoDeCopa | null
}

/** Lo que el scorer sabe del torneo de su tarjeta. `inscritos` puede faltar en una copia local anterior al frente D2. */
export interface TorneoDeLaTarjetaEnElScorer extends TorneoDeLaTarjeta {
  /** `tournaments.id`: lo que recibe `/api/game`. Falta en una copia local anterior al frente D2. */
  torneoId?: string
  inscritos?: InscritoDeLaTarjeta[]
  /** `tournament_groups.id`: el match en la copa (`destinoDeLaTarjetaEnLaCopa`). Falta en una copia local anterior a LB-I. */
  grupoId?: string
  /** Formato del torneo (`formato_juego`, si no `format` legacy). Falta en una copia local anterior a LB-I. */
  formato?: string
  /** Los dos lados de la copa (`ladosDeLaCopa`: «Junior» / «Senior»); null = no es copa o no se leyeron. Falta en copias anteriores. */
  lados?: Record<LadoDeCopa, { nombre: string }> | null
  /** `tournaments.status` al leer la tarjeta (`netoEnVivoDeLaTarjeta`). Falta en copias anteriores. */
  estado?: string | null
  /** `tournaments.hole_count` (`netoEnVivoDeLaTarjeta`). Falta en copias anteriores. */
  hoyos?: number | null
  /**
   * La tarjeta es la de un cruce de una llave (`tarjetaEsCruceDeLlave`): sin terminar, el cierre no la rellena con par.
   * Solo lo trae `fetchTorneoDeLaTarjetaDelScorer` (si no pudo leerlo, queda sin el campo). En una tarjeta de match play
   * de torneo, que falte (lectura que falló, o copia local anterior al campo) es «no se sabe» (`cruceDeLlavePorConfirmar`),
   * nunca «no es».
   */
  esCruceDeLlave?: boolean
}

type InscripcionDeLaFila = { status: string | null; category_id?: string | null }
type FilaDelGrupoDelScorer = FilaGrupo & {
  id?: string | null
  tournament_group_players: Array<{ player_id: string | null; jugador_ronda_id: string | null; players: InscripcionDeLaFila | InscripcionDeLaFila[] | null }> | null
}

/** Lo que lee `fetchTorneoDeLaTarjeta`; la versión con lados agrega la categoría de cada inscrito y las del torneo. */
const COLUMNAS_TORNEO_DE_LA_TARJETA = 'id, ronda_libre_id, name, tournaments(id, slug, name, formato_juego, format, status, hole_count), tournament_group_players(player_id, jugador_ronda_id, players(status))'
const COLUMNAS_TORNEO_DE_LA_TARJETA_CON_LADOS = 'id, ronda_libre_id, name, tournaments(id, slug, name, formato_juego, format, status, hole_count, categories(id, name)), tournament_group_players(player_id, jugador_ronda_id, players(status, category_id))'

export interface TarjetaQueAnoto {
  rondaId: string
  codigo: string
  /** El torneo de la tarjeta; null = ronda libre suelta. */
  torneo: TorneoDeLaTarjeta | null
  /** La cancha (título cuando no es de torneo). */
  cancha: string | null
  /**
   * Con qué otras se anota en una pantalla (`pantallasDeLasTarjetas`, la misma regla que el scorer): el formato de la
   * ronda, el grupo con su hora de salida, su orden y el formato de su torneo. null = ronda libre suelta.
   */
  salida?: SalidaDeLaTarjetaQueAnoto | null
}

/** Lo de una tarjeta de grupo que decide su pantalla de salida (`src/lib/torneo/pantalla-de-la-salida.ts`). */
export interface SalidaDeLaTarjetaQueAnoto extends TarjetaDeLaSalida {
  /** `rondas_libres.formato_juego`. */
  formatoDeLaRonda: string | null
  /** `tournament_groups.id`. */
  grupoId: string
  /** `tournament_groups.sort_order`: el orden de salida. */
  orden: number | null
  /** Formato real del torneo (`formatoRealDelTorneo`). */
  formatoDelTorneo: string | null
}

type FilaGrupo = {
  ronda_libre_id: string | null
  name: string | null
  tournaments: { slug: string | null; name: string | null } | { slug: string | null; name: string | null }[] | null
}

function torneoDeLaFila(fila: FilaGrupo): TorneoDeLaTarjeta | null {
  const t = Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments
  if (!t?.slug) return null
  return { slug: t.slug, nombre: t.name ?? t.slug, grupo: fila.name ?? null }
}

type FilaGrupoDeLaLista = FilaGrupo & { id?: string | null; tee_time?: string | null; sort_order?: number | null }
type TorneoDeLaFilaDeLaLista = { formato_juego?: string | null; format?: string | null }

/** El grupo de cada ronda: su torneo y su salida (hora, orden, formato del torneo), por id de ronda. Un error de la base se propaga. */
async function gruposDeLasRondas(supabase: Lector, rondaIds: readonly string[]): Promise<Map<string, { torneo: TorneoDeLaTarjeta; fila: FilaGrupoDeLaLista }>> {
  const porRonda = new Map<string, { torneo: TorneoDeLaTarjeta; fila: FilaGrupoDeLaLista }>()
  if (rondaIds.length === 0) return porRonda
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, ronda_libre_id, name, tee_time, sort_order, tournaments(slug, name, formato_juego, format)')
    .in('ronda_libre_id', [...rondaIds])
  if (error) throw error
  for (const fila of (data ?? []) as unknown as FilaGrupoDeLaLista[]) {
    const torneo = torneoDeLaFila(fila)
    if (fila.ronda_libre_id && torneo) porRonda.set(fila.ronda_libre_id, { torneo, fila })
  }
  return porRonda
}

type FilaRondaQueAnoto = { id: string; codigo: string; course_name: string | null; formato_juego?: string | null; hoyo_inicio?: number | null; holes?: number | null }

function salidaDeLaTarjeta(ronda: FilaRondaQueAnoto, fila: FilaGrupoDeLaLista | undefined): SalidaDeLaTarjetaQueAnoto | null {
  if (!fila?.id) return null
  const t = (Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments) as TorneoDeLaFilaDeLaLista | null
  return {
    grupoId: fila.id, teeTime: fila.tee_time ?? null, orden: fila.sort_order ?? null,
    hoyoInicio: ronda.hoyo_inicio ?? null, holes: ronda.holes ?? null,
    formatoDeLaRonda: ronda.formato_juego ?? null, formatoDelTorneo: t ? formatoRealDelTorneo(t) : null,
  }
}

/** Error con código de PostgREST (`PGRST…`) o de Postgres (SQLSTATE de 5 caracteres): la base contestó y rechazó. */
function esRechazoDeLaBase(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' && (/^PGRST\d+$/.test(code) || /^[0-9A-Z]{5}$/.test(code))
}

/** Lado de un inscrito de la tarjeta; null si no se sabe (también en una copia local anterior, donde falta). */
export function ladoDelInscrito(torneo: TorneoDeLaTarjetaEnElScorer | null | undefined, jugadorRondaId: string): LadoDeCopa | null {
  return torneo?.inscritos?.find((i) => i.jugadorRondaId === jugadorRondaId)?.lado ?? null
}

const tarjetasSinLadosAvisadas = new Set<string>()
/** Grupos cuya lectura del cruce ya falló y se avisó (`fetchTorneoDeLaTarjetaDelScorer`). */
const crucesSinLeerAvisados = new Set<string>()

/**
 * El torneo de la tarjeta de grupo `rondaId`; null si es una ronda libre suelta. Un error de la base se PROPAGA:
 * «no pude preguntar» no es «no es de torneo» (viaja en la carga del scorer, `useRondaGrupoData`: si falla, falla la carga
 * y se reintenta con ella; nunca se toma como ronda libre).
 */
export async function fetchTorneoDeLaTarjeta(supabase: Lector, rondaId: string): Promise<TorneoDeLaTarjetaEnElScorer | null> {
  const leer = (columnas: string) => supabase.from('tournament_groups').select(columnas).eq('ronda_libre_id', rondaId).limit(1)
  // Con lados (la categoría de cada inscrito). Si esa lectura falla (permiso de columna, RLS), se lee sin ellos: el lado
  // es un color, y por él nunca cae la carga del scorer. El error de la lectura de siempre sí se propaga.
  let { data, error } = await leer(COLUMNAS_TORNEO_DE_LA_TARJETA_CON_LADOS)
  // Solo un rechazo de la base (permiso, RLS, columna) se reintenta sin lados; un error de red se propaga como siempre.
  if (error && esRechazoDeLaBase(error)) {
    // Sin lados el anotador pierde los colores del equipo: que se sepa (un permiso de columna que cambió en prod).
    const e = error as { code?: string; message?: string }
    // Una vez por tarjeta y sesión: se relee en cada desbloqueo, y un permiso caído no debe mandar un aviso por cada uno.
    if (!tarjetasSinLadosAvisadas.has(rondaId)) {
      tarjetasSinLadosAvisadas.add(rondaId)
      void captureError(new Error(`tarjeta sin lados de la copa: ${e.code ?? ''} ${e.message ?? ''}`.trim()), {
        context: 'scorer.copa.lados', level: 'warning', meta: { rondaId },
      })
    }
    ;({ data, error } = await leer(COLUMNAS_TORNEO_DE_LA_TARJETA))
  }
  if (error) throw error
  const fila = ((data ?? []) as unknown as FilaDelGrupoDelScorer[])[0]
  const torneo = fila ? torneoDeLaFila(fila) : null
  if (!fila || !torneo) return null
  const t = (Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments) as
    { id?: string; formato_juego?: string | null; format?: string | null; status?: string | null; hole_count?: number | null; categories?: Array<{ id: string; name: string }> | null } | null
  const lados = Array.isArray(t?.categories) ? ladosDeLaCopa(t.categories) : null
  const inscritos: InscritoDeLaTarjeta[] = []
  for (const tgp of fila.tournament_group_players ?? []) {
    if (!tgp.player_id || !tgp.jugador_ronda_id) continue
    const inscripcion = Array.isArray(tgp.players) ? tgp.players[0] : tgp.players
    const status = inscripcion?.status ?? null
    inscritos.push({
      jugadorRondaId: tgp.jugador_ronda_id, playerId: tgp.player_id, fuera: jugadorFueraDelTorneo(status) ? (status as EstadoFueraDelRanking) : null,
      lado: ladoDeLaCategoria(inscripcion?.category_id, lados),
    })
  }
  const torneoId = t?.id
  // Formato real del torneo (fuente única, la misma que usa el en vivo para mostrar la copa).
  const formato = t ? formatoRealDelTorneo(t) : null
  return {
    ...torneo, ...(torneoId ? { torneoId } : {}), inscritos,
    ...(fila.id ? { grupoId: fila.id } : {}), ...(formato ? { formato } : {}),
    lados: lados ? { A: { nombre: lados.A.nombre }, B: { nombre: lados.B.nombre } } : null,
    ...(t?.status ? { estado: t.status } : {}), ...(t?.hole_count ? { hoyos: t.hole_count } : {}),
  }
}

/**
 * `fetchTorneoDeLaTarjeta` para los scorers: agrega si la tarjeta es la de un cruce de llave (`esCruceDeLlave`). Una
 * lectura más solo en una tarjeta de match play de torneo (las llaves son de match play). Si esa lectura falla, la carga
 * NO se cae (una copa sin llave seguía sin poder anotar, Fable v2 P2-1): va a Sentry y el torneo vuelve SIN
 * `esCruceDeLlave`, que es «no se sabe» (`cruceDeLlavePorConfirmar`): el cierre de un match sin terminar relee y, si
 * sigue sin saberse, no cierra. Nunca «no es llave». `conPlazo` envuelve CADA lectura
 * (el `paso` del scorer de grupo, el `conTimeout` del individual): la del cruce tiene su propio plazo y no se come el de
 * la del torneo (Fable v1 P2-3). Los avisos del servidor (push) usan `fetchTorneoDeLaTarjeta` y no pagan esta lectura.
 */
export async function fetchTorneoDeLaTarjetaDelScorer(
  supabase: Lector,
  rondaId: string,
  conPlazo: <T>(leer: (cliente: Lector) => PromiseLike<T>) => PromiseLike<T> = leer => leer(supabase),
): Promise<TorneoDeLaTarjetaEnElScorer | null> {
  const torneo = await conPlazo(c => fetchTorneoDeLaTarjeta(c, rondaId))
  if (!torneo?.grupoId || !isMatchPlayFormat(torneo.formato)) return torneo
  const grupoId = torneo.grupoId
  try {
    return { ...torneo, esCruceDeLlave: await conPlazo(c => tarjetaEsCruceDeLlave(c, grupoId)) }
  } catch (e) {
    // El scorer de grupo relee cada pocos segundos mientras no se sabe: un aviso por grupo, no uno por lectura.
    if (!crucesSinLeerAvisados.has(grupoId)) {
      crucesSinLeerAvisados.add(grupoId)
      void captureError(e instanceof Error ? e : new Error(String(e)), { context: 'scorer.cruce-de-la-tarjeta', level: 'warning', meta: { rondaId, grupoId } })
    }
    return torneo
  }
}

/**
 * El scorer no sabe si la tarjeta es la de un cruce de llave: el torneo no se leyó (`undefined`) o es una tarjeta de
 * match play de torneo sin `esCruceDeLlave` (copia local anterior al campo). Un cierre que dependa de eso (rellenar
 * con par un match sin terminar) espera a releer; null (ronda libre suelta) sí se sabe.
 */
export function cruceDeLlavePorConfirmar(torneo: TorneoDeLaTarjetaEnElScorer | null | undefined): boolean {
  if (torneo === undefined) return true
  return torneo != null && !!torneo.grupoId && isMatchPlayFormat(torneo.formato) && typeof torneo.esCruceDeLlave !== 'boolean'
}

/**
 * El torneo de una ronda para el neto en vivo de la copa (`netoEnVivoDeLaTarjeta`): formato real, estado y hoyos.
 * null = la ronda no es de ningún grupo de torneo. La lee la vista en vivo de la ronda (`cargarRondaLibreEnVivo`,
 * cliente anónimo: las columnas son públicas). Un error de la base se LANZA: «no pude leer» no es «no hay torneo».
 * La vista lo atrapa y omite `torneo` de la respuesta, así el visor conserva el último torneo bueno.
 */
export async function fetchTorneoParaNetoDeLaRonda(supabase: Lector, rondaId: string): Promise<TorneoDeLaTarjetaParaNeto | null> {
  const { data, error } = await supabase.from('tournament_groups')
    .select('tournaments(formato_juego, format, status, hole_count)').eq('ronda_libre_id', rondaId).limit(1)
  if (error) throw error
  const fila = ((data ?? []) as Array<{ tournaments: TorneoDeLaFilaParaNeto | TorneoDeLaFilaParaNeto[] | null }>)[0]
  const t = fila ? (Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments) : null
  if (!t) return null
  return { formato: formatoRealDelTorneo(t), estado: t.status ?? null, hoyos: t.hole_count ?? null }
}
type TorneoDeLaFilaParaNeto = { formato_juego?: string | null; format?: string | null; status?: string | null; hole_count?: number | null }

/** Lo mínimo de la ronda de un código para decidir si su scorer es el de la salida de la copa. null = no existe. */
export async function fetchRondaDelCodigo(supabase: Lector, codigo: string): Promise<{ id: string; formato: string | null; estado: string | null } | null> {
  const { data, error } = await supabase.from('rondas_libres').select('id, formato_juego, estado').eq('codigo', codigo).limit(1)
  if (error) throw error
  const r = ((data ?? []) as Array<{ id: string; formato_juego: string | null; estado: string | null }>)[0]
  return r ? { id: r.id, formato: r.formato_juego, estado: r.estado } : null
}

/** Una tarjeta de grupo de la salida del anotador (`fetchTarjetasDeMiSalida`). */
export interface TarjetaDeMiSalida {
  rondaId: string
  codigo: string
  /** `tournament_groups.id`. */
  grupoId: string
  /** Nombre del grupo («Match 3»). */
  grupo: string | null
  /** `rondas_libres.estado`: cualquiera (una cerrada sigue en la pantalla de su salida, como «Finalizado»). */
  estado: string | null
}

type FilaDeLaSalida = {
  id: string
  name: string | null
  tee_time: string | null
  tournament_id: string
  rondas_libres: FilaRondaDeLaSalida | FilaRondaDeLaSalida[] | null
}
type FilaRondaDeLaSalida = { id: string; codigo: string; estado: string | null; hoyo_inicio: number | null; holes: number | null; formato_juego: string | null }

const COLUMNAS_DE_LA_SALIDA = 'id, name, tee_time, tournament_id, rondas_libres!inner(id, codigo, estado, hoyo_inicio, holes, formato_juego)'

/**
 * Las tarjetas que `userId` anota (`filtroQuienAnota`, en cualquier estado) en la salida de la tarjeta `rondaId`: la suya
 * y las de los grupos que salen con ella y juegan los mismos hoyos (`seAnotanJuntas`), en el orden de salida
 * (`sort_order`). Solo las del mismo formato de juego que la propia: en una copa, el grupo que no es un par (jugador
 * suelto, tarjeta stroke play) se anota en el scorer de siempre, no en la pantalla de los matches (que muestra dos
 * jugadores por tarjeta y no ofrece retiro). Sin hora de salida, solo la propia. Vacío si `rondaId` no es una tarjeta de grupo que anota
 * `userId`. Un error de la base se propaga (quien la usa cae a la tarjeta sola).
 */
export async function fetchTarjetasDeMiSalida(supabase: Lector, userId: string, rondaId: string): Promise<TarjetaDeMiSalida[]> {
  const quienAnota = Object.fromEntries(Object.entries(filtroQuienAnota(userId)).map(([c, v]) => [`rondas_libres.${c}`, v]))
  const { data: propia, error } = await supabase
    .from('tournament_groups')
    .select(COLUMNAS_DE_LA_SALIDA)
    .eq('ronda_libre_id', rondaId)
    .match(quienAnota)
    .limit(1)
  if (error) throw error
  const ancla = ((propia ?? []) as unknown as FilaDeLaSalida[])[0]
  const rondaDe = (f: FilaDeLaSalida) => (Array.isArray(f.rondas_libres) ? f.rondas_libres[0] : f.rondas_libres) ?? null
  const comoTarjeta = (f: FilaDeLaSalida): TarjetaDeMiSalida | null => {
    const r = rondaDe(f)
    return r ? { rondaId: r.id, codigo: r.codigo, grupoId: f.id, grupo: f.name, estado: r.estado } : null
  }
  if (!ancla || !rondaDe(ancla)) return []
  const unaSola = [comoTarjeta(ancla) as TarjetaDeMiSalida]
  if (ancla.tee_time == null) return unaSola
  const { data: salida, error: e2 } = await supabase
    .from('tournament_groups')
    .select(COLUMNAS_DE_LA_SALIDA)
    .eq('tournament_id', ancla.tournament_id)
    .eq('tee_time', ancla.tee_time)
    .match(quienAnota)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
  if (e2) throw e2
  const deLaSalida = (f: FilaDeLaSalida) => {
    const r = rondaDe(f)
    return r ? { teeTime: f.tee_time, hoyoInicio: r.hoyo_inicio, holes: r.holes } : null
  }
  const delAncla = deLaSalida(ancla)
  const formatoDelAncla = rondaDe(ancla)?.formato_juego ?? null
  const filas = ((salida ?? []) as unknown as FilaDeLaSalida[]).filter((f) => {
    if (f.id === ancla.id) return true
    const d = deLaSalida(f)
    return d != null && delAncla != null && seAnotanJuntas(delAncla, d) && (rondaDe(f)?.formato_juego ?? null) === formatoDelAncla
  })
  const tarjetas = filas.map(comoTarjeta).filter((t): t is TarjetaDeMiSalida => t != null)
  // La propia siempre está (la segunda lectura podría no traerla si cambió entre medio).
  return tarjetas.some((t) => t.rondaId === rondaId) ? tarjetas : unaSola
}

/**
 * ¿`codigo` es una tarjeta de grupo del torneo `torneoId` que anota `userId` (`filtroQuienAnota`, en cualquier estado)?
 * El en vivo lo pregunta al volver de finalizar (`?tarjeta=<código>` en la URL): solo entonces le ofrece al anotador su
 * siguiente tarjeta de OTRO torneo del evento (`siguientePasoDelAnotador`). La URL sola no basta: un enlace copiado con
 * el código haría aparecer «Anotar» a un anotador que en este torneo no anota. Un error de la base se propaga.
 */
export async function fetchAnotaLaTarjetaDelTorneo(supabase: Lector, userId: string, codigo: string, torneoId: string): Promise<boolean> {
  const quienAnota = Object.fromEntries(Object.entries(filtroQuienAnota(userId)).map(([c, v]) => [`rondas_libres.${c}`, v]))
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, rondas_libres!inner(id)')
    .eq('tournament_id', torneoId)
    .eq('rondas_libres.codigo', codigo)
    .match(quienAnota)
    .limit(1)
  if (error) throw error
  return (data ?? []).length > 0
}

/** Tope de tarjetas que se listan: un anotador del LB Open tiene 2; más que esto es basura vieja. */
export const MAX_TARJETAS_QUE_ANOTO = 10

/**
 * «Tus tarjetas»: rondas EN CURSO que anota `userId` (`anotaLaRonda`: modo admin y `admin_user_id`), las de torneo primero y, dentro, la más reciente
 * arriba. Un error de la base se propaga (Mi Golf lo captura y no muestra la sección).
 *
 * `torneoIds`: solo las tarjetas de grupo de esos torneos (la portada /evento/[slug] pide las de sus dos torneos). El
 * filtro va en la consulta (join con `tournament_groups`), así el tope no se gasta en tarjetas de otros torneos.
 * Lista vacía = ninguna tarjeta, sin consultar.
 */
export async function fetchTarjetasQueAnoto(
  supabase: Lector,
  userId: string,
  opciones: { torneoIds?: readonly string[] } = {},
): Promise<TarjetaQueAnoto[]> {
  const { torneoIds } = opciones
  if (torneoIds && torneoIds.length === 0) return []
  const columnas: string = torneoIds
    ? 'id, codigo, course_name, created_at, formato_juego, hoyo_inicio, holes, tournament_groups!inner(tournament_id)'
    : 'id, codigo, course_name, created_at, formato_juego, hoyo_inicio, holes'
  const base = supabase
    .from('rondas_libres')
    .select(columnas)
    // El anotador de la tarjeta: la regla de `anotaLaRonda` como filtro (`filtroQuienAnota`), solo en curso.
    .match(filtroQuienAnota(userId))
    .eq('estado', RONDA_EN_CURSO)
  const filtrada = torneoIds ? base.in('tournament_groups.tournament_id', [...torneoIds]) : base
  const { data, error } = await filtrada
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .limit(MAX_TARJETAS_QUE_ANOTO)
  if (error) throw error
  const filas = (data ?? []) as unknown as FilaRondaQueAnoto[]
  const grupos = await gruposDeLasRondas(supabase, filas.map(f => f.id))
  return ordenarTarjetasQueAnoto(filas.map(f => {
    const g = grupos.get(f.id)
    return { rondaId: f.id, codigo: f.codigo, torneo: g?.torneo ?? null, cancha: f.course_name, salida: g ? salidaDeLaTarjeta(f, g.fila) : null }
  }))
}

/** Las de torneo primero (el día del evento son las que importan); el resto del orden (reciente arriba) se respeta. */
export function ordenarTarjetasQueAnoto(tarjetas: readonly TarjetaQueAnoto[]): TarjetaQueAnoto[] {
  return [...tarjetas.filter(t => t.torneo), ...tarjetas.filter(t => !t.torneo)]
}

/**
 * Adónde lleva «Anotar» de una tarjeta: al scorer de grupo, que es el de toda tarjeta en modo admin (`anotaLaRonda`);
 * si la ronda resulta individual sin modo admin, el propio scorer redirige (`useRondaGrupoData`).
 */
export function rutaDeLaTarjeta(codigo: string): string {
  return `/ronda-libre/${encodeURIComponent(codigo)}/score-grupo`
}
