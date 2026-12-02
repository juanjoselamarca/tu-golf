import { ch9, hoyosConGolpe, hcpParejaVuelta, match, puntosCopa, rankingScramble, SI_DAMAS, SI_VARONES, TEES, type ResultadoMatch } from './oraculo'
import { INDICE_REINSCRITO, jugador, MATCHES, PAREJAS, TARJETAS_PH, TARJETAS_RYDER } from './datos'

/** Lo que la app DEBE mostrar al terminar, calculado solo con datos.ts + oraculo.ts (nada de src/). */
const indice = (k: string) => jugador(k).indice ?? INDICE_REINSCRITO
const H = [1, 2, 3, 4, 5, 6, 7, 8, 9]

export type MatchEsperado = { id: string; valor: number; ch: [number, number]; golpesEn: number[]; r: ResultadoMatch; ganadorLado: 'Junior' | 'Senior' | null }
/** `comites`: el HCP del comité que de verdad quedó escrito por pareja (si la app obligó a escribirlo en todas). */
export function esperado(comites: Record<string, number | null> = {}) {
  const matches: MatchEsperado[] = MATCHES.map((m) => {
    const ja = jugador(m.junior), jb = jugador(m.senior)
    const ca = ch9(indice(ja.clave), TEES[ja.tee], 'front'), cb = ch9(indice(jb.clave), TEES[jb.tee], 'front')
    const recibe = ca > cb ? ja : jb
    const g = hoyosConGolpe(Math.abs(ca - cb), H, recibe.genero === 'F' ? SI_DAMAS : SI_VARONES)
    const t = TARJETAS_RYDER[m.id]
    const r = match(t.junior, t.senior, ca > cb ? g : new Map(), cb > ca ? g : new Map(), H)
    return { id: m.id, valor: m.valor, ch: [ca, cb], golpesEn: [...g.keys()], r, ganadorLado: r.ganador === 'A' ? 'Junior' : r.ganador === 'B' ? 'Senior' : null }
  })
  const copa = puntosCopa(matches.map((x) => ({ r: x.r, valor: x.valor })))
  const parejas = PAREJAS.map((p) => {
    const miembro = (k: string) => ({ indice: indice(k), tee: TEES[jugador(k).tee] })
    const comite = p.id in comites ? comites[p.id] : p.comite
    const h = hcpParejaVuelta([miembro(p.hijo), miembro(p.padre)], comite)
    return { id: p.id, gross: TARJETAS_PH[p.id], juego: h.juego, completo: h.completo, calculado18: h.calculado18, comite }
  })
  const ranking = rankingScramble(parejas)
  return { matches, copa: { junior: copa.A, senior: copa.B }, parejas, ranking }
}
