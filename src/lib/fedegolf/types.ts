/**
 * Tipos e interfaces para la integración con fedegolf.cl
 * Fuente: reverse-engineering de la API de la Federación Chilena de Golf
 */

// ─── Sesión ──────────────────────────────────────────────────────────

export interface FedegolfSession {
  cookie: string // PHPSESSID=...
  /**
   * Datos del socio devueltos por el login (nombre, género, etc.). Presente
   * cuando la sesión se obtuvo con credenciales frescas; ausente si solo se
   * reusó una cookie. Se usa para autocompletar el perfil al vincular.
   */
  perfil?: FedegolfPerfil
}

/**
 * Subconjunto útil del perfil del socio que expone fedegolf.cl en la respuesta
 * del login. Solo mapeamos lo que la app puede consumir hoy (name + genero).
 */
export interface FedegolfPerfil {
  usuarioId: number | null
  nombreCompleto: string | null
  /** Género normalizado a la convención de la app: 'M' | 'F' (o null si no se pudo mapear). */
  genero: 'M' | 'F' | null
  /** Valor crudo de `sexo` que vino de FedeGolf (ej. "Varon", "Dama"), para trazabilidad. */
  sexoRaw: string | null
  /**
   * Fecha de nacimiento del socio en formato ISO `YYYY-MM-DD`, o null si FedeGolf
   * no la trae o viene malformada. Se persiste en `profiles.fecha_nacimiento`
   * (fill-if-null) para habilitar edad → tees senior / segmentación por edad.
   */
  fechaNacimiento: string | null
}

// ─── Tarjetas del índice ─────────────────────────────────────────────

/**
 * Una tarjeta oficial de las ~20 que componen el índice del socio, parseada de
 * `listadoMejoresPalos.php`. Corresponde a UNA ronda física con ticket único.
 *
 * La modalidad chilena de campeonato hace que un torneo aporte DOS diferenciales
 * al índice: en el HTML aparece como dos filas con trofeo (una con ticket, una
 * sin). La fila sin ticket (casilla fantasma) se descarta; la ticketeada se
 * marca `valeDoble`. Ver spec `docs/superpowers/specs/2026-07-21-...md` D2/D7.
 */
export interface FedegolfTarjeta {
  /** Fecha de JUEGO (no de ingreso) en ISO `YYYY-MM-DD`. */
  fechaJuego: string
  /** Ej: 'C.G. Los Leones / Los Leones (VARONES)' (crudo, tal cual la fede). */
  clubCancha: string
  /** Score bruto total. */
  scoreGross: number
  /** Course Rating de la tarjeta. */
  courseRating: number
  /** Slope de la tarjeta. */
  slope: number
  /** Tee normalizado ('Azul', 'Blanco', …) o null si no viene. */
  tee: string | null
  /** Diferencial WHS ya calculado por la fede (para 9h ya viene escalado a 18h). */
  diferencial: number
  /** Ticket único de la tarjeta (identidad para dedup). Siempre presente. */
  ticket: string
  /** true si es una de las que cuentan hoy (`selected-row`). No se persiste — varía por sync. */
  cuenta: boolean
  /** true si es una tarjeta de campeonato (trofeo) → vale por 2 en el índice. */
  valeDoble: boolean
  /** 9 | 18 si se detecta; null si el HTML no lo indica (NO asumir 18). */
  holes: 9 | 18 | null
}

// ─── Login ───────────────────────────────────────────────────────────

export interface FedegolfLoginRequest {
  rut: string
  password: string
}

export interface FedegolfLoginResponse {
  status: number
  userData?: Record<string, unknown>
}

// ─── Canchas ─────────────────────────────────────────────────────────

export interface FedegolfCancha {
  cancha: string // ID numérico como string
  nombre: string
}

// ─── Info de cancha (slope/rating por tee) ───────────────────────────

/** Colores de tee que maneja fedegolf.cl */
export type FedegolfTeeColor = 'azul' | 'blanco' | 'rojo' | 'negro' | 'rojov'

/** Nombre legible para cada tee (rojov = dorado) */
export const FEDEGOLF_TEE_LABELS: Record<FedegolfTeeColor, string> = {
  azul: 'Azul',
  blanco: 'Blanco',
  rojo: 'Rojo',
  negro: 'Negro',
  rojov: 'Dorado',
}

export interface FedegolfTeeInfo {
  color: FedegolfTeeColor
  label: string
  rating: number
  slope: number
  active: boolean // checked="checked" en el HTML
}

export interface FedegolfInfoCancha {
  nombre: string
  par: number
  genero: 'masculino' | 'femenino' | null
  tees: FedegolfTeeInfo[]
  raw: Record<string, string> // respuesta cruda del servidor
}

// ─── Índice de jugador ───────────────────────────────────────────────

export interface FedegolfIndice {
  rut: string
  indice: number | null // null si no se encontró
}

// ─── Miembros de club ────────────────────────────────────────────────

export interface FedegolfMiembro {
  value: string // ID interno
  nombre: string
  apellidoPat: string
  apellidoMat: string
}

// ─── Club ────────────────────────────────────────────────────────────

export type { FedegolfClub } from '@/golf/courses/clubes-fedegolf'
import type { FedegolfClub } from '@/golf/courses/clubes-fedegolf'

// ─── Descarga masiva ─────────────────────────────────────────────────

export interface FedegolfCourseData {
  club: FedegolfClub
  canchas: (FedegolfCancha & { info: FedegolfInfoCancha | null })[]
}

export type FedegolfDownloadProgress = {
  phase: 'canchas' | 'info'
  clubIndex: number
  totalClubs: number
  clubName: string
  canchaIndex?: number
  totalCanchas?: number
}

// ─── Catálogo de clubes federados ────────────────────────────────────

// La lista vive en el motor de golf (src/golf/courses/clubes-fedegolf.ts): la usan el
// nombre oficial del club y el monograma. Se re-exporta para los consumidores de fedegolf.
export { FEDEGOLF_CLUBES } from '@/golf/courses/clubes-fedegolf'
