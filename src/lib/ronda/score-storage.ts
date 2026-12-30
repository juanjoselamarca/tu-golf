// src/lib/ronda/score-storage.ts
//
// Wrapper tipado de localStorage para scores de ronda libre.
// Extraído de src/app/ronda-libre/[codigo]/score/page.tsx (T3 Sprint 1).
// Sprint 2: esta capa se reemplazará por una cola IndexedDB offline-first.
//
// Parity byte-a-byte con los originales lsKey/lsSave/lsLoad/lsClear:
// - key: `ronda_${codigo}_${jugadorId}`
// - save/clear envueltos en try/catch silencioso (quota exceeded / disabled)
// - load devuelve {} si no hay nada o si el JSON está corrupto

import { borrarClavesConPrefijo } from '@/lib/local-storage-prefijo'
import type { TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import {
  borrarRespaldosDeRonda,
  DIAS_RETENCION_RECHAZADO_EN_FIRME,
  estadoDelPlazo,
  marcarRespaldosDeRondaCerrada,
  relojPlausible,
} from '@/lib/ronda/respaldo-local'
import type { ScoreSkins } from '@/golf/formats/skins/motor'
import type { QuitarConcesion } from '@/golf/formats/match-play'

const KEY = (codigo: string, jugadorId: string) => `ronda_${codigo}_${jugadorId}`

export function saveScores(codigo: string, jugadorId: string, scores: Record<number, number>): void {
  try {
    localStorage.setItem(KEY(codigo, jugadorId), JSON.stringify(scores))
  } catch {
    // storage quota exceeded or disabled — silently drop (parity con lsSave original)
  }
}

export function loadScores(codigo: string, jugadorId: string): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY(codigo, jugadorId)) ?? '{}')
  } catch {
    return {}
  }
}

export function clearScores(codigo: string, jugadorId: string): void {
  try {
    localStorage.removeItem(KEY(codigo, jugadorId))
  } catch {
    // noop (parity con lsClear original)
  }
}

/**
 * Borra las tarjetas de TODOS los jugadores de una ronda en este teléfono (la ronda ya no existe o
 * se descartó). El `_` final del prefijo no toca otra ronda cuyo código empiece igual; las claves
 * del scorer de grupo (`ronda_grupo_…`, `ronda_puntitos_…`) no calzan porque el código va en
 * mayúsculas.
 */
export function clearScoresDeRonda(codigo: string): void {
  borrarClavesConPrefijo(KEY(codigo, ''))
}

// Exportado para la migración a IndexedDB (Sprint 2) y para tests.
export const SCORE_STORAGE_KEY = KEY

// ─── Scorer de grupo / admin ───────────────────────────────────────────────
// El scorer de grupo respalda TODAS las tarjetas de la ronda en una sola
// entrada (`ronda_grupo_<codigo>`), distinta de la del scorer individual
// (`ronda_<codigo>_<jugador>`). Mismos try/catch silenciosos.

const GROUP_KEY = (codigo: string) => `ronda_grupo_${codigo}`

export function saveGroupScores(codigo: string, scores: Record<string, Record<number, number>>): void {
  try {
    localStorage.setItem(GROUP_KEY(codigo), JSON.stringify(scores))
  } catch {
    // quota / storage deshabilitado — silencioso, paridad con el original
  }
}

export function loadGroupScores(codigo: string): Record<string, Record<number, number>> {
  try {
    return JSON.parse(localStorage.getItem(GROUP_KEY(codigo)) ?? '{}')
  } catch {
    return {}
  }
}

export const GROUP_SCORE_STORAGE_KEY = GROUP_KEY

/**
 * Skins: respaldo de los hoyos con X («Fuera del hoyo») de cada tarjeta, aparte de los golpes (la X nunca va en
 * `ronda_grupo_<codigo>`, que lee todo lo que suma golpes). jugadorId → { hoyo: true }.
 */
const GROUP_FUERA_KEY = (codigo: string) => `ronda_grupo_fuera_${codigo}`

export function saveGroupFuera(codigo: string, fuera: Readonly<Record<string, Readonly<Record<number, true>>>>): void {
  try {
    localStorage.setItem(GROUP_FUERA_KEY(codigo), JSON.stringify(fuera))
  } catch {
    // quota / storage deshabilitado — silencioso, como los golpes
  }
}

export function loadGroupFuera(codigo: string): Record<string, Record<number, true>> {
  try {
    return JSON.parse(localStorage.getItem(GROUP_FUERA_KEY(codigo)) ?? '{}')
  } catch {
    return {}
  }
}

// ─── Copia local del scorer de grupo (abrir sin servidor) ──────────────────
// Caída del 04-oct-2026: con la API caída el scorer no podía ni abrir (ni
// recargarse) y el marcador quedó fuera de su ronda. Cada carga exitosa deja
// acá todo lo que el scorer necesita para pintar y anotar; si el servidor no
// responde, abre desde esta copia y sincroniza los golpes cuando vuelva.
// Los golpes NO viven acá (siguen en `ronda_grupo_<codigo>`).

const SNAPSHOT_PREFIX = 'scorer_grupo_snapshot_'
const SNAPSHOT_KEY = (codigo: string) => `${SNAPSHOT_PREFIX}${codigo}`
const SNAPSHOT_VERSION = 1
/** Una copia más vieja que esto no abre el scorer (una ronda dura < 6 h; margen amplio). */
export const SNAPSHOT_TTL_MS = 24 * 3_600_000

export interface ScorerGrupoSnapshot<R = unknown, H = unknown, E = unknown> {
  v: typeof SNAPSHOT_VERSION
  /** epoch ms de la carga que lo generó */
  at: number
  /** usuario que lo cargó: sólo él puede abrir desde la copia */
  authUserId: string
  anotadorNombre: string
  ronda: R
  parMap: Record<number, number>
  holeDataMap: Record<number, H>
  playerHcp: Record<string, number>
  playerDisplayHcp: Record<string, number>
  /** Los que sabemos que no tienen índice. Falta en copias de antes: no se sabe, y no se marca a nadie. */
  sinIndice?: string[]
  /** Los equipos que anota ESTE celular (`equiposQueAnota`): lo único que el scorer puede tocar. */
  teamEquipos: E[]
  /** Un celular por equipo: los que anota otro celular (solo se muestran). Falta en copias de antes: ninguno. */
  equiposDeOtroCelular?: E[]
  /** La ronda es de un celular por equipo (`unCelularPorEquipo`). Falta en copias de antes: no. */
  unCelularPorEquipo?: boolean
  /**
   * El torneo de la tarjeta (`fetchTorneoDeLaTarjeta`): null = ronda libre suelta. Falta en copias de antes: no se
   * sabe (`undefined`), y el scorer se porta como tarjeta de torneo (no inventa golpes). Viaja entero (inscritos con
   * su lado de la copa): en una copia anterior faltan campos, por eso se lee con `ladoDelInscrito` (falta → null).
   */
  torneo?: TorneoDeLaTarjetaEnElScorer | null
}

export function saveScorerGrupoSnapshot(codigo: string, snap: Omit<ScorerGrupoSnapshot, 'v'>): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY(codigo), JSON.stringify({ ...snap, v: SNAPSHOT_VERSION }))
  } catch {
    // quota / storage deshabilitado — sin copia, el scorer igual funciona online
  }
}

/** La copia de ESTE usuario, o null (no hay, corrupta, de otra versión o de otro usuario). */
export function loadScorerGrupoSnapshot(codigo: string, authUserId: string | null): ScorerGrupoSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY(codigo))
    if (!raw) return null
    const s = JSON.parse(raw) as ScorerGrupoSnapshot
    if (s?.v !== SNAPSHOT_VERSION || !s.ronda || !s.authUserId || !Array.isArray(s.teamEquipos)) return null
    if (authUserId && s.authUserId !== authUserId) return null
    if (!(Date.now() - s.at < SNAPSHOT_TTL_MS)) return null
    return s
  } catch {
    return null
  }
}

export function clearScorerGrupoSnapshot(codigo: string): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY(codigo))
  } catch {
    // noop
  }
}

/** Al cerrar sesión: ninguna copia del scorer queda para el próximo usuario del teléfono. */
export function clearAllScorerGrupoSnapshots(): void {
  borrarClavesConPrefijo(SNAPSHOT_PREFIX)
}

// ─── Golpes de equipo del scorer de grupo (scramble / foursome) ───────────
const TEAM_KEY = (codigo: string) => `ronda_grupo_equipos_${codigo}`

export function saveGroupTeamScores(codigo: string, porEquipo: Record<string, Record<string, number>>): void {
  try {
    localStorage.setItem(TEAM_KEY(codigo), JSON.stringify(porEquipo))
  } catch {
    // quota / storage deshabilitado
  }
}

export function loadGroupTeamScores(codigo: string): Record<string, Record<string, number>> {
  try {
    return JSON.parse(localStorage.getItem(TEAM_KEY(codigo)) ?? '{}')
  } catch {
    return {}
  }
}

// ─── Golpes PENDIENTES de confirmar por el servidor ────────────────────────
// Revisión Fable del fix de la caída 04-oct: cada golpe anotado queda acá hasta
// que el servidor confirma ESE valor. Al recargar, lo pendiente gana siempre sobre
// la BD (una corrección hecha sin señal no se pierde) y la sincronización sabe
// exactamente qué falta enviar. Clave: jugadorId, o `eq:<equipoId>` para equipos.

const PEND_KEY = (codigo: string) => `ronda_grupo_pendientes_${codigo}`
/**
 * Valor de un hoyo en la cola: golpes, la X del skins («Fuera del hoyo», `FUERA_DEL_HOYO`) o el borrado de un hoyo dado
 * (`QUITAR_CONCESION`): todo viaja en el mismo delta.
 */
export type ValorPendiente = ScoreSkins | QuitarConcesion
export type PendientesDe<V> = Record<string, Record<string, V>>
export type PendientesGrupo = PendientesDe<ValorPendiente>
export const ID_PENDIENTE_EQUIPO = (equipoId: string) => `eq:${equipoId}`
/** ¿La clave de pendientes/apartados es de un equipo (`ID_PENDIENTE_EQUIPO`) y no de un jugador? */
export const esIdDeEquipo = (id: string): boolean => id.startsWith('eq:')
/** El id del equipo de una clave `ID_PENDIENTE_EQUIPO`. */
export const equipoIdDeClave = (id: string): string => id.slice(3)

/**
 * Cola de pendientes en localStorage: `{ [id]: { [hoyo]: valor } }`, último valor gana, y el servidor confirma
 * un valor EXACTO. La usan los golpes del scorer de grupo y las marcas de puntos especiales de Timba libre
 * (`puntitos-pendientes.ts`), cada una con su propia clave.
 */
export interface ColaDePendientes<V extends number | string = number> {
  leer(codigo: string): PendientesDe<V>
  /** Marca valores como pendientes (último valor gana). */
  marcar(codigo: string, id: string, valores: Record<string | number, V>): void
  /** Quita los hoyos cuyo pendiente es EXACTAMENTE el valor enviado; si cambió mientras viajaba, sigue pendiente. */
  confirmar(codigo: string, id: string, enviados: Record<string | number, V>): void
  /** Reemplaza la cola entera (para descartar pendientes que otro reemplazó). */
  escribir(codigo: string, p: PendientesDe<V>): void
  hay(codigo: string): boolean
  clave(codigo: string): string
}

export function crearColaDePendientes<V extends number | string = number>(clave: (codigo: string) => string): ColaDePendientes<V> {
  const leer = (codigo: string): PendientesDe<V> => {
    try {
      return JSON.parse(localStorage.getItem(clave(codigo)) ?? '{}')
    } catch {
      return {}
    }
  }
  const escribir = (codigo: string, p: PendientesDe<V>): void => {
    try {
      const limpio = Object.fromEntries(Object.entries(p).filter(([, h]) => Object.keys(h).length > 0))
      if (Object.keys(limpio).length === 0) localStorage.removeItem(clave(codigo))
      else localStorage.setItem(clave(codigo), JSON.stringify(limpio))
    } catch {
      // noop
    }
  }
  return {
    leer,
    escribir,
    clave,
    marcar(codigo, id, valores) {
      const p = leer(codigo)
      const actual = { ...(p[id] ?? {}) }
      for (const [h, v] of Object.entries(valores)) if (v != null) actual[String(h)] = v
      p[id] = actual
      escribir(codigo, p)
    },
    confirmar(codigo, id, enviados) {
      const p = leer(codigo)
      const actual = { ...(p[id] ?? {}) }
      for (const [h, v] of Object.entries(enviados)) if (actual[String(h)] === v) delete actual[String(h)]
      p[id] = actual
      escribir(codigo, p)
    },
    hay(codigo) {
      return Object.keys(leer(codigo)).length > 0
    },
  }
}

const golpesPendientes = crearColaDePendientes<ValorPendiente>(PEND_KEY)

// ─── Turno del anotador (tarjeta de torneo, migración 20261201100000) ──────
// El servidor acepta los golpes de una tarjeta de torneo solo del anotador vigente con el turno vigente: cada cambio
// de anotador sube `rondas_libres.anotador_turno`. La cola lleva el turno con que se anotó su PRIMER golpe pendiente,
// y viaja como `p_turno`: si mientras tanto la tarjeta cambió de manos (aunque vuelva a este mismo anotador, A→B→A),
// esos golpes caen como tardíos en vez de pisar lo que anotó el otro. Se fija al marcar el primer pendiente y se borra
// cuando la cola se vacía. El turno que el teléfono conoce lo deja el scorer (`recordarTurnoDelAnotador`).

const TURNO_COLA_KEY = (codigo: string) => `ronda_grupo_pendientes_turno_${codigo}`
/** Turno vigente según este teléfono, por ronda (lo último leído del servidor o de la copia local). */
const turnosConocidos = new Map<string, number>()

/** El scorer leyó la tarjeta (al cargar o al releer el anotador): el turno con que se anotan los golpes nuevos. */
export function recordarTurnoDelAnotador(codigo: string, turno: number | null | undefined): void {
  if (turno == null) turnosConocidos.delete(codigo)
  else turnosConocidos.set(codigo, turno)
}

/** El turno vigente que conoce este teléfono (`null` = no lo conoce: ronda libre o sin leer todavía). */
export function turnoDelAnotador(codigo: string): number | null {
  return turnosConocidos.get(codigo) ?? null
}

/**
 * El turno con que se anotó una cola (golpes o drives). Una sola regla para las dos: se fija al marcar con la cola
 * VACÍA (nunca sobre pendientes que ya estaban sin turno: esos no se atribuyen a un turno que no los vio) y se suelta
 * cuando la cola se vacía.
 */
function turnoDeUnaCola(clave: (codigo: string) => string, hay: (codigo: string) => boolean) {
  return {
    leer(codigo: string): number | null {
      try {
        const v = localStorage.getItem(clave(codigo))
        if (v == null) return null
        const n = Number(v)
        return Number.isInteger(n) ? n : null
      } catch {
        return null
      }
    },
    /** Antes de marcar: con la cola vacía, la cola nueva toma el turno vigente que conoce el teléfono. */
    fijarSiVacia(codigo: string): void {
      if (hay(codigo)) return
      try {
        localStorage.removeItem(clave(codigo))
        const turno = turnoDelAnotador(codigo)
        if (turno != null) localStorage.setItem(clave(codigo), String(turno))
      } catch {
        // modo privado / cuota: sin turno la RPC lo trata como del anotador vigente (p_turno NULL)
      }
    },
    soltarSiVacia(codigo: string): void {
      if (hay(codigo)) return
      try { localStorage.removeItem(clave(codigo)) } catch { /* noop */ }
    },
  }
}

const turnoGolpes = turnoDeUnaCola(TURNO_COLA_KEY, c => golpesPendientes.hay(c))

/** Turno con que se anotó lo pendiente (`p_turno`). `null`: cola vacía, ronda libre o cola anterior a este cambio. */
export function turnoDeLaCola(codigo: string): number | null {
  return turnoGolpes.leer(codigo)
}

/** Cola vacía: el próximo golpe se anota con el turno vigente. */
function soltarTurnoSiVacia(codigo: string): void {
  turnoGolpes.soltarSiVacia(codigo)
}

const ENTREGO_TARDIOS_KEY = (codigo: string) => `ronda_grupo_entrego_tardios_${codigo}`

/**
 * Este teléfono entregó golpes que el servidor guardó como tardíos (ya no anotaba la tarjeta): la pantalla
 * «Esta tarjeta ahora la anota…» le dice que los revisa el organizador, también tras recargar.
 */
export function marcarEntregaTardia(codigo: string): void {
  try { localStorage.setItem(ENTREGO_TARDIOS_KEY(codigo), '1') } catch { /* cuota / modo privado */ }
}

/** Vuelve a anotar la tarjeta: lo entregado como tardío ya no es noticia para la próxima vez que pase a otro. */
export function olvidarEntregaTardia(codigo: string): void {
  try { localStorage.removeItem(ENTREGO_TARDIOS_KEY(codigo)) } catch { /* modo privado */ }
}

export function entregoTardios(codigo: string): boolean {
  try { return localStorage.getItem(ENTREGO_TARDIOS_KEY(codigo)) != null } catch { return false }
}

/**
 * La tarjeta de torneo volvió a este teléfono después de que otro la anotó (A→B→A): el respaldo local de golpes
 * (jugadores, X del skins y equipos) es de antes y pisaría lo que anotó el otro. Se borra para repintar desde el
 * servidor. Nunca con golpes pendientes (esos son lo único que hay de ellos): devuelve si borró.
 */
export function olvidarRespaldoDeGolpes(codigo: string): boolean {
  if (golpesPendientes.hay(codigo)) return false
  try {
    localStorage.removeItem(GROUP_KEY(codigo))
    localStorage.removeItem(GROUP_FUERA_KEY(codigo))
    localStorage.removeItem(TEAM_KEY(codigo))
  } catch { /* modo privado */ }
  return true
}

export function leerPendientes(codigo: string): PendientesGrupo {
  return golpesPendientes.leer(codigo)
}

/** Marca golpes como pendientes (último valor gana). El primero fija el turno de la cola (`turnoDeLaCola`). */
export function marcarPendientes(codigo: string, id: string, golpes: Record<string | number, ValorPendiente>): void {
  // El turno ANTES que los golpes: si algo falla entre los dos, queda un turno sin golpes (inocuo), nunca al revés.
  turnoGolpes.fijarSiVacia(codigo)
  golpesPendientes.marcar(codigo, id, golpes)
  soltarTurnoSiVacia(codigo)
}

/**
 * El servidor confirmó `enviados`: se quitan los hoyos cuyo pendiente es EXACTAMENTE ese
 * valor. Si el marcador lo cambió mientras viajaba, sigue pendiente.
 */
export function confirmarPendientes(codigo: string, id: string, enviados: Record<string | number, ValorPendiente>): void {
  golpesPendientes.confirmar(codigo, id, enviados)
  soltarTurnoSiVacia(codigo)
}

export function hayPendientes(codigo: string): boolean {
  return golpesPendientes.hay(codigo)
}

const PREFIJO_RECH = 'ronda_grupo_rechazados_'
const RECH_KEY = (codigo: string) => `${PREFIJO_RECH}${codigo}`
/** Cuándo se apartó el último rechazo de la ronda (para barrer lo que quedó si nunca se finalizó). */
const PREFIJO_RECH_EN = 'ronda_grupo_rechazo_en_'
const RECH_EN_KEY = (codigo: string) => `${PREFIJO_RECH_EN}${codigo}`
const golpesRechazados = crearColaDePendientes<ValorPendiente>(RECH_KEY)

function borrarRechazados(codigo: string): void {
  try {
    localStorage.removeItem(RECH_KEY(codigo))
    localStorage.removeItem(RECH_EN_KEY(codigo))
  } catch {
    // noop
  }
}

/**
 * Barre los golpes apartados (ver `apartarRechazados`) cuyo último rechazo fue hace más de
 * `DIAS_RETENCION_RECHAZADO_EN_FIRME` días, con la misma regla que la tarjeta rechazada del scorer individual
 * (`estadoDelPlazo`): una marca sin fecha o anterior al piso de reloj empieza a contar desde este barrido, una con
 * fecha futura se deja como está, y con el reloj implausible no se barre nada. Sólo mira el teléfono: no toca
 * pendientes ni la copia del grupo.
 */
export function barrerRechazadosViejos(ahora = Date.now()): void {
  if (!relojPlausible(ahora)) return
  const codigos = new Set<string>()
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(PREFIJO_RECH)) codigos.add(k.slice(PREFIJO_RECH.length))
      else if (k?.startsWith(PREFIJO_RECH_EN)) codigos.add(k.slice(PREFIJO_RECH_EN.length))
    }
    for (const codigo of codigos) {
      if (localStorage.getItem(RECH_KEY(codigo)) == null) { localStorage.removeItem(RECH_EN_KEY(codigo)); continue }
      const marca = localStorage.getItem(RECH_EN_KEY(codigo))
      const estado = estadoDelPlazo(marca == null ? null : Number(marca), ahora, DIAS_RETENCION_RECHAZADO_EN_FIRME)
      if (estado === 'reiniciar') localStorage.setItem(RECH_EN_KEY(codigo), String(ahora))
      else if (estado === 'vencido') borrarRechazados(codigo)
    }
  } catch {
    // modo privado / cuota: el próximo barrido reintenta
  }
}

/**
 * El servidor rechazó en firme una tarjeta (P0004/22023: golpe o hoyo inválido; P0001 con la ronda viva: el
 * jugador ya no está). Sus golpes salen de pendientes (reenviarlos solos daría el mismo rechazo cada 15 s y
 * el aviso "sin enviar" quedaría pegado) pero NO se pierden: quedan apartados en el teléfono, se pintan al
 * abrir el scorer y Finalizar los reenvía (`saveAllScores` con `reintentarRechazados`). Se borran con la
 * copia del grupo (ronda borrada o finalizada desde acá: al finalizar sólo pueden quedar los de alguien que
 * ya no está en la ronda, y nadie los vuelve a leer) y, si nunca se finaliza, con `barrerRechazadosViejos`.
 *
 * Sólo se aparta el valor exacto que se envió: si el marcador corrigió el hoyo mientras el envío viajaba, el
 * valor pendiente es más nuevo y no se toca (ni queda el viejo apartado, que lo pisaría al reintentar).
 */
export function apartarRechazados(codigo: string, id: string, golpes: Record<string | number, ValorPendiente>): void {
  const pendiente = golpesPendientes.leer(codigo)[id] ?? {}
  const apartados = Object.fromEntries(
    Object.entries(golpes).filter(([h, v]) => pendiente[String(h)] == null || pendiente[String(h)] === v),
  )
  golpesPendientes.confirmar(codigo, id, golpes)
  soltarTurnoSiVacia(codigo)
  if (Object.keys(apartados).length === 0) return
  golpesRechazados.marcar(codigo, id, apartados)
  try { localStorage.setItem(RECH_EN_KEY(codigo), String(Date.now())) } catch { /* cuota / modo privado */ }
}

export function leerRechazados(codigo: string): PendientesGrupo {
  return golpesRechazados.leer(codigo)
}

/** El servidor aceptó `enviados` para `id`: esos hoyos dejan de estar rechazados, con el valor que sea
 * (lo aceptado es más nuevo que cualquier valor rechazado de ese hoyo). */
export function confirmarRechazados(codigo: string, id: string, enviados: Record<string | number, ValorPendiente>): void {
  const r = golpesRechazados.leer(codigo)
  if (!r[id]) return
  const resto = { ...r[id] }
  for (const h of Object.keys(enviados)) delete resto[String(h)]
  golpesRechazados.escribir(codigo, { ...r, [id]: resto })
}

/** El marcador corrigió un hoyo de una tarjeta rechazada: el valor rechazado de ese hoyo ya no vale. */
export function olvidarRechazado(codigo: string, id: string, hoyo: number): void {
  const r = golpesRechazados.leer(codigo)
  if (!r[id] || r[id][String(hoyo)] == null) return
  const { [String(hoyo)]: _corregido, ...resto } = r[id]
  void _corregido
  golpesRechazados.escribir(codigo, { ...r, [id]: resto })
}

/** Marcas de puntos especiales de Timba libre pendientes de confirmar (ver `puntitos-pendientes.ts`). */
export const PUNTITOS_PEND_KEY = (codigo: string) => `ronda_puntitos_pendientes_${codigo}`

/** Drives del scramble pendientes de confirmar (ver `drives-pendientes.ts`). */
export const DRIVES_PEND_KEY = (codigo: string) => `ronda_drives_pendientes_${codigo}`
/** Turno con que se marcó la cola de drives (tarjeta de torneo): viaja como `p_turno` de `marcar_drive_equipo`. */
const DRIVES_TURNO_KEY = (codigo: string) => `ronda_drives_pendientes_turno_${codigo}`
/** Mismas reglas que el turno de la cola de golpes (`turnoDeUnaCola`). Lo usa `drives-pendientes.ts`. */
export const turnoDeLaColaDeDrives = turnoDeUnaCola(DRIVES_TURNO_KEY, c => crearColaDePendientes(DRIVES_PEND_KEY).hay(c))

/** Retiros de Timba libre confirmados por el servidor que la vista del juego aún no trae (`retiros-confirmados.ts`). */
export const RETIROS_TIMBA_KEY = (codigo: string) => `ronda_timba_retiros_${codigo}`

/**
 * Snapshot, golpes por jugador, golpes de equipo, pendientes (golpes y puntitos) y apartados del scorer de grupo.
 * Con `alFinalizar`, las marcas de puntos especiales y los drives que el servidor no confirmó se quedan
 * (una ronda finalizada se puede reabrir; Finalizar sólo espera los golpes, no las marcas).
 */
function borrarCopiaDelGrupo(codigo: string, alFinalizar = false, conservarApartadosDeEquipos = false): void {
  clearScorerGrupoSnapshot(codigo)
  try {
    localStorage.removeItem(GROUP_KEY(codigo))
    localStorage.removeItem(GROUP_FUERA_KEY(codigo))
    localStorage.removeItem(TEAM_KEY(codigo))
    localStorage.removeItem(PEND_KEY(codigo))
    localStorage.removeItem(TURNO_COLA_KEY(codigo))
    localStorage.removeItem(ENTREGO_TARDIOS_KEY(codigo))
    // Al finalizar sólo pueden quedar apartados los de quien el servidor confirmó fuera de la ronda
    // (Finalizar no cierra con una tarjeta rechazada de alguien que sigue): nadie los reenvía (ya no está
    // en la ronda), así que también se van. «Terminar mi equipo» es otra cosa: un golpe de equipo que rebotó porque el
    // equipo ya estaba terminado es legítimo y sólo se reenvía tras «Corregir mi tarjeta»; ésos se quedan.
    if (conservarApartadosDeEquipos) {
      const deEquipos = Object.entries(golpesRechazados.leer(codigo)).filter(([id]) => esIdDeEquipo(id))
      if (deEquipos.length === 0) borrarRechazados(codigo)
      else golpesRechazados.escribir(codigo, Object.fromEntries(deEquipos))
    } else borrarRechazados(codigo)
    localStorage.removeItem(RETIROS_TIMBA_KEY(codigo))
    localStorage.removeItem(HOYO_DADO_PREVIOS_KEY(codigo))
    if (!(alFinalizar && crearColaDePendientes(PUNTITOS_PEND_KEY).hay(codigo))) localStorage.removeItem(PUNTITOS_PEND_KEY(codigo))
    if (!(alFinalizar && crearColaDePendientes(DRIVES_PEND_KEY).hay(codigo))) { localStorage.removeItem(DRIVES_PEND_KEY(codigo)); localStorage.removeItem(DRIVES_TURNO_KEY(codigo)) }
  } catch {
    // noop
  }
}

/**
 * La ronda ya NO EXISTE (descartada o borrada, confirmado por el servidor): se borra TODA su copia
 * local en este teléfono, de los dos scorers — tarjetas y respaldos del individual (de todos los
 * jugadores, sincronizados o no) y la copia del de grupo. Una sola función: el creador puede pasar de
 * un scorer al otro en la misma ronda. Nunca para una ronda finalizada (se puede reabrir: ver
 * `cerrarCopiaLocalAlFinalizar`), ni por una lectura sin señal o una sesión vencida.
 */
export function limpiarCopiaLocalDeRonda(codigo: string): void {
  clearScoresDeRonda(codigo)
  borrarRespaldosDeRonda(codigo)
  borrarCopiaDelGrupo(codigo)
}

/**
 * El scorer de grupo finalizó la ronda con todo lo suyo enviado: se borra SU copia, pero los respaldos
 * del scorer individual que no subieron (el creador anotó sin señal en el individual y finalizó desde
 * el de grupo) no se borran: se marcan de ronda cerrada. Salen del banner, y si la ronda se reabre
 * (reabrir un torneo devuelve sus rondas a 'en_curso') son lo único que hay. Con `conservarApartadosDeEquipos`
 * («Terminar mi equipo»), los golpes apartados de equipos (`eq:<id>`) se quedan: se pintan y se reenvían al «Corregir».
 */
export function cerrarCopiaLocalAlFinalizar(codigo: string, opciones?: { conservarApartadosDeEquipos?: boolean }): void {
  borrarCopiaDelGrupo(codigo, true, Boolean(opciones?.conservarApartadosDeEquipos))
  marcarRespaldosDeRondaCerrada(codigo)
}

// ─── «Gana el hoyo»: los golpes que un CONCEDE reemplazó ────────────────────
// Para que deshacer devuelva lo que estaba anotado (no deje el hoyo vacío), también tras recargar.
const HOYO_DADO_PREVIOS_KEY = (codigo: string) => `ronda_grupo_hoyo_dado_previos_${codigo}`
/** jugadorId → { hoyo: golpes que tenía cuando le pusieron CONCEDE }. */
export type PreviosDelHoyoDado = Record<string, Record<string, number>>

export function leerPreviosDelHoyoDado(codigo: string): PreviosDelHoyoDado {
  try {
    const v = JSON.parse(localStorage.getItem(HOYO_DADO_PREVIOS_KEY(codigo)) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

export function guardarPreviosDelHoyoDado(codigo: string, p: PreviosDelHoyoDado): void {
  try {
    const limpio = Object.fromEntries(Object.entries(p).filter(([, h]) => Object.keys(h).length > 0))
    if (Object.keys(limpio).length === 0) localStorage.removeItem(HOYO_DADO_PREVIOS_KEY(codigo))
    else localStorage.setItem(HOYO_DADO_PREVIOS_KEY(codigo), JSON.stringify(limpio))
  } catch {
    // noop
  }
}
