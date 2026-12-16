import { describe, expect, it } from 'vitest'
import {
  flechasDelGwi, gwiDelPadreHijoEnVivo, huellaDelPadreHijo, netoParaElGwi, todasTerminadas, transicionDelPadreHijo,
} from './transiciones-del-padre-hijo'
import type { LiveTeam } from '../types'
import { posicionesDeEquipos } from '../posiciones-en-vivo'
import { scrambleResultsToLiveTeams } from '../scrambleTeamsToLive'
import { computeScrambleStandings } from '@/golf/leaderboard/team-standings'
import { BASE_PH, CASOS_PH, HOYOS_PH, TERMINADAS_PH, pareja } from './__fixtures__/padre-hijo'

const gwi = (equipos: typeof BASE_PH) => gwiDelPadreHijoEnVivo(equipos, HOYOS_PH)!
const flechas = (despues: typeof BASE_PH) => flechasDelGwi(gwi(BASE_PH), gwi(despues))
const marcadas = (despues: typeof BASE_PH) => [...transicionDelPadreHijo(BASE_PH, despues).marcadas].sort()

// criterios-aceptacion.md §A (Padre-Hijo): GWI después, flecha (1 ▲, −1 ▼, 0 nada) y fila marcada.
describe('Padre-Hijo: números y flechas de criterios §A', () => {
  it('eagle, pasa a liderar: Chadwick 52 ▲*, Lamarca 27 ▼, Ross 16 ▼, Vidal 5 ▼, Soto 1', () => {
    expect(gwi(CASOS_PH.eagle)).toEqual({ cha: 52, lam: 27, ros: 16, vid: 5, sot: 1 })
    expect(flechas(CASOS_PH.eagle)).toEqual({ cha: 1, lam: -1, ros: -1, vid: -1, sot: 0 })
    expect(marcadas(CASOS_PH.eagle)).toEqual(['cha'])
  })
  it('suben dos a la vez: Lamarca 47 ▼, Ross 27 ▼, Chadwick 9 ▲*, Vidal 17 ▲*, Soto 1', () => {
    expect(gwi(CASOS_PH.subenDos)).toEqual({ lam: 47, ros: 27, cha: 9, vid: 17, sot: 1 })
    expect(flechas(CASOS_PH.subenDos)).toEqual({ lam: -1, ros: -1, cha: 1, vid: 1, sot: 0 })
    expect(marcadas(CASOS_PH.subenDos)).toEqual(['cha', 'vid'])
  })
  it('una pareja baja: Lamarca 66 ▲, Ross 9 ▼, Chadwick 9 ▲, Vidal 15 ▲, Soto 2 ▲; nadie marcado', () => {
    expect(gwi(CASOS_PH.bajaUna)).toEqual({ lam: 66, ros: 9, cha: 9, vid: 15, sot: 2 })
    expect(flechas(CASOS_PH.bajaUna)).toEqual({ lam: 1, ros: -1, cha: 1, vid: 1, sot: 1 })
    expect(marcadas(CASOS_PH.bajaUna)).toEqual([])
  })
  it('empatan el liderato: Lamarca 43 ▼ (sin marca), Ross 43 ▲*, Chadwick 4 ▼, Vidal 9 ▼, Soto 1', () => {
    expect(gwi(CASOS_PH.empatan)).toEqual({ lam: 43, ros: 43, cha: 4, vid: 9, sot: 1 })
    expect(flechas(CASOS_PH.empatan)).toEqual({ lam: -1, ros: 1, cha: -1, vid: -1, sot: 0 })
    expect(marcadas(CASOS_PH.empatan)).toEqual(['ros'])
  })
  it('el comité corrige: nadie marcado, sin tira; Lamarca 46, Ross 26, Chadwick 17, Vidal 10', () => {
    const g = gwi(CASOS_PH.comite)
    expect({ lam: g.lam, ros: g.ros, cha: g.cha, vid: g.vid }).toEqual({ lam: 46, ros: 26, cha: 17, vid: 10 })
    const t = transicionDelPadreHijo(BASE_PH, CASOS_PH.comite)
    expect(t.correccion).toBe(true)
    expect([...t.marcadas]).toEqual([])
    expect(t.jugadas).toEqual([])
  })
})

describe('Padre-Hijo: la tira solo con cambio de líder', () => {
  it('nuevos líderes, con el hoyo y su bruto', () => {
    expect(transicionDelPadreHijo(BASE_PH, CASOS_PH.eagle).jugadas.map((j) => j.texto))
      .toEqual(['Chadwick · Chadwick, eagle en el 16 · nuevos líderes'])
  })
  it('alcanzar al líder: «empatan el liderato», nunca «nuevos líderes»', () => {
    expect(transicionDelPadreHijo(BASE_PH, CASOS_PH.empatan).jugadas.map((j) => j.texto))
      .toEqual(['Ross · Ross, birdie en el 15 · empatan el liderato'])
  })
  it('sin cambio de líder no hay tira (suben dos, baja una)', () => {
    expect(transicionDelPadreHijo(BASE_PH, CASOS_PH.subenDos).jugadas).toEqual([])
    expect(transicionDelPadreHijo(BASE_PH, CASOS_PH.bajaUna).jugadas).toEqual([])
  })
  it('más de un hoyo nuevo entre dos fotos: la tira va sin el hoyo', () => {
    const antes = BASE_PH.map((t) => (t.id === 'cha' ? pareja('cha', -2, 5) : t))
    expect(transicionDelPadreHijo(antes, CASOS_PH.eagle).jugadas.map((j) => j.texto))
      .toEqual(['Chadwick · Chadwick · nuevos líderes'])
  })
  it('una corrección que cambia el líder no lleva tira ni marca', () => {
    const corregido = [pareja('ros', -5, 5), pareja('lam', -4, 6), pareja('cha', -2, 6), pareja('vid', -2, 5), pareja('sot', -1, 6)]
    expect(transicionDelPadreHijo(BASE_PH, corregido)).toMatchObject({ correccion: true, jugadas: [] })
  })
})

describe('Padre-Hijo: bordes', () => {
  it('con todas las parejas terminadas no hay GWI (aunque haya empate en el 1º)', () => {
    expect(todasTerminadas(TERMINADAS_PH, HOYOS_PH)).toBe(true)
    expect(gwiDelPadreHijoEnVivo(TERMINADAS_PH, HOYOS_PH)).toBeNull()
    // Con una sola todavía en cancha, sí.
    const casi = TERMINADAS_PH.map((t) => (t.id === 'sot' ? pareja('sot', -1, 8) : t))
    expect(gwiDelPadreHijoEnVivo(casi, HOYOS_PH)).not.toBeNull()
  })
  it('subir sin posición previa (primer hoyo) no marca', () => {
    const antes = BASE_PH.map((t) => (t.id === 'sot' ? { ...pareja('sot', 0, 0), clave_empate: undefined } : t))
    const despues = [pareja('sot', -5, 1, 2), ...BASE_PH.filter((t) => t.id !== 'sot')]
    expect([...transicionDelPadreHijo(antes, despues).marcadas]).toEqual([])
  })
  it('otra competencia (cambian las parejas): nada se compara', () => {
    expect(transicionDelPadreHijo(BASE_PH, CASOS_PH.eagle.slice(0, 4))).toMatchObject({ jugadas: [], correccion: false })
    expect([...transicionDelPadreHijo(BASE_PH, CASOS_PH.eagle.slice(0, 4)).marcadas]).toEqual([])
  })
  it('datos raros no lanzan', () => {
    const raro = [{ ...pareja('a', Number.NaN, 3), hoyos: undefined }, pareja('b', 0, 2)]
    expect(() => gwiDelPadreHijoEnVivo(raro, HOYOS_PH)).not.toThrow()
    expect(gwiDelPadreHijoEnVivo(raro, 0)).toBeNull()
    expect(gwiDelPadreHijoEnVivo([], HOYOS_PH)).toBeNull()
    expect(() => transicionDelPadreHijo(raro, raro)).not.toThrow()
  })
  it('la huella cambia con el neto o el thru, no con el hoyo a hoyo', () => {
    expect(huellaDelPadreHijo(BASE_PH)).toBe(huellaDelPadreHijo(BASE_PH.map((t) => ({ ...t, hoyos: [] }))))
    expect(huellaDelPadreHijo(BASE_PH)).not.toBe(huellaDelPadreHijo(CASOS_PH.comite))
  })
})

// Fable #1088: el GWI proyecta los hoyos que faltan EN NETO. Su neto es el neto por SI de lo jugado
// (gross_vs_par − golpes_jugados), no `vs_par`: en la copa en juego ese ya restó el hándicap completo.
describe('Padre-Hijo: neto que alimenta el GWI (sin doble conteo de golpes)', () => {
  const HOYOS = [5, 1, 7, 3, 9, 2, 8, 4, 6].map((si, i) => ({ numero: 10 + i, par: 4, stroke_index: si * 2 }))
  const numeros = HOYOS.map((h) => h.numero)
  const equipo = (id: string, gross: number[], hcpJuego: number) => ({
    id, nombre: id, scores: Object.fromEntries(gross.map((g, i) => [String(10 + i), g])), teamHandicap: hcpJuego * 2, teamHandicapJuego: hcpJuego,
  })
  /** La tabla tal como sale del servidor: motor → (neto en vivo si la copa está en juego) → LiveTeam. */
  const tabla = (netoEnVivo: boolean, ...equipos: ReturnType<typeof equipo>[]) =>
    scrambleResultsToLiveTeams(computeScrambleStandings(equipos, HOYOS, 36, 'scramble', 'neto', numeros, netoEnVivo), {}, 'neto')

  it('sin salir: 0, tenga los golpes que tenga', () => {
    const [t] = tabla(true, equipo('sot', [], 3))
    expect(netoParaElGwi(t)).toBe(0)
  })

  it('a mitad de vuelta: el neto por SI de lo jugado (en vivo −3, por SI −2)', () => {
    const [t] = tabla(true, equipo('vid', [4, 4, 4, 4], 3))
    expect(t.vs_par).toBe(-3)
    expect(netoParaElGwi(t)).toBe(-2)
  })

  it('con el torneo sin aceptar scores (sin neto en vivo) y tarjetas parciales: el mismo neto y el mismo GWI', () => {
    const equipos = [equipo('lam', [4, 4, 3, 4, 4, 4], 3), equipo('vid', [4, 4, 4, 4], 3), equipo('sot', [], 2)]
    const enJuego = tabla(true, ...equipos)
    const sinAceptar = tabla(false, ...equipos)
    const por = (ts: LiveTeam[]) => Object.fromEntries(ts.map((t) => [t.id, netoParaElGwi(t)]))
    expect(por(sinAceptar)).toEqual(por(enJuego))
    expect(gwiDelPadreHijoEnVivo(sinAceptar, 9)).toEqual(gwiDelPadreHijoEnVivo(enJuego, 9))
  })

  it('sin salir con HCP de vuelta 3 contra el líder −4 en vivo con 3 por jugar: favorece claramente al líder', () => {
    // Líder: recibe 3, 6 hoyos jugados con −1 bruto → en vivo −4; 2 de sus golpes cayeron en lo jugado y 1 le queda
    // en los 3 hoyos por jugar → neto por SI −3.
    const lider: LiveTeam = { ...pareja('lam', -4, 6), gross_vs_par: -1, golpes_jugados: 2 }
    const [sinSalir] = tabla(true, equipo('sot', [], 3))
    const g = gwiDelPadreHijoEnVivo([lider, sinSalir], HOYOS_PH)!
    // Con el modelo del SPEC (cada hoyo que falta, en neto): 66 % contra 34 %. Con el doble conteo la pareja sin salir
    // competía con −3 más nueve hoyos en neto y quedaba por delante.
    expect(g).toEqual({ lam: 66, sot: 34 })
  })

  it('falta el dato (respuesta vieja en caché): sin GWI, nunca con el neto de la tabla', () => {
    const vieja: LiveTeam = { ...pareja('lam', -4, 6), golpes_jugados: undefined }
    expect(netoParaElGwi(vieja)).toBeNull()
    expect(netoParaElGwi({ ...pareja('lam', -4, 6), gross_vs_par: undefined })).toBeNull()
    expect(netoParaElGwi({ ...pareja('lam', -4, 6), golpes_jugados: Number.NaN })).toBeNull()
    expect(gwiDelPadreHijoEnVivo([vieja, ...BASE_PH.slice(1)], HOYOS_PH)).toBeNull()
  })

  it('la huella cambia si cambian los golpes jugados (el GWI se recalcula)', () => {
    expect(huellaDelPadreHijo([pareja('lam', -4, 6)])).not.toBe(huellaDelPadreHijo([{ ...pareja('lam', -4, 6), golpes_jugados: 3 }]))
  })
})

// Fable #1088 P1: la columna se va solo cuando ya no queda vuelta, no cuando «alguna terminó».
describe('Padre-Hijo: cuándo desaparece la columna GWI', () => {
  it('salidas escalonadas: unas terminadas y otras sin salir → sigue el GWI', () => {
    const escalonadas = [pareja('lam', -6, 9), pareja('ros', -5, 9), pareja('cha', 0, 0), pareja('vid', 0, 0)]
    expect(todasTerminadas(escalonadas, HOYOS_PH)).toBe(false)
    expect(gwiDelPadreHijoEnVivo(escalonadas, HOYOS_PH)).not.toBeNull()
  })
  it('unas terminadas y otras en juego → sigue el GWI', () => {
    expect(gwiDelPadreHijoEnVivo([pareja('lam', -6, 9), pareja('ros', -5, 7)], HOYOS_PH)).not.toBeNull()
  })
  it('torneo cerrado → sin GWI aunque alguna tarjeta haya quedado incompleta', () => {
    expect(gwiDelPadreHijoEnVivo(BASE_PH, HOYOS_PH, true)).toBeNull()
    expect(gwiDelPadreHijoEnVivo(BASE_PH, HOYOS_PH, false)).not.toBeNull()
  })
  it('todas terminadas (WD/DQ no llegan: van al pie) → sin GWI', () => {
    expect(gwiDelPadreHijoEnVivo(TERMINADAS_PH, HOYOS_PH)).toBeNull()
  })
})

// Bug del en vivo del Padre-Hijo (16-dic): Team R. y Team C. terminadas en −4, la tabla 1º R y 2º C por el desempate
// del torneo, y el GWI 50 % / 50 % con ▼ al 1º y ▲ al 2º. El GWI tiene que decir lo mismo que la tabla.
describe('Padre-Hijo: GWI con dos terminadas empatadas que la tabla ya desempató', () => {
  const HOYOS = [5, 1, 7, 3, 9, 2, 8, 4, 6].map((si, i) => ({ numero: 10 + i, par: 4, stroke_index: si * 2 }))
  const numeros = HOYOS.map((h) => h.numero)
  const equipo = (id: string, gross: number[], hcpJuego: number) => ({
    id, nombre: id, scores: Object.fromEntries(gross.map((g, i) => [String(10 + i), g])), teamHandicap: hcpJuego * 2, teamHandicapJuego: hcpJuego,
  })
  const tabla = (...equipos: ReturnType<typeof equipo>[]) =>
    scrambleResultsToLiveTeams(computeScrambleStandings(equipos, HOYOS, 36, 'scramble', 'neto', numeros, true), {}, 'neto')

  // R y C: 33 brutos (−3) con 1 golpe → −4 neto. R hace los birdies al final (gana los últimos 6/3/1); C al principio.
  const R = equipo('r', [4, 4, 4, 4, 4, 4, 3, 3, 3], 1)
  const C = equipo('c', [3, 3, 3, 4, 4, 4, 4, 4, 4], 1)
  const V = equipo('v', [5, 4, 4, 4, 5, 4, 4, 4], 0) // +2 con 8: lo mejor posible (eagle) es 0, no alcanza −4
  const D = equipo('d', [5, 5, 5, 5, 5, 5, 5, 5], 0)

  it('la tabla: R 1º y C 2º por el desempate, y el neto del GWI de las terminadas es el de la tabla', () => {
    const t = tabla(C, V, R, D)
    expect(t.map((x) => x.id).slice(0, 2)).toEqual(['r', 'c'])
    expect(posicionesDeEquipos(t).get('r')).toBe('1')
    expect(posicionesDeEquipos(t).get('c')).toBe('2')
    for (const x of t.filter((x) => x.thru >= 9)) expect(netoParaElGwi(x)).toBe(x.vs_par)
  })

  it('GWI: R se queda con el 1º (99), C 0; nunca 50 / 50', () => {
    const g = gwiDelPadreHijoEnVivo(tabla(C, V, R, D), 9)!
    expect(g).toEqual({ r: 99, c: 0, v: 0, d: 0 })
  })

  it('terminadas desempatadas y una en juego que alcanza el −4 por SI: la del desempate reparte con ella, C 0', () => {
    // V: −3 bruto con 8 hoyos y HCP 0 (ningún golpe pendiente) → −3 en vivo y −3 por SI. La tabla: R 1, C 2, V 3 (sin T1).
    // Último hoyo de V: eagle (4 %) gana, birdie (36 %) empata en −4 con R y C → C ya perdió con R (desempate), R y V se
    // reparten ese 36 %; par o bogey (60 %) → R. r = 0,60 + 0,18 = 0,78; v = 0,04 + 0,18 = 0,22; c = 0.
    const V3 = equipo('v', [3, 3, 3, 4, 4, 4, 4, 4], 0)
    const t = tabla(C, V3, R)
    expect(t.map((x) => [x.id, posicionesDeEquipos(t).get(x.id)])).toEqual([['r', '1'], ['c', '2'], ['v', '3']])
    expect(t.find((x) => x.id === 'v')!.vs_par).toBe(-3)
    expect(netoParaElGwi(t.find((x) => x.id === 'v')!)).toBe(-3)
    expect(gwiDelPadreHijoEnVivo(t, 9)).toEqual({ r: 78, c: 0, v: 22 })
  })

  // Límite aceptado (decisión CTO, revisión de #1148): si una pareja en juego comparte el vs_par en vivo de las
  // terminadas, el motor no corre el countback del grupo (empate provisorio) y la tabla muestra T1 a las tres. El GWI
  // sigue a la tabla: reparto igual entre las T1, aunque R ya le gane a C por countback.
  it('límite: R y C terminadas en −4 y V en juego con −4 en vivo → la tabla T1/T1/T1 y el GWI no deja a C en 0', () => {
    // V: −3 bruto con 8 hoyos y HCP 1 (golpe en el SI 2, ya jugado) → −4 en vivo y −4 por SI.
    const V4 = equipo('v', [3, 3, 3, 4, 4, 4, 4, 4], 1)
    const t = tabla(C, V4, R)
    for (const id of ['r', 'c', 'v']) expect(posicionesDeEquipos(t).get(id)).toBe('T1')
    // V: −6 (4 %) y −5 (36 %) gana; −4 (48 %) empate de tres, 16 % a cada una; −3 (12 %) R y C, 6 % a cada una.
    // r = c = 0,16 + 0,06 = 0,22; v = 0,40 + 0,16 = 0,56.
    expect(gwiDelPadreHijoEnVivo(t, 9)).toEqual({ r: 22, c: 22, v: 56 })
  })

  it('pareja de hándicap plus terminada: el neto del GWI es el vs_par de la tabla', () => {
    // HCP de juego −1: devuelve un golpe. 35 brutos (−1) → +0 neto.
    const plus = equipo('p', [3, 4, 4, 4, 4, 4, 4, 4, 4], -1)
    const t = tabla(plus, R, V)
    const p = t.find((x) => x.id === 'p')!
    expect(p.thru).toBe(9)
    expect(p.vs_par).toBe(0)
    expect(netoParaElGwi(p)).toBe(p.vs_par)
  })

  it('respuesta vieja sin clave de empate y mismo neto: partes iguales, como antes', () => {
    const viejas = [{ ...pareja('lam', -4, 9), clave_empate: undefined }, { ...pareja('ros', -4, 9), clave_empate: undefined }, pareja('cha', 1, 8)]
    expect(gwiDelPadreHijoEnVivo(viejas, HOYOS_PH)).toEqual({ lam: 50, ros: 50, cha: 0 })
  })

  it('con clave de empate null en las terminadas (sin posición del motor): partes iguales', () => {
    const sinClave = [{ ...pareja('lam', -4, 9), clave_empate: null }, { ...pareja('ros', -4, 9), clave_empate: null }, { ...pareja('cha', 1, 8), clave_empate: null }]
    expect(gwiDelPadreHijoEnVivo(sinClave, HOYOS_PH)).toEqual({ lam: 50, ros: 50, cha: 0 })
  })
})
