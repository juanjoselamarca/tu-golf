// src/golf/courses/tee-solo-damas.ts
//
// FUENTE ÚNICA de «este tee no existe para este género». Decisión de producto (Juanjo, 18-dic-2026): el tee Rojo es
// SOLO de damas; no existe rojo de varones en ninguna parte de la app.
//
// Por qué hace falta: FedeGolf publica en la ficha VARONES de cada cancha una fila «rojo» (o «rojo - caballeros») con
// `genero='M'` que trae el rating y el slope de DAMAS copiados (Las Brisas 72,3/124; Los Leones 74,8). Es un tee
// inventado: medir a un varón con esa fila le da un hándicap con la carta de las damas. El código las ignora en todas
// partes (también mientras sigan en `course_tees`, hasta que las borre su migración, que va en un PR aparte) y los
// importadores ya no las crean (`esRojoDeVarones`).
//
// La regla, para un jugador concreto (el rojo de una ficha sin rojo propio se busca en la carta DAMAS hermana):
//   - ELEGIDO a mano («Rojo · Damas») por el organizador en el panel de un torneo se respeta para CUALQUIERA, varón
//     incluido, y se mide con la carta y el rating de DAMAS. «Nueva ronda» no se lo ofrece a un varón con género conocido,
//     en ninguna de sus dos pantallas (`teesParaElGenero`).
//   - HEREDADO o implícito NUNCA llega a un varón (`teeHeredadoPara`, la misma regla en los dos lados): el tee del
//     torneo o el default de la categoría (`resolve-player-tee`: sin tee, y el gate de inicio lo pide), el tee de la
//     ronda libre para un jugador sin tee propio (el servidor responde 400 pidiendo su tee y su tarjeta en el
//     formulario dice «Elige tee»), el tee que el asistente preselecciona (`teeSugerido`), el tee habitual del perfil, el recálculo y el banner de tee
//     (`resolverRatingsDeLaFicha`: null), «repetir ronda» (`fetchRondasRecientes`: cae al tee sugerido), y el import de
//     tarjetas y el coach (`resolveTeeRatingsForCourse`: null). Ninguno de esos caminos tiene a alguien que haya visto
//     «Rojo · Damas» y lo haya elegido para ese varón, así que no se adivina un rating que no es el suyo.
//   - Sin género conocido (invitado sin cuenta) no se descarta nada: no se adivina el género.

import { canonicalColor, extractTeeColor } from './tee-resolver'
import { normalizeGender } from './gender-variant'


/**
 * ¿El nombre es un tee rojo? «rojo», «Roja», «rojo - caballeros», «Rojo Damas», «red», «rojo_norte_sur»
 * (multi-recorrido: el color va primero). El color es la primera palabra que es un color (`extractTeeColor`).
 */
export function esTeeRojo(nombre: string | null | undefined): boolean {
  const color = extractTeeColor(nombre)
  // Sin constante de módulo: tee-resolver importa este archivo (import circular); se evalúa al llamar.
  return color != null && canonicalColor(color) === canonicalColor('rojo')
}

/**
 * ¿Ese tee no existe para ese género? Hoy, solo el rojo para varones. `genero` acepta cualquier forma que entienda
 * `normalizeGender` ('M', 'masculino', 'Varones'…); sin género conocido no se descarta nada (no se adivina).
 */
export function teeNoExisteParaElGenero(nombre: string | null | undefined, genero: string | null | undefined): boolean {
  return normalizeGender(genero) === 'M' && esTeeRojo(nombre)
}

/**
 * El tee HEREDADO que le toca a un jugador sin tee propio (el del torneo, el default de la categoría, el de la ronda
 * libre): ese mismo, salvo que no exista para su género (`teeNoExisteParaElGenero`), y entonces null = el jugador
 * tiene que elegir el suyo. FUENTE ÚNICA de la herencia, para torneo (`resolvePlayerTee`) y ronda libre
 * (`verificarTeesDeLaRonda`, la tarjeta del jugador en el formulario).
 */
export function teeHeredadoPara(heredado: string | null | undefined, genero: string | null | undefined): string | null {
  if (!heredado) return null
  return teeNoExisteParaElGenero(heredado, genero) ? null : heredado
}

/** Los tees que se le ofrecen a un jugador para elegir: todos menos los que no existen para su género. */
export function teesParaElGenero<T extends { nombre: string }>(tees: readonly T[], genero: string | null | undefined): T[] {
  return tees.filter(t => !teeNoExisteParaElGenero(t.nombre, genero))
}

/**
 * Los tees que se ofrecen al EDITAR a un jugador que ya tiene el suyo: los de su género más el que tiene, aunque hoy no
 * se le ofrecería (una ronda anterior a la regla). Sin él, la lista mostraría como elegido un tee que no es el suyo.
 */
export function teesParaEditar<T extends { nombre: string }>(tees: readonly T[], genero: string | null | undefined, actual: string | null | undefined): T[] {
  const suyo = actual?.toLowerCase()
  return tees.filter(t => t.nombre.toLowerCase() === suyo || !teeNoExisteParaElGenero(t.nombre, genero))
}

/**
 * ¿La cancha publica tees pero ninguno para este género? (Un varón en una carta que solo tiene el Rojo de damas: 56 cartas
 * DAMAS de FedeGolf.) Para él es una cancha sin tees: no hay cuál elegir, así que tampoco se le exige.
 * En neto tampoco hay hándicap de cancha para él (`src/golf/ronda-libre/neto-sin-tee.ts`).
 */
export function sinTeesParaElGenero(tees: readonly { nombre: string }[], genero: string | null | undefined): boolean {
  return tees.length > 0 && teesParaElGenero(tees, genero).length === 0
}

/** Fila de `course_tees` que no debe existir: un rojo con `genero='M'`. */
export function esRojoDeVarones(tee: { nombre?: string | null; genero?: string | null }): boolean {
  return teeNoExisteParaElGenero(tee.nombre, tee.genero)
}

/** La lista sin las filas de rojo de varones (el resto, en el mismo orden). */
export function sinRojoDeVarones<T extends { nombre?: string | null; genero?: string | null }>(tees: readonly T[]): T[] {
  return tees.filter((t) => !esRojoDeVarones(t))
}

type TeeConNombre = { nombre: string; genero?: string | null }

/** ¿La ficha tiene un rojo propio que sirva (de damas o sin género)? Entonces no se busca en la carta hermana. */
export function tieneRojoPropio(tees: readonly TeeConNombre[]): boolean {
  return sinRojoDeVarones(tees).some((t) => esTeeRojo(t.nombre))
}

/**
 * El tee que corresponde a un nombre buscado por prefijo («rojo» → «rojo», «rojo - damas»): el que se llama
 * EXACTAMENTE así y, si no hay, el primero por nombre. Determinista: la lista de la ronda libre y la búsqueda del
 * rating eligen la misma fila.
 */
export function elegirTeePorNombre<T extends TeeConNombre>(tees: readonly T[], buscado: string): T | null {
  const norm = (n: string) => n.trim().toLowerCase()
  const b = norm(buscado)
  // Sin nombre no hay tee: el prefijo vacío calzaría con todos y saldría uno cualquiera con su rating.
  if (!b) return null
  // Ordenados antes de buscar el exacto: «Green» y «green» (o «green ») pueden convivir en una ficha y el orden de la
  // base no decide cuál sale. Locale fijo: el navegador y el servidor ordenan igual.
  const candidatos = tees
    .filter((t) => norm(t.nombre).startsWith(b))
    .sort((x, y) => norm(x.nombre).localeCompare(norm(y.nombre), 'es') || (x.nombre < y.nombre ? -1 : x.nombre > y.nombre ? 1 : 0))
  return candidatos.find((t) => norm(t.nombre) === b) ?? candidatos[0] ?? null
}

/**
 * El rojo de DAMAS de la carta hermana que hay que sumar a una ficha sin rojo propio (la ficha VARONES de FedeGolf:
 * su único rojo es la fila rojo/M, que no existe). Null si la ficha ya tiene su rojo o la hermana no publica uno.
 */
export function rojoDeLaCartaHermana<T extends TeeConNombre>(propios: readonly T[], hermanos: readonly T[]): T | null {
  if (tieneRojoPropio(propios)) return null
  const rojos = sinRojoDeVarones(hermanos).filter((t) => esTeeRojo(t.nombre))
  return elegirTeePorNombre(rojos, 'rojo') ?? rojos[0] ?? null
}

/**
 * Los tees que se ofrecen en una ronda libre (una sola ficha): los propios sin el rojo de varones y, si la ficha no
 * tiene rojo propio, el rojo de damas de la carta hermana marcado `deOtraCarta` («Rojo · Damas»), con su rating de
 * damas real. Se inserta en su lugar por yardaje (la lista viene del más largo al más corto); sin yardaje, al final.
 * Los tees propios conservan su orden.
 */
export function teesConRojoDeDamas<T extends TeeConNombre & { yardaje_total?: number | null }>(
  propios: readonly T[],
  hermanos: readonly T[],
): Array<T & { deOtraCarta?: boolean }> {
  const lista: Array<T & { deOtraCarta?: boolean }> = sinRojoDeVarones(propios)
  const rojo = rojoDeLaCartaHermana(propios, hermanos)
  if (!rojo) return lista
  const y = rojo.yardaje_total
  const i = y == null ? -1 : lista.findIndex((t) => t.yardaje_total != null && t.yardaje_total < y)
  const conCarta = { ...rojo, deOtraCarta: true }
  if (i < 0) lista.push(conCarta)
  else lista.splice(i, 0, conCarta)
  return lista
}
