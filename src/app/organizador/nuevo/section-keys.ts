// src/app/organizador/nuevo/section-keys.ts
//
// Qué keys raíz del config edita cada sección del wizard. Única fuente para
// mostrar los errores (inválidos en cliente, rechazos del server) debajo de la
// sección correcta. Vive acá y no en cada sección porque cuatro de ellas
// (QueTorneo, Categorias, Rondas, Tees) están reservadas para otros PRs en
// curso; cuando se liberen, cada sección puede exportar las suyas y este
// archivo pasa a re-exportarlas.

import type { TournamentConfig } from '@/lib/draft/types'

type RootKey = keyof TournamentConfig

export const SECTION_KEYS = {
  basico: ['name', 'date_start', 'first_tee_time'],
  portada: ['description', 'cover_image_url'],
  comoJuegan: ['format', 'modo', 'use_handicap', 'hcp_pct'],
  desempate: ['desempate'],
  equipos: ['team_config'],
  matchPlay: ['match_play_config'],
  stableford: ['stableford_config'],
  categorias: ['categories'],
  rondas: ['rounds'],
  inscripcion: ['registration'],
  premios: ['prizes'],
  // Keys que ninguna sección edita a mano (las fija el server o la IA): si la
  // base viene inválida en ellas, el error se muestra al final del formulario.
  admins: ['is_practice', 'pending_confirmations', 'schema_version'],
} as const satisfies Record<string, readonly RootKey[]>

/**
 * Lo que vive dentro de «Más opciones» (paso «Cómo se juega»), sección por sección, con el id de su caja: el pie lleva
 * ahí al tocar «Falta» y el desplegable se abre solo si algo de adentro bloquea o tiene error (escondido no se corrige).
 */
export const SECCIONES_DE_MAS_OPCIONES = [
  { id: 'mas-hcp-de-juego', keys: ['hcp_pct'] },
  { id: 'mas-desempate', keys: SECTION_KEYS.desempate },
  { id: 'mas-equipos', keys: SECTION_KEYS.equipos },
  { id: 'mas-match-play', keys: SECTION_KEYS.matchPlay },
  { id: 'mas-stableford', keys: SECTION_KEYS.stableford },
  { id: 'mas-categorias', keys: SECTION_KEYS.categorias },
  { id: 'mas-inscripcion', keys: SECTION_KEYS.inscripcion },
  { id: 'mas-premios', keys: SECTION_KEYS.premios },
  { id: 'mas-portada', keys: SECTION_KEYS.portada },
  { id: 'mas-admins', keys: SECTION_KEYS.admins },
] as const satisfies readonly { id: string; keys: readonly RootKey[] }[]

export const MAS_OPCIONES_KEYS: readonly RootKey[] = SECCIONES_DE_MAS_OPCIONES.flatMap((s) => s.keys)

/** La key raíz de un campo del borrador: «team_config.size» → «team_config», «categories[0].name» → «categories». */
function raizDelCampo(campo: string): string {
  return campo.split(/[.[]/, 1)[0]
}

/** La caja de «Más opciones» donde se corrige este campo, o null si el campo no vive ahí. */
export function seccionDeMasOpciones(campo: string | null | undefined): string | null {
  if (!campo) return null
  const raiz = raizDelCampo(campo)
  return SECCIONES_DE_MAS_OPCIONES.find((s) => (s.keys as readonly string[]).includes(raiz))?.id ?? null
}

/**
 * ¿Alguna de estas keys raíz tiene un error, junto al campo o debajo de la sección? Sirve para no esconder una
 * sección que el organizador tiene que corregir.
 */
export function hayErrorEn(
  errores: { byPath: Record<string, string>; sectionMessages: Record<string, string[]> },
  keys: readonly string[],
): boolean {
  return keys.some(
    (k) =>
      (errores.sectionMessages[k]?.length ?? 0) > 0 ||
      Object.keys(errores.byPath).some((p) => p === k || p.startsWith(`${k}.`)),
  )
}

/**
 * Campos que muestran su error JUNTO al input (borde + mensaje debajo), como dot-path
 * con `*` para el índice de listas. Un issue cuyo path calza acá no se repite debajo
 * de la sección; el resto (rechazos sin path, keys sin input propio) sí.
 */
export const INLINE_FIELD_PATTERNS = [
  'name',
  'description',
  'date_start',
  'prizes.*.description',
  'prizes.*.position',
  'prizes.*.hole_number',
  'categories.*.name',
  'categories.*.handicap_min',
  'categories.*.handicap_max',
  'registration.max_players',
  'registration.deadline',
  'rounds.*.date',
] as const

/** ¿El dot-path ("prizes.0.description") tiene un input que muestra su error? */
export function isInlineFieldPath(dotPath: string): boolean {
  const parts = dotPath.split('.')
  return INLINE_FIELD_PATTERNS.some((pattern) => {
    const p = pattern.split('.')
    return p.length === parts.length && p.every((seg, i) => seg === '*' ? /^\d+$/.test(parts[i]) : seg === parts[i])
  })
}
