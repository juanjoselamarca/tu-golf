/**
 * Oráculo INDEPENDIENTE de la simulación del LB Open: calcula a mano, sin importar nada de src/golf, lo que la app
 * debería mostrar. Reglas usadas (y por qué):
 *  - Course handicap de 9 hoyos (WHS, Regla 6.1b / Apéndice E): round(índice/2 × slope9/113 + (CR9 − par9)).
 *    Si el tee no publica el rating de la mitad, CR9 = rating18/2 y slope9 = slope18 (aproximación; LB-23).
 *  - Match play singles: 100 % de la diferencia de handicaps de juego (Apéndice C de las Reglas de Hándicap). Los
 *    golpes caen en los hoyos de menor SI de los 9 jugados, con la tabla del que RECIBE (decisión LB-22).
 *  - Copa: ganar = valor del match, AS = valor/2 a cada lado (decisión 01-dic).
 *  - Scramble neto: gross de la pareja − hándicap que escribe el comité (en escala de 18; a 9 hoyos se usa la mitad
 *    redondeada, parámetro `hcpA9`). Desempate: últimos 6, últimos 3, último hoyo, con el hcp prorrateado.
 */

export type Tee = { rating: number; slope: number; cr9?: { front?: [number, number]; back?: [number, number] } }
export const PAR_LEONES = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]
export const SI_VARONES = [13, 7, 15, 1, 11, 17, 3, 9, 5, 12, 16, 6, 2, 18, 10, 4, 8, 14]
export const SI_DAMAS = [11, 7, 15, 1, 13, 17, 3, 9, 5, 14, 18, 6, 2, 16, 4, 8, 10, 12]

/** Tees de Los Leones en la base de pruebas (lectura 01-dic). [CR, slope] de cada mitad cuando se publica. */
export const TEES: Record<string, Tee> = {
  negras: { rating: 75.1, slope: 142, cr9: { front: [37.8, 137], back: [37.3, 147] } },
  azul: { rating: 73.3, slope: 136, cr9: { front: [37.2, 132], back: [36.5, 142] } },
  blanco: { rating: 71.6, slope: 129, cr9: { front: [36.2, 128], back: [35.6, 131] } },
  rojo: { rating: 74.8, slope: 131 }, // DAMAS: sin ratings de mitad (LB-23)
}

const redondear = (x: number) => Math.round(x + 1e-9)

export function ch9(indice: number, tee: Tee, mitad: 'front' | 'back'): number {
  const par9 = (mitad === 'front' ? PAR_LEONES.slice(0, 9) : PAR_LEONES.slice(9)).reduce((a, b) => a + b, 0)
  const [cr, slope] = tee.cr9?.[mitad] ?? [tee.rating / 2, tee.slope]
  return redondear((indice / 2) * (slope / 113) + (cr - par9))
}

/** Hoyos (1..18) donde el que recibe tiene golpe, para `golpes` golpes en los hoyos `hoyos`, con la tabla `si`. */
export function hoyosConGolpe(golpes: number, hoyos: number[], si: number[]): Map<number, number> {
  const orden = [...hoyos].sort((a, b) => si[a - 1] - si[b - 1])
  const m = new Map<number, number>()
  for (let g = 0; g < golpes; g++) { const h = orden[g % orden.length]; m.set(h, (m.get(h) ?? 0) + 1) }
  return m
}

export type ResultadoMatch = { ganador: 'A' | 'B' | null; texto: string; hoyosJugados: number; estadoPorHoyo: number[] }

/** Match play neto. `a`/`b`: gross por hoyo (null = no se jugó; 'concedido-a' / 'concedido-b' = hoyo dado). */
export function match(
  a: Array<number | 'gana-a' | 'gana-b'>, b: Array<number | 'gana-a' | 'gana-b'>,
  golpesA: Map<number, number>, golpesB: Map<number, number>, hoyos: number[],
): ResultadoMatch {
  let dif = 0
  const estado: number[] = []
  for (let k = 0; k < hoyos.length; k++) {
    const h = hoyos[k]
    const ga = a[k], gb = b[k]
    if (ga === 'gana-a' || gb === 'gana-a') dif++
    else if (ga === 'gana-b' || gb === 'gana-b') dif--
    else {
      const na = (ga as number) - (golpesA.get(h) ?? 0)
      const nb = (gb as number) - (golpesB.get(h) ?? 0)
      if (na < nb) dif++; else if (nb < na) dif--
    }
    estado.push(dif)
    const quedan = hoyos.length - k - 1
    if (Math.abs(dif) > quedan) {
      return { ganador: dif > 0 ? 'A' : 'B', texto: quedan === 0 ? `${Math.abs(dif)} UP` : `${Math.abs(dif)}&${quedan}`, hoyosJugados: k + 1, estadoPorHoyo: estado }
    }
  }
  return { ganador: dif === 0 ? null : dif > 0 ? 'A' : 'B', texto: dif === 0 ? 'AS' : `${Math.abs(dif)} UP`, hoyosJugados: hoyos.length, estadoPorHoyo: estado }
}

export function puntosCopa(resultados: Array<{ r: ResultadoMatch; valor: number }>): { A: number; B: number } {
  let A = 0, B = 0
  for (const { r, valor } of resultados) {
    if (r.ganador === 'A') A += valor
    else if (r.ganador === 'B') B += valor
    else { A += valor / 2; B += valor / 2 }
  }
  return { A, B }
}

/** Leaderboard del scramble neto con desempate por los últimos 6, 3 y 1 hoyos (hcp prorrateado). Menor = mejor. */
export function leaderboardScramble(parejas: Array<{ id: string; gross: number[]; hcp18: number }>, hcpA9 = (h: number) => redondear(h / 2)) {
  const fila = (p: { id: string; gross: number[]; hcp18: number }) => {
    const h9 = hcpA9(p.hcp18)
    const suma = (n: number) => p.gross.slice(-n).reduce((x, y) => x + y, 0)
    return { id: p.id, gross: suma(9), neto: suma(9) - h9, cb: [suma(6) - (h9 * 6) / 9, suma(3) - (h9 * 3) / 9, suma(1) - h9 / 9] }
  }
  return parejas.map(fila).sort((x, y) => x.neto - y.neto || x.cb[0] - y.cb[0] || x.cb[1] - y.cb[1] || x.cb[2] - y.cb[2])
}

// ── Hándicap de pareja del scramble (35/15, WHS 6.1/Apéndice C) y el del comité llevado a 9 hoyos ───────────────────
const PAR18 = PAR_LEONES.reduce((a, b) => a + b, 0)

/** Course handicap SIN redondear: 18 hoyos (índice × slope/113 + CR − par) o la mitad pedida (índice/2 × slope9/113 + CR9 − par9). */
export function chContinuo(indice: number, tee: Tee, mitad: 'front' | 'back' | null): number {
  if (!mitad) return indice * (tee.slope / 113) + (tee.rating - PAR18)
  const par9 = (mitad === 'front' ? PAR_LEONES.slice(0, 9) : PAR_LEONES.slice(9)).reduce((a, b) => a + b, 0)
  const [cr, slope] = tee.cr9?.[mitad] ?? [tee.rating / 2, tee.slope]
  return (indice / 2) * (slope / 113) + (cr - par9)
}

/** Scramble de 2: 35 % del menor + 15 % del mayor, sobre los course handicaps sin redondear (Apéndice C). */
const equipo3515 = (a: number, b: number) => 0.35 * Math.min(a, b) + 0.15 * Math.max(a, b)

export type MiembroPareja = { indice: number; tee: Tee }

/** HCP de juego de la pareja en la vuelta (10-18): calculado (35/15) o el del comité (número de 18) convertido con
 *  la dificultad de esos 9 hoyos (decisión Juanjo 02-dic: nunca la mitad). */
export function hcpParejaVuelta(m: [MiembroPareja, MiembroPareja], comite18: number | null): { completo: number; juego: number; calculado18: number } {
  const en = (delta: number, mitad: 'back' | null) => equipo3515(chContinuo(m[0].indice + delta, m[0].tee, mitad), chContinuo(m[1].indice + delta, m[1].tee, mitad))
  const calculado18 = redondear(en(0, null))
  if (comite18 == null) return { completo: calculado18, juego: redondear(en(0, 'back')), calculado18 }
  const pendiente18 = en(0, null) - en(-1, null)
  const juego = en(0, 'back') + ((comite18 - en(0, null)) * (en(0, 'back') - en(-1, 'back'))) / pendiente18
  return { completo: comite18, juego: redondear(juego), calculado18 }
}

/** Ranking neto del scramble con el HCP de juego YA a 9 hoyos (sin partir en 2). Desempate últimos 6/3/1 prorrateado. */
export function rankingScramble(parejas: Array<{ id: string; gross: number[]; juego: number }>) {
  return leaderboardScramble(parejas.map((p) => ({ id: p.id, gross: p.gross, hcp18: p.juego })), (h) => h)
}
