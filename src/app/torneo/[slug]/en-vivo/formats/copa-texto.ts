// Textos de la copa Ryder en vivo (LB-4). Puros: los prueba copa-texto.test.ts.
import type { CopaEnVivo, HoyoDelMatchEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'

/** 3.5 → "3½", 0.5 → "½", 2 → "2". */
export function puntosDeCopa(n: number): string {
  const entero = Math.floor(n)
  const medio = n - entero >= 0.5
  if (!medio) return String(entero)
  return entero === 0 ? '½' : `${entero}½`
}

/** Titular de la copa: decidida, virtual o qué falta para ganar. */
export function titularDeLaCopa(copa: CopaEnVivo): string | null {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  if (marcador.decidida === 'empate') return 'Copa empatada'
  if (marcador.decidida) return `${lados[marcador.decidida].nombre} gana la copa`
  if (marcador.virtual === 'empate') return 'Copa empatada · falta cerrar tarjetas'
  if (marcador.virtual) return `${lados[marcador.virtual].nombre} gana · falta cerrar tarjetas`
  return `Gana el primero en llegar a ${puntosDeCopa(marcador.puntosParaGanar)}`
}

/** Último hoyo jugado del match (el número, no la cantidad): null si no empezó. */
export function ultimoHoyoJugado(m: Pick<MatchEnVivo, 'hoyos'>): number | null {
  const jugados = m.hoyos.filter((h) => h.resultado !== 'not_played' && !h.trasElCierre)
  return jugados.length > 0 ? jugados[jugados.length - 1].numero : null
}

/** Línea de estado bajo el match. */
export function estadoDelMatch(m: MatchEnVivo): string {
  switch (m.estado) {
    case 'sin_empezar': return 'Por salir'
    case 'cerrado': return 'Final'
    case 'por_cerrar': return 'Falta cerrar la tarjeta'
    case 'en_juego': {
      const ultimo = ultimoHoyoJugado(m)
      return ultimo != null ? `Tras el hoyo ${ultimo}` : 'En juego'
    }
  }
}

/** Texto del marcador del match: "Ana 2 UP", "Ana gana 3&2", "AS", "Empate". */
export function marcadorConNombre(m: MatchEnVivo): string {
  if (!m.marcador) return ''
  const terminado = m.estado === 'cerrado' || m.estado === 'por_cerrar'
  if (!m.lider) return terminado ? 'Empate' : 'AS'
  const nombre = m.lider === 'a' ? m.a.nombre : m.b.nombre
  return terminado ? `${nombre} gana ${m.marcador}` : `${nombre} ${m.marcador}`
}

/**
 * Marcador corto de la fila (el líder va en negrita y con el color de su lado): "5&4", "2 UP",
 * "AS", "Empate". El texto con nombre (`marcadorConNombre`) va al lector de pantalla.
 */
export function marcadorCorto(m: MatchEnVivo): string {
  if (!m.marcador) return ''
  if (!m.lider) return m.estado === 'cerrado' || m.estado === 'por_cerrar' ? 'Empate' : 'AS'
  return m.marcador
}

/** Golpes de un jugador en el hoyo: "Conc." si lo concedió, "—" sin anotar. */
export function golpesDelHoyo(h: HoyoDelMatchEnVivo, lado: 'a' | 'b'): string {
  if (h.resultado === (lado === 'a' ? 'conceded_a' : 'conceded_b')) return 'Conc.'
  const golpes = lado === 'a' ? h.golpesA : h.golpesB
  return golpes == null || golpes < 1 ? '—' : String(golpes)
}

/** Qué pasó en el hoyo, con nombres. */
export function resultadoDelHoyo(h: HoyoDelMatchEnVivo, a: string, b: string): string {
  switch (h.resultado) {
    case 'won_a': return `Gana ${a}`
    case 'won_b': return `Gana ${b}`
    case 'halved': return 'Empatado'
    case 'conceded_a': return `${a} concedió`
    case 'conceded_b': return `${b} concedió`
    case 'not_played': return h.trasElCierre ? 'No se jugó: el match ya estaba cerrado' : 'Sin anotar'
  }
}

/** Cómo queda el match tras el hoyo: "Ana 1 UP" o "AS". */
export function estadoTrasElHoyo(h: HoyoDelMatchEnVivo, a: string, b: string): string {
  if (h.resultado === 'not_played') return ''
  if (h.estado === 0) return 'AS'
  return `${h.estado > 0 ? a : b} ${Math.abs(h.estado)} UP`
}

/** Hoyo que se muestra al abrir el match: el último jugado, o el primero. */
export function indiceInicialDelHoyo(m: Pick<MatchEnVivo, 'hoyos'>): number {
  const ultimo = ultimoHoyoJugado(m)
  const i = ultimo == null ? 0 : m.hoyos.findIndex((h) => h.numero === ultimo)
  return Math.max(i, 0)
}
