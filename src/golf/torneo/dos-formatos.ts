// «Torneo dos formatos»: dos torneos normales del mismo organizador que se juegan juntos y comparten una portada
// (/evento/[slug]) con un botón por torneo (LB Open 10-dic-2026: Ryder 1-9 arriba, Padre-Hijo 10-18 abajo).
// Acá viven las reglas puras de la portada y del vínculo; los datos en src/lib/data/torneos-dos-formatos.ts.

import { formatLabel } from '@/golf/core/rules'
import { resolveFormatoJuego } from '@/golf/formats'
import { torneoVisiblePublicamente } from '@/golf/tournament-status'
import { MITAD_DE_LA_TARJETA, ROTULO_DEL_NUEVE } from './nueve-del-torneo'
import { hoyosDeLaRondaDelTorneo, puedeSalirPorElDiez, type HoyoDeSalidaDelTorneo } from './tarjeta-del-grupo'

/** Lo que la portada necesita de cada torneo. */
export interface TorneoDeLaPortada {
  id: string
  slug: string
  name: string
  status: string | null
  formato_juego: string | null
  /** Respaldo de `formato_juego` en torneos viejos (`resolveFormatoJuego`). */
  format: string | null
  modo_juego: string | null
  hole_count: number | null
  hoyo_inicio: number | null
  total_rounds?: number | null
  /** Copa: nombres de sus dos lados (`ladosDeLaCopa`, A y B), para acortar su nombre en el evento. */
  lados?: readonly [string, string] | null
}

/**
 * ¿El visor puede unirse por su cuenta (código «Únete», pestaña «Unirse», botón de inscribirse)?
 * Solo un torneo que acepta inscripciones y NO es parte de un evento de dos formatos: en un evento (LB Open) inscribe el
 * comité (decisión de Juanjo, 1-dic-2026). Predicado ÚNICO de la ficha: todo lo que ofrece unirse sale de acá. La hoja
 * «¿Estás jugando?» es vista, no unirse: va con `seVeComoEvento`.
 */
export function seUnePorSuCuenta(args: { inscribible: boolean; enEvento: EnEvento }): boolean {
  return args.inscribible && !inscribeElComite(args.enEvento)
}

/**
 * ¿Inscribe el comité (torneo de un evento de dos formatos)? `null` (no se pudo leer) cuenta como evento: invitar a
 * inscribirse de más manda a alguien a hacerlo donde inscribe el comité. Lo usan unirse (`seUnePorSuCuenta`) y el
 * label del estado («Por jugar» en vez de «Inscripciones abiertas», `badgeDelTorneo`).
 */
export function inscribeElComite(enEvento: EnEvento): boolean {
  return enEvento !== false
}

/**
 * ¿El torneo es parte de un evento de dos formatos? `null` = no se pudo leer. Cada pantalla decide hacia dónde caer:
 * unirse (`seUnePorSuCuenta`) cae a «evento»; la vista (`seVeComoEvento`) cae a «torneo suelto».
 */
export type EnEvento = boolean | null

/**
 * ¿La vista se pinta como la del evento (neto en verde / ámbar, sin la hoja «¿Estás jugando?»)? Solo si se SABE que es
 * de un evento: con la lectura caída el torneo se ve como siempre. Lo usan la ficha y el en vivo (misma lectura:
 * `fetchEventoDelTorneo`).
 */
export function seVeComoEvento(enEvento: EnEvento): boolean {
  return enEvento === true
}

/**
 * ¿La ficha ofrece la hoja «¿Estás jugando?» (`TournamentBottomSheet`)? Su «Soy jugador» lleva a anotar si el visor ya
 * tiene dónde (`puedeAnotar`) y si no, a unirse. En un evento no va (`seVeComoEvento`: tapaba la copa); con la lectura
 * caída (`null`) solo si lleva a anotar: a unirse no, porque en el evento inscribe el comité (`inscribeElComite`).
 */
export function ofreceHojaSoyJugador(args: { enEvento: EnEvento; puedeAnotar: boolean }): boolean {
  if (seVeComoEvento(args.enEvento)) return false
  return args.puedeAnotar || !inscribeElComite(args.enEvento)
}

/** Largo máximo del nombre del evento (CHECK torneos_dos_formatos_nombre_check). */
export const NOMBRE_EVENTO_MAX = 80

/**
 * FUENTE ÚNICA del nombre de cada nueve (las palabras salen de `ROTULO_DEL_NUEVE`/`MITAD_DE_LA_TARJETA`, `nueve-del-torneo.ts`). `hoyos` es el rótulo de la portada y del selector («Hoyos 1-9»); `jerga` es como
 * se dice en la cancha (paso «Cancha» del diseño v4: «Front 9 · Out»). Jerga de golf, no se traduce.
 */
export const NUEVES: Readonly<Record<HoyoDeSalidaDelTorneo, { hoyos: string; jerga: string }>> = {
  1: { hoyos: 'Hoyos 1-9', jerga: `${ROTULO_DEL_NUEVE.front} · ${MITAD_DE_LA_TARJETA.front}` },
  10: { hoyos: 'Hoyos 10-18', jerga: `${ROTULO_DEL_NUEVE.back} · ${MITAD_DE_LA_TARJETA.back}` },
}

/** El nombre en la cancha de cada nueve, por hoyo de salida (`NUEVES[h].jerga`). */
export const NOMBRE_DEL_NUEVE: Readonly<Record<HoyoDeSalidaDelTorneo, string>> = { 1: NUEVES[1].jerga, 10: NUEVES[10].jerga }

/**
 * «Hoyos 1-9», «Hoyos 10-18» o «18 hoyos» (con `estilo: 'jerga'`, «Front 9 · Out» / «Back 9 · In»). Los hoyos salen de
 * `hoyosDeLaRondaDelTorneo` (la fuente del motor) con el formato resuelto (`resolveFormatoJuego`), así que un 9 que no puede salir por el 10 dice lo que de verdad juega.
 */
export function etiquetaDeLosHoyos(
  t: Pick<TorneoDeLaPortada, 'hole_count' | 'hoyo_inicio' | 'formato_juego' | 'format'>,
  estilo: 'hoyos' | 'jerga' = 'hoyos',
): string {
  const n = t.hole_count === 9 ? 9 : 18
  if (n === 18) return '18 hoyos'
  const salida: HoyoDeSalidaDelTorneo = Math.min(...hoyosDeLaRondaDelTorneo(t.hoyo_inicio, n, resolveFormatoJuego(t))) === 10 ? 10 : 1
  return NUEVES[salida][estilo]
}

/**
 * FUENTE ÚNICA de «un Back 9 que el formato elegido no juega»: un 9 por el 10 al que le pusieron un formato que no puede
 * salir por el 10 (`puedeSalirPorElDiez`). Se publica/guarda por el 1 (`hoyoDeSalidaEfectivo`), así que se avisa: crear
 * torneo (paso 3) y Editar torneo usan esta misma regla y este mismo texto.
 */
export function vuelveAlFront(holeCount: number | null | undefined, hoyoInicio: unknown, formato: string | null | undefined): boolean {
  return holeCount === 9 && hoyoInicio === 10 && !puedeSalirPorElDiez(9, formato)
}

/** El aviso de `vuelveAlFront`: «Match Play no se juega por el Back 9: el torneo sale por el Front 9 · Out.» */
export function avisoDeVueltaAlFront(formato: string): string {
  return `${formatLabel(formato)} no se juega por el ${NUEVES[10].jerga.split(' · ')[0]}: el torneo sale por el ${NUEVES[1].jerga}.`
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
export function nombreEnElEvento(
  nombreTorneo: string,
  nombreEvento: string,
  /** Nombres de los dos lados si el torneo es una copa (`ladosDeLaCopa`): el «Junior vs Senior» ya está en el marcador. */
  lados?: readonly [string, string] | null,
): string {
  const t = nombreTorneo.trim()
  // 1) Las palabras iniciales que comparte con el evento («SIM LB Open 2026» / «SIM LB Ryder» → «Ryder»), en palabra
  //    completa y sin importar mayúsculas; los separadores que queden adelante («—», «:», «-») se van con ellas.
  const palabrasEvento = nombreEvento.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const partes = t.split(/(\s+)/)
  let k = 0
  let idx = 0
  while (idx < partes.length && k < palabrasEvento.length) {
    const p = partes[idx]
    if (/^\s+$/.test(p)) { idx++; continue }
    if (p.toLowerCase().replace(/[:\-–—·|,]+$/, '') !== palabrasEvento[k]) break
    k++
    idx++
  }
  let resto = (k > 0 ? partes.slice(idx).join('') : t).replace(/^[\s\-–—·:|,/]+/, '').trim()
  // 2) Copa: sin el sufijo «<lado> vs <lado>» (en cualquier orden).
  if (lados && resto) {
    const esc = (x: string) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const [a, b] = lados.map(esc)
    const vs = '\\s+(?:vs\\.?|v\\.?|versus)\\s+'
    const sufijo = new RegExp(`[\\s\\-–—·:|,]*(?:${a}${vs}${b}|${b}${vs}${a})\\s*$`, 'iu')
    resto = resto.replace(sufijo, '').trim()
  }
  return resto || t
}

/** Una pestaña del en vivo de un evento: los dos torneos, en el orden de la portada. */
export interface PestanaDelEvento {
  slug: string
  etiqueta: string
  actual: boolean
}

export function pestanasDelEvento(
  evento: { nombre: string; primero: Pick<TorneoDeLaPortada, 'id' | 'slug' | 'name' | 'lados'>; segundo: Pick<TorneoDeLaPortada, 'id' | 'slug' | 'name' | 'lados'> },
  torneoActualId: string,
): PestanaDelEvento[] {
  return [evento.primero, evento.segundo].map(t => ({
    slug: t.slug,
    etiqueta: nombreEnElEvento(t.name, evento.nombre, t.lados),
    actual: t.id === torneoActualId,
  }))
}

/** Lo que el en vivo de un torneo muestra de su evento: cabecera y pestañas (diseño v26 · 10 y 11). */
export interface EventoDelEnVivo {
  nombre: string
  /** Slug del evento: la vuelta a la portada y lo que se comparte. */
  slug: string
  /**
   * La portada se abre para cualquiera (los dos torneos públicos: `portadaCompartible`). Si no, el en vivo no enlaza
   * ni comparte una portada que al anónimo le daría 404: comparte el torneo que se mira.
   */
  portadaPublica: boolean
  /** El club como lo publica FedeGolf, entero y sin recorrido (`clubDelTorneo`), o null. */
  cancha: string | null
  /** YYYY-MM-DD del torneo que se mira, o null. */
  fecha: string | null
  /** La foto del evento (`fotoDelEvento`); null/ausente = la foto de cancha de la marca. */
  foto?: string | null
  pestanas: PestanaDelEvento[]
}
