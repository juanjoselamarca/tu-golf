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
 * categoría, la del FedeGolf (sin vínculo o sin índice FedeGolf vigente, la del Golfers+:
 * `indiceFedegolfVigente`): `categoriaDelJugador`.
 */
import type { DatosMiGolf, RondaMiGolf, TarjetaFedegolfMiGolf, TorneoQueJuego } from '@/lib/data/mi-golf'
import type { Tournament } from './types'
import { indiceVisible, type IndiceVisible } from '@/golf/core/indice-visible'
import { categoriaDelJugador, type Nivel, type FuenteDeCategoria } from '@/golf/stats/categoria'
import { calcularTendencia, textoDeTendencia, sentidoDelDiferencial, edadDeRondaQueCuenta } from '@/golf/stats/tendencia-diferencial'
import { serieDeDiferenciales, rangoYDelGrafico, type PuntoDiferencial } from '@/golf/stats/serie-diferenciales'
import { type ConteoHoyoAHoyo, type MotivoFueraDeNumeros } from '@/golf/stats/rondas-normalizadas'
import { contarResultadosDeTarjeta } from '@/golf/stats/conteo-de-tarjeta'
import { etiquetaDeDias } from '@/golf/torneo/etiqueta-de-dias'
import { agruparEnEventos, type EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import type { EstadoDelTorneo } from '@/golf/tournament-live-status'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { estadoFedegolf, indiceFedegolfVigente, textoActualizado, type EstadoFedegolf } from '@/lib/fedegolf/estado-vinculo'
import { enrichPlaying, enrichOrganizing, buildFinalizados, proximoTorneo } from './dashboard-derive'
import { ERROR, aprobados, clubVM, type BloqueVM, type ClubVM } from './vm-comun'
import { enJuegoVM, type EnJuegoVM } from './en-juego-vm'

// Las pestañas importan todo desde acá: las piezas que viven en módulos propios se re-exportan.
export type { BloqueVM, ClubVM } from './vm-comun'
export type { EnJuegoVM } from './en-juego-vm'
export * from './rondas-vm'

/** Rótulo de la categoría cuando sale del índice FedeGolf (decisión de Juanjo, 9-dic). */
export const ROTULO_CATEGORIA_FEDEGOLF = 'según tu índice FedeGolf'

/**
 * Rótulo cuando la categoría sale del Golfers+ teniendo vínculo FedeGolf (sin índice FedeGolf
 * vigente): el hero muestra los dos números y hay que decir cuál manda. Sin vínculo el
 * Golfers+ va solo y no hace falta rótulo.
 */
export const ROTULO_CATEGORIA_GOLFERS = 'según tu índice Golfers+'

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

/**
 * El número FedeGolf que MUESTRA el hero en cada estado del vínculo: el último conocido si no hay
 * otro. Qué número decide la categoría es otra pregunta: `indiceFedegolfVigente` (decisión 9-dic:
 * con `requiere_reconexion` el último índice sigue mandando, salvo que ya no fuera vigente).
 */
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
  // Sin fila en profiles (cuenta nueva) = sin índice, no error.
  const indice = indiceVisible({ indice: perfil.data?.indiceGolfers ?? null })
  return {
    estado: 'ok',
    indice,
    actualizado: indice.estado === 'con-indice' ? textoActualizado(perfil.data?.indiceGolfersActualizado ?? null, ahora) : null,
  }
}

function indiceFedegolfVM(e: EstadoFedegolf | null, ahora: Date): IndiceFedegolfVM {
  if (!e) return ERROR
  if (e.estado === 'no_vinculado') return { estado: 'no_vinculado' }
  const indice = indiceVisible({ indice: numeroFedegolf(e) })
  const actualizado =
    indice.estado !== 'con-indice' ? null
      : e.estado === 'sin_indice_vigente' ? textoActualizado(null, ahora, e.desde)
        : e.estado === 'requiere_reconexion' ? textoActualizado(e.ultimoSync, ahora, e.sinIndiceDesde)
          : textoActualizado(e.ultimoSync, ahora)
  return { estado: 'ok', vinculo: e.estado, indice, actualizado }
}

// ─── Categoría y banda ────────────────────────────────────────────────────────

export type CategoriaVM =
  | { estado: 'error' }
  | { estado: 'sin-indice' }
  | { estado: 'ok'; nivel: Nivel; fuente: FuenteDeCategoria; /** «según tu índice FedeGolf» / «según tu índice Golfers+» (con vínculo), o null sin vínculo. */ rotuloFuente: string | null }

/**
 * La categoría necesita saber si hay índice FedeGolf: si el vínculo no se pudo leer, no se
 * cae al Golfers+ (mostraría la categoría equivocada a quien está vinculado).
 */
function categoriaVM(perfil: DatosMiGolf['perfil'], e: EstadoFedegolf | null): CategoriaVM {
  if (!e) return ERROR
  // Solo un índice FedeGolf vigente define la categoría; uno no vigente cae al Golfers+.
  const indiceFedegolf = indiceFedegolfVigente(e)
  if (indiceFedegolf == null && !perfil.ok) return ERROR
  const c = categoriaDelJugador({ indiceFedegolf, indiceGolfers: perfil.ok ? perfil.data?.indiceGolfers ?? null : null })
  if (!c) return { estado: 'sin-indice' }
  const rotuloFuente = c.fuente === 'fedegolf' ? ROTULO_CATEGORIA_FEDEGOLF
    : e.estado !== 'no_vinculado' ? ROTULO_CATEGORIA_GOLFERS : null
  return { estado: 'ok', nivel: c.nivel, fuente: c.fuente, rotuloFuente }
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
  /**
   * Solo si cuenta para el índice, con el MISMO predicado que el gráfico y la tendencia
   * (`edadDeRondaQueCuenta` → `isIndexEligible`): una excluida a mano no muestra diferencial;
   * un match play con diferencial válido sí (cuenta para el índice aunque no para el vs par).
   */
  diferencial: number | null
  fueraDePromedios: MotivoFueraDeNumeros | null
  /** Carga «solo total»: sin hoyo a hoyo (no hay tarjeta que expandir). */
  soloTotal: boolean
  /** Tarjeta por posición y su par (para `Scorecard`). */
  tarjeta: (number | null)[]
  pares: (number | null)[]
  /**
   * Eagles…doble+ de la tarjeta TAL COMO SE MUESTRA (un hoyo estimado se pinta y se cuenta, así franja y tarjeta
   * cuadran sin aviso — decisión de Juanjo 9-dic); null si sus hoyos no cuentan (bola compartida, score imposible).
   */
  conteo: ConteoHoyoAHoyo | null
}

export type UltimaRondaVM = { estado: 'error' } | { estado: 'vacio' } | ({ estado: 'ok' } & UltimaRondaModelo)

function ultimaRondaVM(rondas: DatosMiGolf['rondas'], ahora: Date): UltimaRondaVM {
  if (!rondas.ok) return ERROR
  const r: RondaMiGolf | undefined = rondas.data.normalizadas[0]
  if (!r) return { estado: 'vacio' }
  const paraIndice = rondas.data.paraIndice.find((f) => f.id === r.id)
  const cuentaParaIndice = paraIndice != null && edadDeRondaQueCuenta(paraIndice, ahora.getTime()) != null
  return {
    estado: 'ok',
    id: r.id,
    club: clubVM(r.course_name, r.clubIdFedegolf),
    fecha: r.played_at,
    tee: r.tee,
    hoyos: r.bucket,
    gross: r.total_gross,
    vsPar: r.fueraDePromedios == null ? r.vsPar : null,
    diferencial: cuentaParaIndice ? paraIndice.diferencial ?? null : null,
    fueraDePromedios: r.fueraDePromedios,
    soloTotal: r.tarjeta.every((s) => s == null),
    tarjeta: r.tarjeta,
    pares: r.pares,
    conteo: r.cuentaHoyoAHoyo ? contarResultadosDeTarjeta(r.tarjeta, r.pares) : null,
  }
}

// ─── Panel FedeGolf ───────────────────────────────────────────────────────────

export interface TarjetaFedegolfVM {
  id: string
  club: ClubVM
  fecha: string
  /** 18 o 9 (`holes_played`): un 45 de 9 hoyos no se lee como una de 18. */
  hoyos: number | null
  tee: string | null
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

const tarjetaFedegolfVM = (t: TarjetaFedegolfMiGolf): TarjetaFedegolfVM => ({
  id: t.id, club: clubVM(t.course_name, t.clubIdFedegolf), fecha: t.played_at, hoyos: t.holes_played, tee: t.tee_color, gross: t.total_gross, diferencial: t.diferencial,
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
  /** `players.status` del usuario; la vista rotula `pending`/`waitlist` (aún no aprobado). */
  miInscripcion: string | null
  /** «Hoy» / «Mañana» / «En N días» (`etiquetaDeDias`); null si no hay fecha o ya empezó. */
  etiquetaDias: string | null
  /** Label del jugador (`badgeDelTorneo`, audiencia 'player'): «Por jugar», «En vivo»… */
  etiqueta: string
}

export interface TorneoQueOrganizoVM extends TorneoVM {
  inscritos: number
  /** Label del organizador (`badgeDelTorneo`). */
  etiqueta: string
}

function torneoVM(t: Tournament, estado: EstadoDelTorneo): TorneoVM {
  return {
    id: t.id, slug: t.slug, nombre: t.name,
    club: t.courses?.nombre ? clubVM(t.courses.nombre, t.courses.fedegolf_club_id) : null,
    fechaInicio: t.date_start, estadoDelTorneo: estado,
  }
}

/** Próximo torneo del Resumen: 'ninguno' = la sección se oculta. */
export type ProximoTorneoVM = { estado: 'error' } | { estado: 'ninguno' } | ({ estado: 'ok' } & TorneoQueJuegoVM)

/** Orden de Juegas: en curso → por jugar (por fecha) → vencidos sin iniciar al final (no tapan lo que viene). */
const GRUPO_EN_JUEGAS: Partial<Record<EstadoDelTorneo, number>> = { en_curso: 0, vencido: 2 }
const grupoEnJuegas = (e: EstadoDelTorneo) => GRUPO_EN_JUEGAS[e] ?? 1

function torneosQueJuegoVM(juego: TorneoQueJuego[], ahora: Date): TorneoQueJuegoVM[] {
  // Con los vencidos («Sin iniciar»): el jugador no pierde de vista su torneo mientras el organizador no lo inicia.
  return enrichPlaying(juego, ahora.getTime(), { conVencidos: true })
    .sort((a, b) => grupoEnJuegas(a.estado) - grupoEnJuegas(b.estado)
      || (a.date_start ?? '9999').localeCompare(b.date_start ?? '9999') || a.id.localeCompare(b.id))
    .map((t) => ({
      ...torneoVM(t, t.estado),
      miInscripcion: t.miInscripcion,
      etiquetaDias: t.date_start ? etiquetaDeDias(t.diasRestantes) : null,
      etiqueta: badgeDelTorneo(t, ahora, 'player').label,
    }))
}

function proximoTorneoVM(datos: DatosMiGolf, ahora: Date): ProximoTorneoVM {
  if (!datos.torneosQueJuego.ok) return ERROR
  const p = proximoTorneo(enrichPlaying(aprobados(datos.torneosQueJuego.data), ahora.getTime()))
  if (!p) return { estado: 'ninguno' }
  return {
    estado: 'ok', ...torneoVM(p, p.estado), miInscripcion: p.miInscripcion,
    etiquetaDias: p.date_start ? etiquetaDeDias(p.diasRestantes) : null, etiqueta: badgeDelTorneo(p, ahora, 'player').label,
  }
}

/**
 * Un evento de dos formatos que organiza (LB Open): una fila con sus torneos, a la portada (ahí están los paneles y el
 * link que se comparte). `etiqueta`: la del torneo en curso si alguno lo está; si no, la del primero (fecha vencida,
 * inscripciones abiertas…).
 */
export interface EventoQueOrganizoVM {
  id: string
  slug: string
  nombre: string
  /** Nombre de cada torneo dentro del evento (`nombreEnElEvento`), en el orden de la portada. */
  formatos: string[]
  etiqueta: string
}

export type FilaOrganizasVM =
  | { tipo: 'torneo'; torneo: TorneoQueOrganizoVM }
  | { tipo: 'evento'; evento: EventoQueOrganizoVM }

export interface TorneosVM {
  juegas: BloqueVM<{ torneos: TorneoQueJuegoVM[] }>
  /** Los torneos que organiza; los dos de un mismo evento de dos formatos, juntos en una fila (`agruparEnEventos`). */
  organizas: BloqueVM<{ filas: FilaOrganizasVM[] }>
  /** Todos los terminados (jugados u organizados, sin repetir); error si falta cualquiera de las dos listas. */
  terminados: BloqueVM<{ torneos: TorneoVM[] }>
}

function filasOrganizasVM(organizo: Tournament[], eventos: readonly EventoDeLaLista[], ahora: Date): FilaOrganizasVM[] {
  const torneos: TorneoQueOrganizoVM[] = enrichOrganizing(organizo, ahora.getTime())
    .map((t) => ({ ...torneoVM(t, t.estado), inscritos: t.inscritos, etiqueta: t.etiqueta }))
  return agruparEnEventos(torneos, eventos).map((i): FilaOrganizasVM => {
    if (i.tipo === 'torneo') return i
    const enCurso = i.torneos.find((t) => t.estadoDelTorneo === 'en_curso')
    return {
      tipo: 'evento',
      evento: {
        id: i.evento.id, slug: i.evento.slug, nombre: i.evento.nombre,
        formatos: i.torneos.map((t) => nombreEnElEvento(t.nombre, i.evento.nombre)),
        etiqueta: (enCurso ?? i.torneos[0]).etiqueta,
      },
    }
  })
}

export function armarTorneosVM(datos: DatosMiGolf, ahora: Date): TorneosVM {
  const juego = datos.torneosQueJuego
  const organizo = datos.torneosQueOrganizo
  const now = ahora.getTime()
  // Sin la lista de eventos (nunca debería faltar: su lectura no falla), los torneos se listan sueltos.
  const eventos = datos.eventosQueOrganizo.ok ? datos.eventosQueOrganizo.data : []
  return {
    juegas: juego.ok ? { estado: 'ok', torneos: torneosQueJuegoVM(juego.data, ahora) } : ERROR,
    organizas: organizo.ok ? { estado: 'ok', filas: filasOrganizasVM(organizo.data, eventos, ahora) } : ERROR,
    terminados: juego.ok && organizo.ok
      ? { estado: 'ok', torneos: buildFinalizados(aprobados(juego.data), organizo.data, now, null).map((t) => torneoVM(t, 'finalizado')) }
      : ERROR,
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
    ultimaRonda: ultimaRondaVM(datos.rondas, ahora),
    fedegolf: panelFedegolfVM(datos, vinculo, ahora),
    proximoTorneo: proximoTorneoVM(datos, ahora),
  }
}

