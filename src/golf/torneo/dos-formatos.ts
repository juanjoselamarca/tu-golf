// «Torneo dos formatos»: dos torneos normales del mismo organizador que se juegan juntos y comparten una portada
// (/evento/[slug]) con un botón por torneo (LB Open 10-dic-2026: Ryder 1-9 arriba, Padre-Hijo 10-18 abajo).
// Acá viven las reglas puras de la portada y del vínculo; los datos en src/lib/data/torneos-dos-formatos.ts.

import { formatLabel } from '@/golf/core/rules'
import { torneoVisiblePublicamente } from '@/golf/tournament-status'
import { hoyosDeLaRondaDelTorneo } from './tarjeta-del-grupo'

/** Lo que la portada necesita de cada torneo. */
export interface TorneoDeLaPortada {
  id: string
  slug: string
  name: string
  status: string | null
  formato_juego: string | null
  modo_juego: string | null
  hole_count: number | null
  hoyo_inicio: number | null
  total_rounds?: number | null
}

/** Largo máximo del nombre del evento (CHECK torneos_dos_formatos_nombre_check). */
export const NOMBRE_EVENTO_MAX = 80

/**
 * «Hoyos 1-9», «Hoyos 10-18» o «18 hoyos». Los hoyos salen de `hoyosDeLaRondaDelTorneo` (la fuente del motor), así
 * que un 9 que no puede salir por el 10 dice lo que de verdad juega.
 */
export function etiquetaDeLosHoyos(t: Pick<TorneoDeLaPortada, 'hole_count' | 'hoyo_inicio' | 'formato_juego'>): string {
  const n = t.hole_count === 9 ? 9 : 18
  if (n === 18) return '18 hoyos'
  const hoyos = hoyosDeLaRondaDelTorneo(t.hoyo_inicio, n, t.formato_juego)
  return `Hoyos ${Math.min(...hoyos)}-${Math.max(...hoyos)}`
}

/** Bajada del botón: «Match Play Neto · Hoyos 1-9», «Scramble Neto · Hoyos 10-18». Formato con `formatLabel` (canónico). */
export function bajadaDelTorneo(t: TorneoDeLaPortada): string {
  const formato = formatLabel(t.formato_juego ?? 'stroke_play', t.modo_juego)
  const rondas = (t.total_rounds ?? 1) > 1 ? ` · ${t.total_rounds} rondas` : ''
  return `${formato} · ${etiquetaDeLosHoyos(t)}${rondas}`
}

/**
 * ¿El botón lleva a la ficha? Solo si la ficha es pública (`torneoVisiblePublicamente`): en borrador la ficha no se
 * abre a nadie más que al organizador, así que el botón queda deshabilitado con «Todavía no abre».
 */
export function botonAbierto(t: Pick<TorneoDeLaPortada, 'status'>): boolean {
  return torneoVisiblePublicamente(t.status)
}

/** ¿La portada se puede compartir? Solo con los DOS torneos públicos (es lo que la RLS deja leer a un anónimo). */
export function portadaCompartible(primero: Pick<TorneoDeLaPortada, 'status'>, segundo: Pick<TorneoDeLaPortada, 'status'>): boolean {
  return botonAbierto(primero) && botonAbierto(segundo)
}

/** ¿Empiezan el mismo día? Compara solo la fecha (YYYY-MM-DD), aunque llegue con hora. Sin fecha = no. */
export function mismaFechaDeInicio(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.slice(0, 10) === b.slice(0, 10)
}

const SEPARADORES_FINALES = /[\s\-–—·:|,/]+$/

/**
 * Nombre sugerido del evento: lo que comparten al inicio los dos nombres («LB Open — Ryder…» y «LB Open — Padre-Hijo»
 * → «LB Open»), cortado en palabra completa. Si no comparten al menos 3 letras, el nombre del torneo actual.
 * Es solo la sugerencia del campo: el organizador lo edita.
 */
export function nombreSugeridoDelEvento(actual: string, otro: string): string {
  const a = actual.trim()
  const b = otro.trim()
  let i = 0
  while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i++
  let comun = a.slice(0, i)
  // Cortar en palabra completa: si el corte cae a mitad de palabra en cualquiera de los dos, retroceder.
  const cortaPalabra = (s: string) => i < s.length && /[\p{L}\p{N}]/u.test(s[i]) && /[\p{L}\p{N}]/u.test(s[i - 1] ?? '')
  if (cortaPalabra(a) || cortaPalabra(b)) comun = comun.replace(/[\p{L}\p{N}]+$/u, '')
  comun = comun.replace(SEPARADORES_FINALES, '').trim()
  const sugerido = comun.replace(/[^\p{L}\p{N}]/gu, '').length >= 3 ? comun : a
  return sugerido.slice(0, NOMBRE_EVENTO_MAX).trim()
}

/** Nombre válido para guardar (mismo CHECK que la base): 1..80 caracteres sin contar espacios de los bordes. */
export function nombreDelEventoValido(nombre: string): boolean {
  const n = nombre.trim()
  return n.length >= 1 && n.length <= NOMBRE_EVENTO_MAX
}

/**
 * Nombre del torneo dentro de su evento (pestañas del en vivo, tarjetas de la portada): sin el nombre del evento al
 * inicio, que ya está en la cabecera («LB Open 2026 — Ryder» en «LB Open 2026» → «Ryder»). Si no lo repite, o si
 * quitarlo lo deja vacío, el nombre completo.
 */
export function nombreEnElEvento(nombreTorneo: string, nombreEvento: string): string {
  const t = nombreTorneo.trim()
  const e = nombreEvento.trim()
  if (!e || t.length <= e.length || t.slice(0, e.length).toLowerCase() !== e.toLowerCase()) return t
  // Solo en palabra completa: «LB Opener» no empieza con el evento «LB Open».
  if (/[\p{L}\p{N}]/u.test(t[e.length])) return t
  const resto = t.slice(e.length).replace(/^[\s\-–—·:|,/]+/, '').trim()
  return resto || t
}

/** Una pestaña del en vivo de un evento: los dos torneos, en el orden de la portada. */
export interface PestanaDelEvento {
  slug: string
  etiqueta: string
  actual: boolean
}

export function pestanasDelEvento(
  evento: { nombre: string; primero: Pick<TorneoDeLaPortada, 'id' | 'slug' | 'name'>; segundo: Pick<TorneoDeLaPortada, 'id' | 'slug' | 'name'> },
  torneoActualId: string,
): PestanaDelEvento[] {
  return [evento.primero, evento.segundo].map(t => ({
    slug: t.slug,
    etiqueta: nombreEnElEvento(t.name, evento.nombre),
    actual: t.id === torneoActualId,
  }))
}

/** Lo que el en vivo de un torneo muestra de su evento: cabecera y pestañas (diseño v26 · 10 y 11). */
export interface EventoDelEnVivo {
  nombre: string
  /** Nombre de la cancha tal como viene (la vista lo acorta), o null. */
  cancha: string | null
  /** YYYY-MM-DD del torneo que se mira, o null. */
  fecha: string | null
  pestanas: PestanaDelEvento[]
}
