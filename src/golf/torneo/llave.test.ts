/**
 * La llave de match play: cuadro, byes, avance, nombres de ronda y ganador con el motor real (`calcularMatchPlay`).
 */
import { describe, it, expect } from 'vitest'
import { calcularMatchPlay, type MatchResult } from '@/golf/formats/match-play'
import {
  adjudicacionAutomaticaEnContra, armarLlave, campeonDeLaLlave, ganadorDelMatchJugado, JUGADORES_MAX_DE_LA_LLAVE, motivoLlave, nombreDeLaRonda, ordenDeSiembra,
  cruceListoParaJugar, llaveDesdeFilas, nombreDelGrupoDelCruce, ordenDelGrupoDelCruce, sembrarPorIndice, siguienteCruce, tamanoDeLaLlave, type FilaDelCruce, type Llave,
} from './llave'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`)

/** Ronda 1 en la que dos siembras se cruzarían si ganan todo: donde sus caminos llegan al mismo cruce. */
function rondaDelEncuentro(llave: Llave, s1: number, s2: number): number {
  const posDe = (s: number) => llave.cruces.find((c) => c.ronda === 1 && (c.a?.siembra === s || c.b?.siembra === s))!.posicion
  let p1 = posDe(s1)
  let p2 = posDe(s2)
  let ronda = 1
  while (p1 !== p2) {
    p1 = Math.floor(p1 / 2)
    p2 = Math.floor(p2 / 2)
    ronda++
  }
  return ronda
}

describe('tamanoDeLaLlave', () => {
  it.each([[2, 2], [3, 4], [4, 4], [5, 8], [8, 8], [9, 16], [33, 64], [64, 64]])('%i jugadores → %i lugares', (n, t) => {
    expect(tamanoDeLaLlave(n)).toBe(t)
  })
})

describe('ordenDeSiembra', () => {
  it('cuadro de 8: [1,8,4,5,2,7,3,6]', () => {
    expect(ordenDeSiembra(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6])
  })
  it('cuadro de 4 y de 2', () => {
    expect(ordenDeSiembra(4)).toEqual([1, 4, 2, 3])
    expect(ordenDeSiembra(2)).toEqual([1, 2])
  })
  it('cada cruce de ronda 1 suma tamaño + 1 y pone la mejor siembra primero', () => {
    for (const t of [2, 4, 8, 16, 32, 64]) {
      const o = ordenDeSiembra(t)
      expect([...o].sort((x, y) => x - y)).toEqual(Array.from({ length: t }, (_, i) => i + 1))
      for (let i = 0; i < t; i += 2) {
        expect(o[i] + o[i + 1]).toBe(t + 1)
        expect(o[i]).toBeLessThan(o[i + 1])
      }
    }
  })
  it('rechaza un tamaño que no es potencia de 2', () => {
    expect(() => ordenDeSiembra(6)).toThrow()
    expect(() => ordenDeSiembra(1)).toThrow()
  })
})

describe('armarLlave: para 2 a 64 jugadores', () => {
  for (let n = 2; n <= JUGADORES_MAX_DE_LA_LLAVE; n++) {
    it(`${n} jugadores`, () => {
      const llave = armarLlave(ids(n))
      const t = tamanoDeLaLlave(n)
      expect(llave.tamano).toBe(t)
      expect(llave.rondas).toBe(Math.log2(t))
      expect(llave.cruces).toHaveLength(t - 1)
      for (let r = 1; r <= llave.rondas; r++) {
        expect(llave.cruces.filter((c) => c.ronda === r).map((c) => c.posicion)).toEqual(Array.from({ length: t / 2 ** r }, (_, i) => i))
      }

      const r1 = llave.cruces.filter((c) => c.ronda === 1)
      // Cada jugador aparece una sola vez en la ronda 1, con su siembra.
      const enR1 = r1.flatMap((c) => [c.a, c.b]).filter((l) => l != null)
      expect(enR1.map((l) => l.jugadorId).sort()).toEqual(ids(n).sort())
      for (const l of enR1) expect(l.jugadorId).toBe(`j${l.siembra}`)

      // tamaño − N byes, a los mejores sembrados; ningún cruce sin jugadores.
      const byes = r1.filter((c) => c.decision === 'bye')
      expect(byes).toHaveLength(t - n)
      expect(byes.map((c) => c.a!.siembra).sort((x, y) => x - y)).toEqual(Array.from({ length: t - n }, (_, i) => i + 1))
      for (const c of byes) {
        expect(c.b).toBeNull()
        expect(c.ganador).toBe(c.a!.jugadorId)
        // El del bye ya está en la ronda 2.
        const s = siguienteCruce(c, llave.rondas)
        if (s) expect(llave.cruces.find((x) => x.ronda === s.ronda && x.posicion === s.posicion)![s.lado]).toEqual(c.a)
      }
      for (const c of r1) {
        expect(c.a).not.toBeNull()
        if (c.decision !== 'bye') {
          expect(c.b).not.toBeNull()
          expect(c.ganador).toBeNull()
          expect(c.decision).toBeNull()
        }
      }

      // Después de la ronda 1 nada nace decidido; solo aparecen los que vienen de un bye, una vez cada uno.
      const despues = llave.cruces.filter((c) => c.ronda > 1)
      for (const c of despues) {
        expect(c.ganador).toBeNull()
        expect(c.decision).toBeNull()
        if (c.ronda > 2) expect([c.a, c.b]).toEqual([null, null])
      }
      const enR2 = despues.flatMap((c) => [c.a, c.b]).filter((l) => l != null).map((l) => l.jugadorId)
      expect(enR2.sort()).toEqual(byes.map((c) => c.a!.jugadorId).sort())
    })
  }
})

describe('armarLlave: siembras', () => {
  it('el 1 y el 2 solo se cruzan en la final; los cuatro mejores, recién en semis', () => {
    for (let n = 2; n <= JUGADORES_MAX_DE_LA_LLAVE; n++) {
      const llave = armarLlave(ids(n))
      expect(rondaDelEncuentro(llave, 1, 2)).toBe(llave.rondas)
      if (n >= 4) {
        for (const [x, y] of [[1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]) expect(rondaDelEncuentro(llave, x, y)).toBeGreaterThanOrEqual(llave.rondas - 1)
      }
    }
  })

  it('5 jugadores: byes al 1, 2 y 3; 4 contra 5; en ronda 2 el 1 espera y el 2 contra el 3 ya está armado', () => {
    const llave = armarLlave(ids(5))
    const r1 = llave.cruces.filter((c) => c.ronda === 1)
    expect(r1.map((c) => [c.a?.siembra ?? null, c.b?.siembra ?? null])).toEqual([[1, null], [4, 5], [2, null], [3, null]])
    const r2 = llave.cruces.filter((c) => c.ronda === 2)
    expect(r2.map((c) => [c.a?.siembra ?? null, c.b?.siembra ?? null])).toEqual([[1, null], [2, 3]])
  })

  it('rechaza un id repetido y una cantidad fuera de rango', () => {
    expect(() => armarLlave(['j1', 'j2', 'j1'])).toThrow()
    expect(() => armarLlave(['j1'])).toThrow()
    expect(() => armarLlave(ids(65))).toThrow()
  })
})

describe('sembrarPorIndice', () => {
  it('índice más bajo primero, sin índice al final; empate por nombre', () => {
    const jugadores = [
      { id: 'x', nombre: 'Jugador 3', indice: null },
      { id: 'y', nombre: 'Jugador 2', indice: 12.4 },
      { id: 'z', nombre: 'Jugador 1', indice: 3.1 },
      { id: 'w', nombre: 'Jugador 0', indice: 12.4 },
    ]
    expect(sembrarPorIndice(jugadores).map((j) => j.id)).toEqual(['z', 'w', 'y', 'x'])
    expect(jugadores[0].id).toBe('x') // no muta la entrada
  })
})

describe('motivoLlave', () => {
  it('menos de 2 y más de 64 tienen motivo; de 2 a 64, no', () => {
    expect(motivoLlave(0)).toMatch(/al menos 2/)
    expect(motivoLlave(1)).toMatch(/al menos 2/)
    expect(motivoLlave(65)).toMatch(/hasta 64/)
    for (let n = 2; n <= 64; n++) expect(motivoLlave(n)).toBeNull()
  })
})

describe('siguienteCruce', () => {
  it('posición / 2; par al lado A, impar al lado B', () => {
    expect(siguienteCruce({ ronda: 1, posicion: 0 }, 3)).toEqual({ ronda: 2, posicion: 0, lado: 'a' })
    expect(siguienteCruce({ ronda: 1, posicion: 1 }, 3)).toEqual({ ronda: 2, posicion: 0, lado: 'b' })
    expect(siguienteCruce({ ronda: 1, posicion: 2 }, 3)).toEqual({ ronda: 2, posicion: 1, lado: 'a' })
    expect(siguienteCruce({ ronda: 1, posicion: 3 }, 3)).toEqual({ ronda: 2, posicion: 1, lado: 'b' })
    expect(siguienteCruce({ ronda: 2, posicion: 1 }, 3)).toEqual({ ronda: 3, posicion: 0, lado: 'b' })
  })
  it('la final no tiene siguiente', () => {
    expect(siguienteCruce({ ronda: 3, posicion: 0 }, 3)).toBeNull()
    expect(siguienteCruce({ ronda: 1, posicion: 0 }, 1)).toBeNull()
  })
})

describe('nombreDeLaRonda', () => {
  it('cuenta desde la final', () => {
    expect([1, 2, 3, 4, 5, 6].map((r) => nombreDeLaRonda(r, 6))).toEqual(['Ronda 1', 'Ronda 2', 'Octavos', 'Cuartos', 'Semifinal', 'Final'])
    expect(nombreDeLaRonda(1, 1)).toBe('Final')
    expect([1, 2].map((r) => nombreDeLaRonda(r, 2))).toEqual(['Semifinal', 'Final'])
  })
})

describe('ganadorDelMatchJugado (motor real, 18 hoyos gross)', () => {
  const hoyos = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
  const tarjeta = (golpes: number[]) => Object.fromEntries(golpes.map((g, i) => [String(i + 1), g]))
  const match = (a: number[], b: number[]): MatchResult =>
    calcularMatchPlay(tarjeta(a), tarjeta(b), hoyos, { courseHandicapA: 0, courseHandicapB: 0, totalHoles: 18, modo: 'gross' })
  const pares = (n: number) => Array(n).fill(4)
  /** Ids de la tarjeta: p1 = primera fila, p2 = segunda. */
  const FILAS = { a: 'p1', b: 'p2' }

  // A gana del 1 al 4, después empatan hasta el 15: 4 UP con 3 por jugar → 4&3.
  const cuatroYTres = match([3, 3, 3, 3, ...pares(11)], pares(15))
  // A gana el 1, B gana el 18: AS al 18.
  const asAl18 = match([3, ...pares(17)], [...pares(17), 3])
  // B gana el 18: 1 UP para B.
  const bUnoArriba = match(pares(18), [...pares(17), 3])

  it('los partidos del test son lo que dicen', () => {
    expect([cuatroYTres.isFinished, cuatroYTres.winner, cuatroYTres.display]).toEqual([true, 'a', '4&3'])
    expect([asAl18.isFinished, asAl18.winner, asAl18.state]).toEqual([true, null, 0])
    expect([bUnoArriba.isFinished, bUnoArriba.winner]).toEqual([true, 'b'])
  })
  it('4&3 con la tarjeta cerrada: gana el de la primera fila de la tarjeta', () => {
    expect(ganadorDelMatchJugado(cuatroYTres, true, FILAS)).toEqual({ estado: 'ganado', ganador: 'p1' })
  })
  it('tarjeta en orden inverso: gana la segunda fila y se devuelve su id (p1), no el de la primera', () => {
    // La primera fila de la tarjeta es p2 y la segunda p1; la segunda gana 1 UP.
    expect(ganadorDelMatchJugado(bUnoArriba, true, { a: 'p2', b: 'p1' })).toEqual({ estado: 'ganado', ganador: 'p1' })
  })
  it('4&3 con la tarjeta sin cerrar: null (un golpe mal tipeado todavía lo cambia)', () => {
    expect(ganadorDelMatchJugado(cuatroYTres, false, FILAS)).toBeNull()
  })
  it('AS al 18 con la tarjeta cerrada: empate, nunca un ganador (lo decide el comité)', () => {
    expect(ganadorDelMatchJugado(asAl18, true, FILAS)).toEqual({ estado: 'empate' })
    expect(ganadorDelMatchJugado(asAl18, false, FILAS)).toBeNull()
  })
  it('AS al 9 en un match de 9 hoyos, tarjeta cerrada: empate; abierta: null', () => {
    const nueve = hoyos.slice(0, 9)
    const asAl9 = calcularMatchPlay(tarjeta([3, ...pares(8)]), tarjeta([...pares(8), 3]), nueve, {
      courseHandicapA: 0, courseHandicapB: 0, totalHoles: 9, modo: 'gross',
    })
    expect([asAl9.isFinished, asAl9.winner, asAl9.state, asAl9.holesPlayed]).toEqual([true, null, 0, 9])
    expect(ganadorDelMatchJugado(asAl9, true, FILAS)).toEqual({ estado: 'empate' })
    expect(ganadorDelMatchJugado(asAl9, false, FILAS)).toBeNull()
  })
  it('1 UP para la segunda fila, cerrado: gana ella', () => {
    expect(ganadorDelMatchJugado(bUnoArriba, true, FILAS)).toEqual({ estado: 'ganado', ganador: 'p2' })
  })
  it('tarjeta cerrada con el match abierto (1 UP al 16, sin concesión): sin_terminar, para que adjudique el comité', () => {
    const unoArribaAl16 = match([3, ...pares(15)], pares(16))
    expect([unoArribaAl16.isFinished, unoArribaAl16.state, unoArribaAl16.holesPlayed]).toEqual([false, 1, 16])
    expect(ganadorDelMatchJugado(unoArribaAl16, true, FILAS)).toEqual({ estado: 'sin_terminar' })
    expect(ganadorDelMatchJugado(unoArribaAl16, false, FILAS)).toBeNull()
  })
  it('en juego o sin empezar con la tarjeta abierta: null', () => {
    const enJuego = match([3, 4, 4], [4, 4, 4])
    expect(enJuego.isFinished).toBe(false)
    expect(ganadorDelMatchJugado(enJuego, false, FILAS)).toBeNull()
    expect(ganadorDelMatchJugado(null, true, FILAS)).toBeNull()
    expect(ganadorDelMatchJugado(null, false, FILAS)).toBeNull()
  })
})

describe('campeonDeLaLlave', () => {
  it('null hasta que se decide la final; después, su ganador', () => {
    const llave = armarLlave(ids(4))
    expect(campeonDeLaLlave(llave)).toBeNull()
    // Semis decididas no hacen campeón.
    for (const c of llave.cruces.filter((x) => x.ronda === 1)) { c.ganador = c.a!.jugadorId; c.decision = 'jugado' }
    expect(campeonDeLaLlave(llave)).toBeNull()
    const final = llave.cruces.find((c) => c.ronda === llave.rondas)!
    final.ganador = 'j2'
    final.decision = 'desempate'
    expect(campeonDeLaLlave(llave)).toBe('j2')
  })
  it('llave de 2: la final es la ronda 1; con 3, el bye no hace campeón', () => {
    const dos = armarLlave(ids(2))
    expect(campeonDeLaLlave(dos)).toBeNull()
    dos.cruces[0].ganador = 'j1'
    expect(campeonDeLaLlave(dos)).toBe('j1')
    expect(campeonDeLaLlave(armarLlave(ids(3)))).toBeNull()
  })
})

describe('cruceListoParaJugar', () => {
  it('los dos lados puestos y sin ganador', () => {
    const llave = armarLlave(ids(5))
    const listos = llave.cruces.filter(cruceListoParaJugar).map((c) => [c.ronda, c.posicion])
    // Ronda 1: solo 4 contra 5 (los demás son byes). Ronda 2: 2 contra 3; el 1 espera rival.
    expect(listos).toEqual([[1, 1], [2, 1]])
    const decidido = { ...llave.cruces[1], ganador: 'j4', decision: 'jugado' as const }
    expect(cruceListoParaJugar(decidido)).toBe(false)
  })
})

describe('llaveDesdeFilas', () => {
  const aFilas = (llave: Llave): FilaDelCruce[] =>
    llave.cruces.map((c) => ({
      ronda: c.ronda, posicion: c.posicion, a: c.a?.jugadorId ?? null, b: c.b?.jugadorId ?? null,
      siembraA: c.a?.siembra ?? null, siembraB: c.b?.siembra ?? null, ganador: c.ganador, decision: c.decision,
    }))

  it('ida y vuelta: las filas de armarLlave reconstruyen la misma llave, en cualquier orden', () => {
    for (const n of [2, 3, 5, 8, 13, 64]) {
      const llave = armarLlave(ids(n))
      expect(llaveDesdeFilas([...aFilas(llave)].reverse())).toEqual(llave)
    }
  })

  it('con un avance y la final decidida, el campeón sale de la reconstrucción', () => {
    const filas = aFilas(armarLlave(ids(2)))
    filas[0] = { ...filas[0], ganador: 'j2', decision: 'desempate' }
    expect(campeonDeLaLlave(llaveDesdeFilas(filas))).toBe('j2')
  })

  it('llave a medio avanzar (5 jugadores, el 4 le ganó al 5): se reconstruye y el 1 contra el 4 queda listo', () => {
    const filas = aFilas(armarLlave(ids(5))).map((f) =>
      f.ronda === 1 && f.posicion === 1 ? { ...f, ganador: 'j4', decision: 'jugado' }
        : f.ronda === 2 && f.posicion === 0 ? { ...f, b: 'j4', siembraB: 4 }
          : f)
    const llave = llaveDesdeFilas(filas)
    const r2p0 = llave.cruces.find((c) => c.ronda === 2 && c.posicion === 0)!
    expect([r2p0.a, r2p0.b]).toEqual([{ jugadorId: 'j1', siembra: 1 }, { jugadorId: 'j4', siembra: 4 }])
    expect(cruceListoParaJugar(r2p0)).toBe(true)
    expect(cruceListoParaJugar(llave.cruces.find((c) => c.ronda === 1 && c.posicion === 1)!)).toBe(false)
    expect(llave.cruces.filter(cruceListoParaJugar).map((c) => [c.ronda, c.posicion])).toEqual([[2, 0], [2, 1]])
  })

  it('la siembra va de 1 al tamaño del cuadro (aunque hoy haya menos inscritos)', () => {
    const base = aFilas(armarLlave(ids(5))) // cuadro de 8
    const con = (cambio: Partial<FilaDelCruce>) => base.map((f, k) => (k === 1 ? { ...f, ...cambio } : f))
    expect(() => llaveDesdeFilas(con({ siembraB: 8 }))).not.toThrow()
    expect(() => llaveDesdeFilas(con({ siembraB: 9 }))).toThrow(/siembra/)
    expect(() => llaveDesdeFilas(con({ siembraA: 0 }))).toThrow(/siembra/)
    expect(() => llaveDesdeFilas(con({ siembraA: 2.5 }))).toThrow(/siembra/)
  })

  it('un jugador contra sí mismo no se reconstruye', () => {
    const base = aFilas(armarLlave(ids(5)))
    expect(() => llaveDesdeFilas(base.map((f, k) => (k === 1 ? { ...f, a: 'j5', siembraA: 5 } : f)))).toThrow(/contra sí mismo/)
  })

  it('lanza con la base inconsistente', () => {
    const base = aFilas(armarLlave(ids(5)))
    const con = (i: number, cambio: Partial<FilaDelCruce>) => base.map((f, k) => (k === i ? { ...f, ...cambio } : f))
    expect(() => llaveDesdeFilas(base.slice(1))).toThrow(/no forman un cuadro/) // falta uno: 6 cruces
    expect(() => llaveDesdeFilas([])).toThrow(/no forman un cuadro/)
    // 15 cruces = cuadro de 16, pero uno repetido deja otro lugar sin cruce.
    const de16 = aFilas(armarLlave(ids(9)))
    expect(() => llaveDesdeFilas([...de16.slice(0, 14), de16[0]])).toThrow(/repetido/)
    // Un cuadro de 128 bien formado (127 cruces vacíos) pasa el tope.
    const de128: FilaDelCruce[] = []
    for (let r = 1; r <= 7; r++) for (let p = 0; p < 128 / 2 ** r; p++) de128.push({ ronda: r, posicion: p, a: null, b: null, siembraA: null, siembraB: null, ganador: null, decision: null })
    expect(() => llaveDesdeFilas(de128)).toThrow(/hasta 64/)
    expect(() => llaveDesdeFilas(con(0, { posicion: 9 }))).toThrow(/fuera del cuadro/)
    expect(() => llaveDesdeFilas(con(1, { ganador: 'j4' }))).toThrow(/no van juntos/)
    expect(() => llaveDesdeFilas(con(1, { ganador: 'j9', decision: 'jugado' }))).toThrow(/no juega/)
    expect(() => llaveDesdeFilas(con(1, { ganador: 'j4', decision: 'sorteo' }))).toThrow(/desconocida/)
    expect(() => llaveDesdeFilas(con(1, { siembraA: null }))).toThrow(/siembra/)
    // base: [0] = 1 contra bye, [1] = 4 contra 5, [4] = ronda 2 posición 0 (el 1 espera rival).
    expect(() => llaveDesdeFilas(con(1, { b: 'j4', siembraB: 4 }))).toThrow(/contra sí mismo/)
    expect(() => llaveDesdeFilas(con(1, { ganador: 'j4', decision: 'bye' }))).toThrow(/bye/) // ronda 1 con los dos lados
    expect(() => llaveDesdeFilas(con(4, { ganador: 'j1', decision: 'bye' }))).toThrow(/bye/) // ronda 2
    expect(base[0].decision).toBe('bye') // el bye legítimo pasa (ida y vuelta)
  })
})

describe('nombre y orden del grupo de un cruce', () => {
  it('Final sin número; las otras rondas con su lugar en el cuadro', () => {
    expect(nombreDelGrupoDelCruce({ ronda: 3, posicion: 0 }, 3)).toBe('Final')
    expect(nombreDelGrupoDelCruce({ ronda: 2, posicion: 1 }, 3)).toBe(`${nombreDeLaRonda(2, 3)} 2`)
    expect(nombreDelGrupoDelCruce({ ronda: 2, posicion: 0 }, 4)).toBe(`${nombreDeLaRonda(2, 4)} 1`)
  })

  it('orden: todos los de una ronda antes que los de la siguiente, sin chocar con los de ronda 1 (0..n/2−1)', () => {
    // Cuadro de 8: ronda 1 usa 0..3, ronda 2 → 4 y 5, final → 6.
    expect(ordenDelGrupoDelCruce({ ronda: 1, posicion: 3 }, 8)).toBe(3)
    expect([0, 1].map((posicion) => ordenDelGrupoDelCruce({ ronda: 2, posicion }, 8))).toEqual([4, 5])
    expect(ordenDelGrupoDelCruce({ ronda: 3, posicion: 0 }, 8)).toBe(6)
    // Cuadro de 64: la final es el cruce 63 (índice 62).
    expect(ordenDelGrupoDelCruce({ ronda: 6, posicion: 0 }, 64)).toBe(62)
  })
})

describe('adjudicacionAutomaticaEnContra (espejo de la función SQL adjudicacion_automatica_en_contra)', () => {
  // Los mismos casos que la tabla de scripts/ci/pruebas-sql/llave-decidir.sql: las dos tienen que dar lo mismo.
  const casos: Array<[string, string | null, string | null, string | null, boolean]> = [
    ['walkover automático ganado por otro', 'walkover', null, 'otro', true],
    ['retiro automático ganado por otro', 'retiro', null, 'otro', true],
    ['walkover del comité', 'walkover', 'org', 'otro', false],
    ['retiro del comité', 'retiro', 'org', 'otro', false],
    ['walkover automático ganado por él', 'walkover', null, 'yo', false],
    ['jugado', 'jugado', null, 'otro', false],
    ['desempate', 'desempate', null, 'otro', false],
    ['bye', 'bye', null, 'otro', false],
    ['sin decidir', null, null, null, false],
    ['walkover sin ganador', 'walkover', null, null, false],
  ]
  it.each(casos)('%s', (_n, decision, decidido_por, ganador_player_id, esperado) => {
    expect(adjudicacionAutomaticaEnContra({ decision, decidido_por, ganador_player_id }, 'yo')).toBe(esperado)
  })
})
