/**
 * View-models de Mi Golf (rediseño 9-dic-2026): transforman lo que carga `cargarMiGolf`
 * en el modelo de cada bloque de las tres pestañas (Resumen · Rondas · Torneos).
 *
 * Puros: sin I/O, sin React; `ahora` entra por parámetro. Cada bloque tiene su estado de
 * error propio (el bloque de datos del que depende falló) distinto del vacío: la vista
 * nunca dice "aún no tienes rondas" porque una lectura se cayó.
 *
 * No calculan golf: llaman a las fuentes canónicas (categoría, tendencia, serie, conteo,
 * club oficial, en juego, estado del vínculo FedeGolf, estado del torneo).
 *
 * Índices (decisión de Juanjo, 9-dic-2026): Mi Golf muestra LOS DOS, cada uno rotulado y
 * con su «Actualizado …»: Golfers+ (`profiles.indice_golfers`) y FedeGolf
 * (`fedegolf_credentials.ultimo_indice`). La línea del gráfico es el Golfers+; la
 * categoría, la del FedeGolf (sin vínculo, la del Golfers+): `categoriaDelJugador`.
 */
import type { DatosMiGolf, RondaMiGolf } from '@/lib/data/mi-golf'
import type { TarjetaFedegolf } from '@/lib/data/fedegolf-tarjetas'
import type { Tournament } from './types'
import { indiceVisible, type IndiceVisible } from '@/golf/core/indice-visible'
import { categoriaDelJugador, type Nivel, type FuenteDeCategoria } from '@/golf/stats/categoria'
import { calcularTendencia, textoDeTendencia, sentidoDelDiferencial } from '@/golf/stats/tendencia-diferencial'
import { serieDeDiferenciales, rangoYDelGrafico, type PuntoDiferencial } from '@/golf/stats/serie-diferenciales'
import { agregarRondas, contarHoyoAHoyo, type BestRound, type ConteoHoyoAHoyo, type MotivoFueraDeNumeros } from '@/golf/stats/rondas-normalizadas'
import { historialStatsDeRondas } from '@/golf/stats/historial'
import { clubOficial, monogramaDelClub, type ClubOficial } from '@/golf/courses/club-oficial'
import { elegirEnJuego, type CandidatoEnJuego } from '@/golf/ronda-libre/en-juego'
import { etiquetaDeDias } from '@/golf/torneo/etiqueta-de-dias'
import type { EstadoDelTorneo } from '@/golf/tournament-live-status'
import { estadoFedegolf, textoActualizado, type EstadoFedegolf } from '@/lib/fedegolf/estado-vinculo'
import { enrichPlaying, enrichOrganizing, buildFinalizados, proximoTorneo } from './dashboard-derive'

/** Un bloque de la vista: su modelo, o error (el dato del que depende no se pudo leer). */
export type BloqueVM<T> = ({ estado: 'ok' } & T) | { estado: 'error' }

const ERROR = { estado: 'error' } as const

/** Rótulo de la categoría cuando sale del índice FedeGolf (decisión de Juanjo, 9-dic). */
export const ROTULO_CATEGORIA_FEDEGOLF = 'según tu índice FedeGolf'

/** El club de una cancha como se muestra: nombre oficial FedeGolf y su monograma. */
export interface ClubVM extends ClubOficial {
  monograma: string
}

function clubVM(courseName: string | null | undefined, clubIdFedegolf?: number | null): ClubVM {
  const club = clubOficial(courseName, { clubIdFedegolf })
  return { ...club, monograma: monogramaDelClub(club.nombre) }
}

// ─── Índices del hero ─────────────────────────────────────────────────────────

export interface IndiceConFecha {
  indice: IndiceVisible
  /** «Actualizado hoy / ayer / hace N días / el 3 dic» (`textoActualizado`); null sin fecha o sin índice. */
  actualizado: string | null
}

export type IndiceGolfersVM = BloqueVM<IndiceConFecha>

export type IndiceFedegolfVM =
  | { estado: 'error' }
  /** Sin vínculo: el hero muestra solo el Golfers+ (y el panel FedeGolf invita a vincular). */
  | { estado: 'no_vinculado' }
  | ({ estado: 'ok'; vinculo: Exclude<EstadoFedegolf['estado'], 'no_vinculado'> } & IndiceConFecha)

/** El número FedeGolf que se muestra en cada estado del vínculo: el último conocido si no hay otro. */
function numeroFedegolf(e: EstadoFedegolf): number | null {
  switch (e.estado) {
    case 'no_vinculado': return null
    case 'requiere_reconexion':
    case 'sin_indice_vigente': return e.ultimoIndice
    default: return e.indice
  }
}

function indiceGolfersVM(perfil: DatosMiGolf['perfil'], ahora: Date): IndiceGolfersVM {
  if (!perfil.ok) return ERROR
  const indice = indiceVisible({ indice: perfil.data.indiceGolfers })
  return {
    estado: 'ok',
    indice,
    actualizado: indice.estado === 'con-indice' ? textoActualizado(perfil.data.indiceGolfersActualizado, ahora) : null,
  }
}

function indiceFedegolfVM(e: EstadoFedegolf | null, ahora: Date): IndiceFedegolfVM {
  if (!e) return ERROR
  if (e.estado === 'no_vinculado') return { estado: 'no_vinculado' }
  const indice = indiceVisible({ indice: numeroFedegolf(e) })
  const actualizado =
    indice.estado !== 'con-indice' ? null
      : e.estado === 'sin_indice_vigente' ? textoActualizado(null, ahora, e.desde)
        : textoActualizado(e.ultimoSync, ahora)
  return { estado: 'ok', vinculo: e.estado, indice, actualizado }
}

// ─── Categoría y banda ────────────────────────────────────────────────────────

export type CategoriaVM =
  | { estado: 'error' }
  | { estado: 'sin-indice' }
  | { estado: 'ok'; nivel: Nivel; fuente: FuenteDeCategoria; /** «según tu índice FedeGolf» o null. */ rotuloFuente: string | null }

/**
 * La categoría necesita saber si hay índice FedeGolf: si el vínculo no se pudo leer, no se
 * cae al Golfers+ (mostraría la categoría equivocada a quien está vinculado).
 */
function categoriaVM(perfil: DatosMiGolf['perfil'], e: EstadoFedegolf | null): CategoriaVM {
  if (!e) return ERROR
  const indiceFedegolf = numeroFedegolf(e)
  if (indiceFedegolf == null && !perfil.ok) return ERROR
  const c = categoriaDelJugador({ indiceFedegolf, indiceGolfers: perfil.ok ? perfil.data.indiceGolfers : null })
  if (!c) return { estado: 'sin-indice' }
  return { estado: 'ok', nivel: c.nivel, fuente: c.fuente, rotuloFuente: c.fuente === 'fedegolf' ? ROTULO_CATEGORIA_FEDEGOLF : null }
}

// ─── Gráfico de diferenciales y tendencia ────────────────────────────────────

export type GraficoVM =
  | { estado: 'error' }
  /** Menos de MINIMO_PUNTOS_DEL_GRAFICO rondas que cuentan: se dice con texto, sin gráfico. */
  | { estado: 'insuficiente' }
  | {
      estado: 'ok'
      puntos: PuntoDiferencial[]
      /** Línea de referencia = índice Golfers+ (null si no tiene). */
      referencia: number | null
      rangoY: { min: number; max: number }
    }

function graficoVM(rondas: DatosMiGolf['rondas'], golfers: IndiceGolfersVM, ahora: Date): GraficoVM {
  if (!rondas.ok) return ERROR
  const puntos = serieDeDiferenciales(rondas.data.paraIndice, undefined, ahora.getTime())
  if (!puntos) return { estado: 'insuficiente' }
  const referencia = golfers.estado === 'ok' && golfers.indice.estado === 'con-indice' ? golfers.indice.valor : null
  const rangoY = rangoYDelGrafico(puntos.map((p) => p.diferencial), referencia)
  return rangoY ? { estado: 'ok', puntos, referencia, rangoY } : { estado: 'insuficiente' }
}

export type TendenciaVM =
  | { estado: 'error' }
  /** Menos de 3 rondas por ventana: no hay tendencia (no se dice nada). */
  | { estado: 'sin-tendencia' }
  | { estado: 'ok'; texto: string; /** Hacia dónde va el DIFERENCIAL (el ícono); 'estable' = sin flecha. */ sentido: 'sube' | 'baja' | 'estable' }

function tendenciaVM(rondas: DatosMiGolf['rondas'], ahora: Date): TendenciaVM {
  if (!rondas.ok) return ERROR
  const t = calcularTendencia(rondas.data.paraIndice, ahora.getTime())
  const texto = textoDeTendencia(t)
  const sentido = sentidoDelDiferencial(t)
  return texto && sentido ? { estado: 'ok', texto, sentido } : { estado: 'sin-tendencia' }
}

// ─── Última ronda ─────────────────────────────────────────────────────────────

export interface UltimaRondaModelo {
  id: string
  club: ClubVM
  fecha: string
  tee: string | null
  /** 18, 9 o null (parcial). */
  hoyos: 18 | 9 | null
  gross: number
  /** null si la ronda queda fuera de números (scramble, match play, parcial, imposible). */
  vsPar: number | null
  diferencial: number | null
  fueraDePromedios: MotivoFueraDeNumeros | null
  /** Carga «solo total»: sin hoyo a hoyo (no hay tarjeta que expandir). */
  soloTotal: boolean
  /** Tarjeta por posición y su par (para `Scorecard`). */
  tarjeta: (number | null)[]
  pares: (number | null)[]
  hoyosEstimados: number[]
  /** Eagles…doble+ de la tarjeta; null si sus hoyos no cuentan. */
  conteo: ConteoHoyoAHoyo | null
}

export type UltimaRondaVM = { estado: 'error' } | { estado: 'vacio' } | ({ estado: 'ok' } & UltimaRondaModelo)

function ultimaRondaVM(rondas: DatosMiGolf['rondas']): UltimaRondaVM {
  if (!rondas.ok) return ERROR
  const r: RondaMiGolf | undefined = rondas.data.normalizadas[0]
  if (!r) return { estado: 'vacio' }
  const cuenta = r.fueraDePromedios == null
  return {
    estado: 'ok',
    id: r.id,
    club: clubVM(r.course_name, r.clubIdFedegolf),
    fecha: r.played_at,
    tee: r.tee,
    hoyos: r.bucket,
    gross: r.total_gross,
    vsPar: cuenta ? r.vsPar : null,
    diferencial: cuenta ? r.diferencial : null,
    fueraDePromedios: r.fueraDePromedios,
    soloTotal: r.tarjeta.every((s) => s == null),
    tarjeta: r.tarjeta,
    pares: r.pares,
    hoyosEstimados: r.hoyosEstimados,
    conteo: r.cuentaHoyoAHoyo ? contarHoyoAHoyo([r]) : null,
  }
}

// ─── Panel FedeGolf ───────────────────────────────────────────────────────────

export interface TarjetaFedegolfVM {
  id: string
  club: ClubVM
  fecha: string
  gross: number | null
  diferencial: number | null
}

export type PanelFedegolfVM =
  | { estado: 'error' }
  | {
      estado: 'ok'
      /** no_vinculado · requiere_reconexion · sin_indice_vigente · vinculado_sin_tarjetas · vinculado ("sincronizando" lo pone el cliente). */
      vinculo: EstadoFedegolf
      /** Las últimas tarjetas; error si no se pudieron leer (no se afirma "sin tarjetas"). */
      tarjetas: BloqueVM<{ filas: TarjetaFedegolfVM[] }>
      /** «Actualizado …» de las tarjetas (`ultimo_sync_tarjetas`). */
      actualizado: string | null
    }

const tarjetaFedegolfVM = (t: TarjetaFedegolf): TarjetaFedegolfVM => ({
  id: t.id, club: clubVM(t.course_name), fecha: t.played_at, gross: t.total_gross, diferencial: t.diferencial,
})

function panelFedegolfVM(datos: DatosMiGolf, e: EstadoFedegolf | null, ahora: Date): PanelFedegolfVM {
  if (!e || !datos.fedegolf.ok) return ERROR
  const t = datos.tarjetasFedegolf
  return {
    estado: 'ok',
    vinculo: e,
    tarjetas: t.ok ? { estado: 'ok', filas: t.data.map(tarjetaFedegolfVM) } : ERROR,
    actualizado: e.estado === 'no_vinculado' ? null : textoActualizado(datos.fedegolf.data.ultimoSyncTarjetas, ahora),
  }
}

// ─── En juego ─────────────────────────────────────────────────────────────────

export type EnJuegoVM =
  | { estado: 'error' }
  | { estado: 'nada' }
  | { estado: 'ok'; tipo: 'ronda'; id: string; codigo: string; club: ClubVM; formatoJuego: string | null; holes: number | null; anoto: boolean }
  | { estado: 'ok'; tipo: 'torneo'; id: string; slug: string; nombre: string }

/**
 * La franja «en juego · Seguir» (Resumen y Rondas). Lo que sí se leyó se ofrece; si no hay
 * nada en juego pero alguna fuente falló, no se sabe: error, no "nada".
 */
function enJuegoVM(datos: DatosMiGolf, ahora: Date): EnJuegoVM {
  const rondas = datos.rondasEnJuego.ok ? datos.rondasEnJuego.data : []
  const candidatos: CandidatoEnJuego[] = [
    ...rondas.map((r): CandidatoEnJuego => ({ tipo: 'ronda', id: r.id, codigo: r.codigo, courseName: r.courseName, estado: r.estado, fecha: r.fecha, anoto: r.anoto })),
    ...(datos.torneosQueJuego.ok ? enrichPlaying(datos.torneosQueJuego.data, ahora.getTime()) : []).map(
      (t): CandidatoEnJuego => ({ tipo: 'torneo', id: t.id, slug: t.slug, nombre: t.name, estado: t.estado })),
  ]
  const elegido = elegirEnJuego(candidatos, ahora)
  if (!elegido) return datos.rondasEnJuego.ok && datos.torneosQueJuego.ok ? { estado: 'nada' } : ERROR
  if (elegido.tipo === 'torneo') return { estado: 'ok', tipo: 'torneo', id: elegido.id, slug: elegido.slug, nombre: elegido.nombre }
  const fila = rondas.find((r) => r.id === elegido.id)
  return {
    estado: 'ok', tipo: 'ronda', id: elegido.id, codigo: elegido.codigo, club: clubVM(elegido.courseName),
    formatoJuego: fila?.formatoJuego ?? null, holes: fila?.holes ?? null, anoto: elegido.anoto,
  }
}

// ─── Torneos ──────────────────────────────────────────────────────────────────

export interface TorneoVM {
  id: string
  slug: string
  nombre: string
  /** Club de la cancha del torneo; null si el torneo no tiene cancha. */
  club: ClubVM | null
  fechaInicio: string | null
  /** `estadoDelTorneo` (la fuente única). */
  estadoDelTorneo: EstadoDelTorneo
}

export interface TorneoQueJuegoVM extends TorneoVM {
  /** «Hoy» / «Mañana» / «En N días» (`etiquetaDeDias`); null si no hay fecha o ya empezó. */
  etiquetaDias: string | null
}

export interface TorneoQueOrganizoVM extends TorneoVM {
  inscritos: number
  /** Label del organizador (`badgeDelTorneo`). */
  etiqueta: string
}

function torneoVM(t: Tournament, estado: EstadoDelTorneo): TorneoVM {
  return {
    id: t.id, slug: t.slug, nombre: t.name,
    club: t.courses?.nombre ? clubVM(t.courses.nombre) : null,
    fechaInicio: t.date_start, estadoDelTorneo: estado,
  }
}

/** Próximo torneo del Resumen: 'ninguno' = la sección se oculta. */
export type ProximoTorneoVM = { estado: 'error' } | { estado: 'ninguno' } | ({ estado: 'ok' } & TorneoQueJuegoVM)

function torneosQueJuegoVM(juego: Tournament[], ahora: Date): TorneoQueJuegoVM[] {
  return enrichPlaying(juego, ahora.getTime())
    .sort((a, b) => (a.date_start ?? '9999').localeCompare(b.date_start ?? '9999') || a.id.localeCompare(b.id))
    .map((t) => ({ ...torneoVM(t, t.estado), etiquetaDias: t.date_start ? etiquetaDeDias(t.diasRestantes) : null }))
}

function proximoTorneoVM(datos: DatosMiGolf, ahora: Date): ProximoTorneoVM {
  if (!datos.torneosQueJuego.ok) return ERROR
  const p = proximoTorneo(enrichPlaying(datos.torneosQueJuego.data, ahora.getTime()))
  if (!p) return { estado: 'ninguno' }
  return { estado: 'ok', ...torneoVM(p, p.estado), etiquetaDias: p.date_start ? etiquetaDeDias(p.diasRestantes) : null }
}

export interface TorneosVM {
  juegas: BloqueVM<{ torneos: TorneoQueJuegoVM[] }>
  organizas: BloqueVM<{ torneos: TorneoQueOrganizoVM[] }>
  /** Todos los terminados (jugados u organizados, sin repetir); error si falta cualquiera de las dos listas. */
  terminados: BloqueVM<{ torneos: TorneoVM[] }>
}

export function armarTorneosVM(datos: DatosMiGolf, ahora: Date): TorneosVM {
  const juego = datos.torneosQueJuego
  const organizo = datos.torneosQueOrganizo
  const now = ahora.getTime()
  return {
    juegas: juego.ok ? { estado: 'ok', torneos: torneosQueJuegoVM(juego.data, ahora) } : ERROR,
    organizas: organizo.ok
      ? { estado: 'ok', torneos: enrichOrganizing(organizo.data, now).map((t) => ({ ...torneoVM(t, t.estado), inscritos: t.inscritos, etiqueta: t.etiqueta })) }
      : ERROR,
    terminados: juego.ok && organizo.ok
      ? { estado: 'ok', torneos: buildFinalizados(juego.data, organizo.data, now, null).map((t) => torneoVM(t, 'finalizado')) }
      : ERROR,
  }
}

// ─── Rondas ───────────────────────────────────────────────────────────────────

export type FiltroDeRondas = 'todas' | '18' | '9'
export const FILTROS_DE_RONDAS: readonly FiltroDeRondas[] = ['todas', '18', '9']

export interface FilaRondaVM {
  id: string
  club: ClubVM
  fecha: string
  hoyos: 18 | 9 | null
  gross: number
  vsPar: number | null
}

export interface MesDeRondasVM {
  /** "2026-12". */
  mes: string
  /** "Diciembre 2026". */
  rotulo: string
  rondas: FilaRondaVM[]
}

export interface RondasVM {
  enJuego: EnJuegoVM
  lista: BloqueVM<{
    /** Total de rondas = filas de la lista "Todas" (sin tope). */
    total: number
    /** Récord = mejor vs par (decisión de Juanjo 9-dic); se muestra el score con su vs par. */
    record18: BestRound | null
    record9: BestRound | null
    porFiltro: Record<FiltroDeRondas, MesDeRondasVM[]>
  }>
}

const pasaFiltro = (r: RondaMiGolf, f: FiltroDeRondas) => f === 'todas' || r.bucket === Number(f)

function mesesDeRondas(rondas: RondaMiGolf[]): MesDeRondasVM[] {
  const porId = new Map(rondas.map((r) => [r.id, r]))
  return historialStatsDeRondas(rondas).roundsByMonth.map((m) => ({
    mes: m.month,
    rotulo: m.label,
    rondas: m.rounds.flatMap((h) => {
      const r = porId.get(h.id)
      return r ? [{ id: r.id, club: clubVM(r.course_name, r.clubIdFedegolf), fecha: r.played_at, hoyos: r.bucket, gross: r.total_gross, vsPar: r.fueraDePromedios == null ? r.vsPar : null }] : []
    }),
  }))
}

export function armarRondasVM(datos: DatosMiGolf, ahora: Date): RondasVM {
  const enJuego = enJuegoVM(datos, ahora)
  if (!datos.rondas.ok) return { enJuego, lista: ERROR }
  const rondas = datos.rondas.data.normalizadas
  const agregados = agregarRondas(rondas)
  const porFiltro = Object.fromEntries(
    FILTROS_DE_RONDAS.map((f) => [f, mesesDeRondas(rondas.filter((r) => pasaFiltro(r, f)))]),
  ) as Record<FiltroDeRondas, MesDeRondasVM[]>
  return {
    enJuego,
    lista: { estado: 'ok', total: rondas.length, record18: agregados.bestRound18, record9: agregados.bestRound9, porFiltro },
  }
}

// ─── Resumen ──────────────────────────────────────────────────────────────────

export interface ResumenVM {
  enJuego: EnJuegoVM
  indices: { golfers: IndiceGolfersVM; fedegolf: IndiceFedegolfVM }
  categoria: CategoriaVM
  grafico: GraficoVM
  tendencia: TendenciaVM
  ultimaRonda: UltimaRondaVM
  fedegolf: PanelFedegolfVM
  proximoTorneo: ProximoTorneoVM
}

/** Estado del vínculo FedeGolf (null si no se pudo leer). */
function vinculoDe(datos: DatosMiGolf): EstadoFedegolf | null {
  if (!datos.fedegolf.ok) return null
  const tarjetas = datos.tarjetasFedegolf.ok ? datos.tarjetasFedegolf.data.length : null
  return estadoFedegolf(datos.fedegolf.data.status, tarjetas)
}

export function armarResumenVM(datos: DatosMiGolf, ahora: Date): ResumenVM {
  const vinculo = vinculoDe(datos)
  const golfers = indiceGolfersVM(datos.perfil, ahora)
  return {
    enJuego: enJuegoVM(datos, ahora),
    indices: { golfers, fedegolf: indiceFedegolfVM(vinculo, ahora) },
    categoria: categoriaVM(datos.perfil, vinculo),
    grafico: graficoVM(datos.rondas, golfers, ahora),
    tendencia: tendenciaVM(datos.rondas, ahora),
    ultimaRonda: ultimaRondaVM(datos.rondas),
    fedegolf: panelFedegolfVM(datos, vinculo, ahora),
    proximoTorneo: proximoTorneoVM(datos, ahora),
  }
}

