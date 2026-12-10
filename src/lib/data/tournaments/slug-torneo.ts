// src/lib/data/tournaments/slug-torneo.ts
//
// Slug de un torneo (`tournaments.slug`, `/torneo/<slug>`) y de un evento de dos formatos (`torneos_dos_formatos.slug`,
// `/evento/<slug>`). FUENTE ÚNICA: lo usan `publishTournamentFromConfig` (wizard) y `crearVinculo` (evento).
//
// Inbox 160688eb (10-dic): el link compartido decía `lb-ryder-cup-2026-mxgx92qy` y no se entendía. Desde ahora el slug
// sale limpio (`lb-ryder-cup-2026`) si está libre; si ya está tomado, lleva el sufijo temporal de siempre. Solo afecta a
// torneos y eventos NUEVOS: un slug existente no se toca nunca (los links ya compartidos siguen sirviendo).

/**
 * Segmentos fijos que comparten carpeta con un `[slug]` de torneo o evento (`/torneo/unirme`, `/organizador/nuevo`,
 * `/organizador/evento`, `/api/torneos/draft`): un torneo o evento con ese slug quedaría tapado por la ruta fija. Lo ata
 * slug-torneo.test.ts recorriendo TODAS las carpetas `[slug]` de `src/app`: una carpeta fija nueva lo deja en rojo.
 */
export const SLUGS_RESERVADOS: ReadonlySet<string> = new Set(['unirme', 'nuevo', 'evento', 'components', 'draft'])

/**
 * El nombre en kebab-case sin acentos (ñ → n), sin guiones al inicio, al final ni dobles, hasta 50 caracteres. '' si el
 * nombre no tiene letras ni dígitos.
 */
export function baseDelSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 50)
    .replace(/-+$/, '')
}

/**
 * Slug desambiguado: la base + sufijo temporal base36 (`copa-verano-mxgx92qy`). Es el que se usa cuando la base limpia
 * ya está tomada (o es reservada). Un nombre sin letras ni dígitos queda sólo con el sufijo. Siempre cumple
 * `SLUG_TORNEO_VALIDO` (en-vivo-servidor.ts): lo ata slug-torneo.test.ts.
 */
export function genTournamentSlug(name: string, now: number = Date.now()): string {
  const base = baseDelSlug(name)
  const sufijo = now.toString(36)
  return base ? `${base}-${sufijo}` : sufijo
}

/** Los slugs a probar, en orden: el limpio (si sirve) y después el desambiguado. */
export function slugsCandidatos(name: string, now: number = Date.now()): string[] {
  const base = baseDelSlug(name)
  const conSufijo = genTournamentSlug(name, now)
  return base && !SLUGS_RESERVADOS.has(base) ? [base, conSufijo] : [conSufijo]
}

/** Error de PostgREST/Postgres, lo mínimo para reconocer un slug repetido. */
export interface ErrorDeInsert {
  code?: string | null
  message?: string | null
  details?: string | null
}

/**
 * ¿El insert falló porque el slug ya existe? Solo el índice único del slug (`*_slug_key`): un 23505 de otra clave (el id
 * de un reintento, el código de inscripción) NO se reintenta con otro slug, se devuelve tal cual.
 */
export function esSlugRepetido(error: ErrorDeInsert | null | undefined): boolean {
  if (!error || error.code !== '23505') return false
  return `${error.message ?? ''} ${error.details ?? ''}`.includes('_slug_key')
}

/**
 * Inserta probando el slug limpio y, si ya está tomado, el desambiguado. El índice único de la base decide (sin
 * leer antes: dos organizadores creando «Copa Verano» al mismo tiempo no chocan). Devuelve el resultado del último
 * intento y el slug que usó.
 */
export async function insertarConSlugLimpio<R extends { error: ErrorDeInsert | null }>(
  name: string,
  insertar: (slug: string) => PromiseLike<R>,
  now: number = Date.now(),
): Promise<{ slug: string; resultado: R }> {
  const candidatos = slugsCandidatos(name, now)
  let slug = candidatos[0]
  let resultado = await insertar(slug)
  for (const siguiente of candidatos.slice(1)) {
    if (!esSlugRepetido(resultado.error)) break
    slug = siguiente
    resultado = await insertar(slug)
  }
  return { slug, resultado }
}
