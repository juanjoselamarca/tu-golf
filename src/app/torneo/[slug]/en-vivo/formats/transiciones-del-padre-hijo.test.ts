import { describe, expect, it } from 'vitest'
import {
  flechasDelGwi, gwiDelPadreHijoEnVivo, huellaDelPadreHijo, todasTerminadas, transicionDelPadreHijo,
} from './transiciones-del-padre-hijo'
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
