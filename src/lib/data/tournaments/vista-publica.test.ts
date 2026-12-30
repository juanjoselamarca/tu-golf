import { describe, it, expect } from 'vitest'
import { etiquetaDelFormato, etiquetaDeLaTarjeta, idsConHandicapOculto, vistaPublica, filaPublica, datosRondaLibrePublicos, handicapsVisiblesParaElVisor, vistaPublicaDeRondaLibre, tarjetaPublicaNetoCompleto } from './vista-publica'
import type { Player } from '@/lib/golf-data'

const jugadores = [
  { id: 'cuenta', handicap_oculto_sin_sesion: true },
  { id: 'invitado', handicap_oculto_sin_sesion: false },
  { id: 'plano' },
]
const p = (id: string): Player => ({
  pos: 1, id, name: id, country: 'CL', cat: 'General', hcp: 18, hcpDisplay: 20,
  today: 0, total: 0, holes: 18, status: 'F', scores: [], claveEmpate: null,
})

describe('ocultar handicap en el board público', () => {
  it('sin sesión se ocultan sólo los jugadores con el índice del perfil', () => {
    expect([...idsConHandicapOculto(jugadores, false)]).toEqual(['cuenta'])
  })
  it('con sesión no se oculta nada', () => {
    expect(idsConHandicapOculto(jugadores, true).size).toBe(0)
  })
  it('filaPublica (torneo gross sin sesión) anula hcp sólo de los ocultos y no muta la entrada', () => {
    const vista = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'gross', formatoJuego: 'stroke_play' })
    const entrada = [p('cuenta'), p('invitado')]
    const out = entrada.map((x) => filaPublica(x, vista, new Set(['cuenta'])))
    expect(out[0]).toMatchObject({ hcp: null, hcpDisplay: null })
    expect(out[1]).toMatchObject({ hcp: 18, hcpDisplay: 20 })
    expect(entrada[0].hcp).toBe(18)
  })
})

describe('vistaPublica', () => {
  const base = { caminoRondaLibre: true, modoJuego: 'neto' as const, formatoJuego: 'stableford' as const }
  it('sin sesión + neto: solo bruto, en gross y stroke play', () => {
    expect(vistaPublica({ ...base, visorConSesion: false })).toEqual({ sinNeto: true, soloBruto: true, ocultaHandicap: true, filasSoloBruto: true, modo: 'gross', formato: 'stroke_play', modoFilas: 'gross', formatoFilas: 'stroke_play' })
  })
  it('con sesión: todo como el torneo', () => {
    expect(vistaPublica({ ...base, visorConSesion: true })).toEqual({ sinNeto: false, soloBruto: false, ocultaHandicap: false, filasSoloBruto: false, modo: 'neto', formato: 'stableford', modoFilas: 'neto', formatoFilas: 'stableford' })
  })
  it('legacy (decisión 2): sin cambios aunque no haya sesión', () => {
    expect(vistaPublica({ ...base, visorConSesion: false, caminoRondaLibre: false }).sinNeto).toBe(false)
  })
  it('sin sesión + gross: sin neto pero el formato se conserva (puntos gross)', () => {
    expect(vistaPublica({ ...base, modoJuego: 'gross', visorConSesion: false })).toEqual({ sinNeto: true, soloBruto: false, ocultaHandicap: true, filasSoloBruto: false, modo: 'gross', formato: 'stableford', modoFilas: 'gross', formatoFilas: 'stableford' })
  })
})

describe('filaPublica', () => {
  it('no deja pasar netTotal ni campos que no estén en la lista explícita', () => {
    const fila = { ...p('x'), netTotal: 54, stablefordTotal: 54, campoNuevo: 1 } as Player
    const vista = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'stableford' })
    const out = filaPublica(fila, vista, new Set())
    expect(out).not.toHaveProperty('netTotal')
    expect(out).not.toHaveProperty('stablefordTotal')
    expect(out).not.toHaveProperty('campoNuevo')
    expect(out.hcp).toBeNull()
  })
})

describe('datosRondaLibrePublicos (vista en vivo de ronda libre, respuesta pública)', () => {
  const datos = (modo_juego: string, formato_juego = 'stroke_play') => ({
    ronda: { modo_juego, formato_juego, ronda_libre_jugadores: [
      { id: 'inv', user_id: null, handicap: 12, handicap_de_inscripcion: false },
      { id: 'cuenta', user_id: 'u1', handicap: null, handicap_de_inscripcion: false },
      { id: 'creador', user_id: 'u2', handicap: 8.4, handicap_de_inscripcion: false },
      { id: 'inscrito', user_id: 'u3', handicap: 14.2, handicap_de_inscripcion: true },
      { id: 'invTorneo', user_id: null, handicap: 20, handicap_de_inscripcion: true },
    ] },
    courseHcpMap: { inv: 13 }, courseHcpCompletoMap: { inv: 15 }, displayHcpMap: { inv: 13 }, sinIndice: ['cuenta'],
    equipos: [{ id: 'e', handicap_equipo: 7 }],
  })
  // Decisión de Juanjo (28-dic): el espectador sin cuenta ve lo mismo que un visor con sesión que no participa. Lo que
  // antes se anulaba sin sesión (08-oct) ahora viaja: el invariante completo está en visor-sin-sesion-ve-lo-mismo.test.ts.
  it('ronda NETO: el neto a la vista, con el hándicap de todos, lo que puntúa y el hándicap de equipo', () => {
    const d = datos('neto', 'stableford')
    const r = datosRondaLibrePublicos(d)
    expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false, ocultaHandicap: false, modo: 'neto', formato: 'stableford' })
    expect(r.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([12, null, 8.4, 14.2, 20])
    expect(r.courseHcpMap).toEqual({ inv: 13 })
    expect(r.courseHcpCompletoMap).toEqual({ inv: 15 })
    expect(r.displayHcpMap).toEqual({ inv: 13 })
    expect(r.sinIndice).toEqual(['cuenta'])
    expect(r.equipos[0].handicap_equipo).toBe(7)
  })
  it('ronda NETO cuyo neto no se pudo armar (falla permanente): el único estado en bruto, sin hándicap de nadie', () => {
    const r = datosRondaLibrePublicos({ ...datos('neto', 'stableford'), netoPublicoSinLeer: 'ratings' })
    expect(r.vista).toMatchObject({ sinNeto: true, soloBruto: true, modo: 'gross', formato: 'stroke_play' })
    expect(r.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([null, null, null, null, null])
    expect(r.courseHcpMap).toEqual({})
    expect(r.courseHcpCompletoMap).toEqual({})
    expect(r.displayHcpMap).toEqual({})
    expect(r.sinIndice).toEqual([])
    expect(r.equipos[0].handicap_equipo).toBeNull()
  })
  // Fable PR1: el hándicap FIJADO del equipo (club o comité) no sale de ratings, así que si lo único que faltó son los
  // ratings, su neto viaja entero. Si faltaron los HOYOS no: el motor lo reparte hoyo a hoyo con el SI (2ª vuelta, P1).
  it('ratings sin leer en scramble o foursome con hándicap fijado del equipo (club o comité): viaja entero, en neto', () => {
    for (const [formato, origen] of [['scramble', 'club'], ['scramble', 'comite'], ['foursome', 'comite']] as const) {
      const d = { ...datos('neto', formato), equipos: [{ id: 'e', handicap_equipo: 7, handicap_equipo_juego: 7, handicap_origen: origen }, { id: 'f', handicap_equipo: 9, handicap_equipo_juego: 9, handicap_origen: origen }] }
      const r = datosRondaLibrePublicos({ ...d, netoPublicoSinLeer: 'ratings' })
      expect(r.vista).toEqual(vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: formato }))
      expect(r.equipos.map((e) => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[7, 7], [9, 9]])
      // Sin hoyos (sin SI): bruto, sin el hándicap del equipo.
      const sinHoyos = datosRondaLibrePublicos({ ...d, netoPublicoSinLeer: 'hoyos' })
      expect(sinHoyos.vista.soloBruto).toBe(true)
      expect(sinHoyos.equipos.map((e) => e.handicap_equipo)).toEqual([null, null])
    }
    // Con un equipo de hándicap calculado (de sus jugadores), o en un formato sin bola compartida: bruto, como siempre.
    const mixto = { ...datos('neto', 'scramble'), equipos: [{ id: 'e', handicap_equipo: 7, handicap_origen: 'club' as const }, { id: 'f', handicap_equipo: 9, handicap_origen: 'calculado' as const }] }
    expect(datosRondaLibrePublicos({ ...mixto, netoPublicoSinLeer: 'ratings' }).vista.soloBruto).toBe(true)
    const bestBall = { ...datos('neto', 'best_ball'), equipos: [{ id: 'e', handicap_equipo: 7, handicap_origen: 'comite' as const }] }
    expect(datosRondaLibrePublicos({ ...bestBall, netoPublicoSinLeer: 'ratings' }).vista.soloBruto).toBe(true)
    // Sin equipos: no hay hándicap fijado que valga.
    expect(datosRondaLibrePublicos({ ...datos('neto', 'scramble'), equipos: [], netoPublicoSinLeer: 'ratings' }).vista.soloBruto).toBe(true)
  })
  it('ronda GROSS: los datos de tarjeta quedan; vista completa', () => {
    const r = datosRondaLibrePublicos(datos('gross'))
    expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false, modo: 'gross' })
    expect(r.courseHcpMap).toEqual({ inv: 13 })
    expect(r.ronda.ronda_libre_jugadores[0].handicap).toBe(12)
  })
  it('ronda GROSS: el hándicap de un inscrito de torneo con cuenta (marca true) viaja', () => {
    const r = datosRondaLibrePublicos(datos('gross'))
    expect(r.ronda.ronda_libre_jugadores.find((j) => j.id === 'inscrito')?.handicap).toBe(14.2)
  })
  it('ronda GROSS: el creador de una ronda libre con índice tipeado (marca false) se sigue viendo, como hoy', () => {
    const r = datosRondaLibrePublicos(datos('gross'))
    expect(r.ronda.ronda_libre_jugadores.find((j) => j.id === 'creador')?.handicap).toBe(8.4)
  })
  it('ronda GROSS: el invitado de torneo (sin cuenta) se sigue viendo', () => {
    const r = datosRondaLibrePublicos(datos('gross'))
    expect(r.ronda.ronda_libre_jugadores.find((j) => j.id === 'invTorneo')?.handicap).toBe(20)
  })
  // Ronda libre SUELTA (ninguna fila con la marca de inscripción).
  const suelta = (modo_juego: string, formato_juego: string) => {
    const d = datos(modo_juego, formato_juego)
    return { ...d, ronda: { ...d.ronda, ronda_libre_jugadores: d.ronda.ronda_libre_jugadores.map((j) => ({ ...j, handicap_de_inscripcion: false })) } }
  }
  it('match play neto de una ronda libre suelta: el match en neto, con lo que puntúa; las filas individuales en gross (3-dic)', () => {
    const r = datosRondaLibrePublicos(suelta('neto', 'match_play'))
    expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false, filasSoloBruto: true, modo: 'neto', formato: 'match_play' })
    expect(r.courseHcpMap).toEqual({ inv: 13 })
  })
  it('scramble neto de una ronda libre suelta: neto con el hándicap de equipo', () => {
    const r = datosRondaLibrePublicos(suelta('neto', 'scramble'))
    expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false })
    expect(r.equipos[0].handicap_equipo).toBe(7)
  })

  // Juanjo 8-dic «Neto en copas» (y 28-dic, todo a la vista): la tarjeta de un match o de una pareja de un torneo
  // publica lo mismo que ve un visor con sesión.
  describe('tarjeta de una copa (tarjetaPublicaNetoCompleto)', () => {
    const copa = (formato_juego: string) => ({
      ronda: { modo_juego: 'neto', formato_juego, ronda_libre_jugadores: [
        { id: 'a', user_id: 'u1', handicap: 12.7, handicap_de_inscripcion: true },
        { id: 'b', user_id: null, handicap: 17.8, handicap_de_inscripcion: true },
      ] as Array<{ id: string; user_id: string | null; handicap: number | null; handicap_de_inscripcion: boolean | null }> },
      courseHcpMap: { a: 7, b: 10 }, courseHcpCompletoMap: { a: 7, b: 10 }, displayHcpMap: { a: 14, b: 20 }, sinIndice: [] as string[],
      equipos: [{ id: 'e', handicap_equipo: 6, handicap_equipo_juego: 6 }],
    })
    it('match play: neto a la vista (estado real del match) con lo que puntúa y el HCP de cada uno', () => {
      const r = datosRondaLibrePublicos(copa('match_play'))
      expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false, ocultaHandicap: false, modo: 'neto', formato: 'match_play' })
      expect(r.courseHcpMap).toEqual({ a: 7, b: 10 }) // los golpes del match
      expect(r.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([12.7, 17.8])
      expect(r.displayHcpMap).toEqual({ a: 14, b: 20 })
      expect(r.courseHcpCompletoMap).toEqual({ a: 7, b: 10 })
    })
    it('scramble (Padre-Hijo): neto con el hándicap de la pareja', () => {
      const r = datosRondaLibrePublicos(copa('scramble'))
      expect(r.vista).toMatchObject({ sinNeto: false, soloBruto: false, modo: 'neto', formato: 'scramble' })
      expect(r.equipos[0]).toMatchObject({ handicap_equipo: 6, handicap_equipo_juego: 6 })
      expect(r.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([12.7, 17.8])
    })
    // Fable #1037 P1-1: tarjeta mixta (jugador con cuenta SIN marca contra un inscrito). Antes sin sesión su índice del
    // perfil no se leía y la tarjeta iba en bruto; ahora `/live` lo lee con `indicesDePerfil` y llega su course handicap.
    it('tarjeta mixta (una fila cuyo índice sale del perfil): el neto a la vista con lo que puntúa', () => {
      const mixta = copa('match_play')
      mixta.ronda.ronda_libre_jugadores[1] = { id: 'b', user_id: 'u2', handicap: null, handicap_de_inscripcion: false }
      const r = datosRondaLibrePublicos(mixta)
      expect(r.vista.soloBruto).toBe(false)
      expect(r.courseHcpMap).toEqual({ a: 7, b: 10 })
    })
    it('una copa GROSS no publica lo que puntúa (no hay neto que mostrar)', () => {
      const gross = copa('match_play')
      gross.ronda.modo_juego = 'gross'
      expect(tarjetaPublicaNetoCompleto(gross.ronda)).toBe(false)
    })
    it('el resto de los formatos del torneo también se ven en neto sin sesión (stroke play, stableford, mejor bola)', () => {
      for (const f of ['stroke_play', 'stableford', 'best_ball']) {
        expect(datosRondaLibrePublicos(copa(f)).vista.soloBruto).toBe(false)
      }
    })
    it('predicado: neto, tarjeta de inscripción sin filas del perfil y formato que la ficha publica completo', () => {
      type Fila = { user_id: string | null; handicap: number | null; handicap_de_inscripcion: boolean | null }
      const filas: Fila[] = [{ user_id: 'u1', handicap: 12.7, handicap_de_inscripcion: true }, { user_id: null, handicap: 9, handicap_de_inscripcion: null }]
      const t = (formato_juego: string | null, ronda_libre_jugadores = filas, modo_juego = 'neto') => tarjetaPublicaNetoCompleto({ formato_juego, modo_juego, ronda_libre_jugadores })
      expect(t('match_play')).toBe(true)
      expect(t('foursome')).toBe(true)
      expect(t('match_play', [{ user_id: 'u1', handicap: 12.7, handicap_de_inscripcion: false }])).toBe(false)
      expect(t('match_play', [...filas, { user_id: 'u3', handicap: null, handicap_de_inscripcion: false }])).toBe(false)
      expect(t('match_play', filas, 'gross')).toBe(false)
      expect(t('stroke_play')).toBe(false)
      expect(t(null)).toBe(false)
    })
  })

  describe('ronda de equipos de club (decisión de Juanjo 25-nov: «ambos bien mostrados»)', () => {
    const club = (modo_juego: string, equipos: Array<{ handicap_origen?: 'club' | 'calculado' }> = [{ handicap_origen: 'club' }, { handicap_origen: 'club' }], formato_juego = 'scramble') => ({
      // Una ronda de equipos de club no es tarjeta de torneo (solo el creador, sin marca de inscripción).
      ...suelta(modo_juego, formato_juego),
      equipos: equipos.map((e, i) => ({ id: `e${i}`, handicap_equipo: 10 + i, handicap_equipo_juego: 10 + i, ...e })),
    })
    it('scramble NETO: el espectador sin sesión ve el neto, en su modalidad real, con el HCP del club', () => {
      const r = datosRondaLibrePublicos(club('neto'))
      expect(r.vista).toEqual({ sinNeto: false, soloBruto: false, ocultaHandicap: false, filasSoloBruto: false, modo: 'neto', formato: 'scramble', modoFilas: 'neto', formatoFilas: 'scramble' })
      expect(r.equipos.map((e) => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[10, 10], [11, 11]])
    })
    it('el hándicap de los jugadores de la ronda viaja como a un visor con sesión', () => {
      const r = datosRondaLibrePublicos(club('neto'))
      expect(r.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([12, null, 8.4, 14.2, 20])
      expect(r.courseHcpMap).toEqual({ inv: 13 })
      expect(r.sinIndice).toEqual(['cuenta'])
    })
    it('scramble GROSS de club: misma vista completa, modalidad gross', () => {
      expect(datosRondaLibrePublicos(club('gross')).vista).toEqual({ sinNeto: false, soloBruto: false, ocultaHandicap: false, filasSoloBruto: false, modo: 'gross', formato: 'scramble', modoFilas: 'gross', formatoFilas: 'scramble' })
    })
    it('un equipo calculado en la ronda (mixta) o sin equipos: también en neto, con el hándicap de equipo', () => {
      const mixta = datosRondaLibrePublicos(club('neto', [{ handicap_origen: 'club' }, { handicap_origen: 'calculado' }]))
      expect(mixta.vista.soloBruto).toBe(false)
      expect(mixta.equipos.map((e) => e.handicap_equipo)).toEqual([10, 11])
      expect(datosRondaLibrePublicos(club('neto', [])).vista.soloBruto).toBe(false)
    })
    // Plan 2026-11-28-hcp-equipo-de-club-despues: en neto el equipo de club se crea sin su hándicap. Viaja null (la
    // tabla lo rotula «Sin HCP · gross» con `faltaHandicapDeClub`), nunca un 0 de relleno.
    it('equipo de club sin su hándicap todavía: viaja null, no 0, y la ronda sigue siendo de club', () => {
      const base = club('neto')
      const r = datosRondaLibrePublicos({ ...base, equipos: [{ ...base.equipos[0], handicap_equipo: null, handicap_equipo_juego: null }, base.equipos[1]] })
      expect(r.vista.soloBruto).toBe(false)
      expect(r.equipos.map((e) => [e.handicap_equipo, e.handicap_equipo_juego])).toEqual([[null, null], [11, 11]])
    })
    it('equipos sin la columna (lectura vieja): también en neto', () => {
      expect(datosRondaLibrePublicos(club('neto', [{}, {}])).vista.soloBruto).toBe(false)
    })
  })
})

describe('vistaPublicaDeRondaLibre (la fila de la ronda → qué publica un feed cacheado)', () => {
  it('ronda neto: sólo bruto; Stableford neto se publica como stroke play', () => {
    expect(vistaPublicaDeRondaLibre({ modo_juego: 'neto', formato_juego: 'stroke_play' })).toMatchObject({ soloBruto: true, modo: 'gross', formato: 'stroke_play' })
    expect(vistaPublicaDeRondaLibre({ modo_juego: 'neto', formato_juego: 'stableford' })).toMatchObject({ soloBruto: true, formato: 'stroke_play' })
  })
  it('ronda gross: el vs par ES la clasificación; Stableford gross conserva sus puntos', () => {
    expect(vistaPublicaDeRondaLibre({ modo_juego: 'gross', formato_juego: 'stableford' })).toMatchObject({ soloBruto: false, formato: 'stableford' })
  })
  it('fila sin modo ni formato (rondas viejas): gross y stroke play, sin marcar bruto', () => {
    expect(vistaPublicaDeRondaLibre({})).toMatchObject({ soloBruto: false, modo: 'gross', formato: 'stroke_play' })
    expect(vistaPublicaDeRondaLibre({ modo_juego: null, formato_juego: null })).toMatchObject({ soloBruto: false, formato: 'stroke_play' })
  })
  it('la vista en vivo de la ronda (datosRondaLibrePublicos) la usa solo cuando el neto no se pudo armar', () => {
    const fila = { modo_juego: 'neto', formato_juego: 'stableford', ronda_libre_jugadores: [] }
    const sinArmar = datosRondaLibrePublicos({ ronda: fila, courseHcpMap: {}, displayHcpMap: {}, sinIndice: [], equipos: [], netoPublicoSinLeer: 'hoyos' })
    expect(sinArmar.vista).toEqual(vistaPublicaDeRondaLibre(fila))
    const armado = datosRondaLibrePublicos({ ronda: fila, courseHcpMap: {}, displayHcpMap: {}, sinIndice: [], equipos: [] })
    expect(armado.vista).toEqual(vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'stableford' }))
  })
})

describe('handicapsVisiblesParaElVisor — Timba libre (decisión 27-oct)', () => {
  const h = {
    courseHcpMap: { a: 10, b: 14 }, courseHcpCompletoMap: { a: 10, b: 14 }, displayHcpMap: { a: 10, b: 14 },
    sinIndice: ['b'], handicapPorJugador: { a: 9, b: 13 }, handicapPorEquipo: { e: 5 }, handicapJuegoPorEquipo: { e: 4 },
    escalaDelHcpSinLeer: true,
  }
  const jugadores = [{ id: 'a', user_id: 'yo', handicap_de_inscripcion: false }, { id: 'b', user_id: null, handicap_de_inscripcion: false }]
  it('personalizado: solo lo del visor', () => {
    expect(handicapsVisiblesParaElVisor(h, { formato_juego: 'personalizado', ronda_libre_jugadores: jugadores }, 'yo')).toEqual({
      courseHcpMap: { a: 10 }, courseHcpCompletoMap: { a: 10 }, displayHcpMap: { a: 10 },
      sinIndice: [], handicapPorJugador: { a: 9 }, handicapPorEquipo: {}, handicapJuegoPorEquipo: {},
      escalaDelHcpSinLeer: true, // la marca de la escala no es de ningún jugador: pasa tal cual
    })
  })
  it('personalizado y el visor no juega: nada', () => {
    const r = handicapsVisiblesParaElVisor(h, { formato_juego: 'personalizado', ronda_libre_jugadores: jugadores }, 'otro')
    expect(r.courseHcpMap).toEqual({})
    expect(r.handicapPorJugador).toEqual({})
  })
  it('otro formato: igual', () => {
    expect(handicapsVisiblesParaElVisor(h, { formato_juego: 'best_ball', ronda_libre_jugadores: jugadores }, 'yo')).toBe(h)
  })
})

describe('handicapsVisiblesParaElVisor — equipo de club sin hándicap (lo que entrega /hcp)', () => {
  it('scramble: el null del equipo llega null (no 0) al visor con sesión', () => {
    const h = {
      courseHcpMap: {}, courseHcpCompletoMap: {}, displayHcpMap: {}, sinIndice: [], handicapPorJugador: {},
      handicapPorEquipo: { e1: null, e2: 12 }, handicapJuegoPorEquipo: { e1: null, e2: 12 }, escalaDelHcpSinLeer: false,
    }
    const r = handicapsVisiblesParaElVisor(h, { formato_juego: 'scramble', ronda_libre_jugadores: [] }, 'u1')
    expect(r.handicapPorEquipo).toEqual({ e1: null, e2: 12 })
    expect(r.handicapJuegoPorEquipo).toEqual({ e1: null, e2: 12 })
  })
})

describe('etiquetaDeLaTarjeta (#1037: nunca «bruta» sobre un neto)', () => {
  it('copa sin sesión y con sesión: «Match Play Neto»; ronda suelta sin sesión: «Clasificación bruta»', () => {
    const copa = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play', publicaNetoCompleto: true })
    expect(etiquetaDeLaTarjeta(copa, 'match_play', 'neto')).toBe('Match Play Neto')
    const conSesion = vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play' })
    expect(etiquetaDeLaTarjeta(conSesion, 'match_play', 'neto')).toBe('Match Play Neto')
    const suelta = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play' })
    expect(etiquetaDeLaTarjeta(suelta, 'match_play', 'neto')).toBe('Match Play · Clasificación gross')
    const ph = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'scramble', publicaNetoCompleto: true })
    expect(etiquetaDeLaTarjeta(ph, 'scramble', 'neto')).toBe('Scramble Neto')
  })
})

describe('etiquetaDelFormato', () => {
  const sinNeto = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'stroke_play' })
  it('sin el neto, una ronda neto dice "<Formato> · Clasificación bruta"', () => {
    expect(etiquetaDelFormato(sinNeto, 'stroke_play', 'neto')).toBe('Stroke Play · Clasificación gross')
  })
  // P2 Fable B v3 (#954): el match play sin sesión publica el neto del match, pero sus filas individuales van en bruto.
  it('match play neto, con y sin sesión: las filas en bruto no dicen «Match Play Neto»', () => {
    const mp = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play', publicaNetoCompleto: true })
    expect(mp.soloBruto).toBe(false)
    expect(etiquetaDelFormato(mp, 'match_play', 'neto')).toBe('Match Play · Clasificación gross')
    const conSesion = vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play', publicaNetoCompleto: true })
    expect(etiquetaDelFormato(conSesion, 'match_play', 'neto')).toBe('Match Play · Clasificación gross')
  })
  // Copa Padre-Hijo sin sesión: la tabla de parejas es neta; el header no puede decir «Clasificación bruta».
  it('bola compartida: el label sigue a la tabla del equipo (neta si se publica, bruta si no)', () => {
    const copa = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'scramble', publicaNetoCompleto: true })
    expect(etiquetaDelFormato(copa, 'scramble', 'neto')).toBe('Scramble Neto')
    const suelta = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'scramble' })
    expect(etiquetaDelFormato(suelta, 'scramble', 'neto')).toBe('Scramble · Clasificación gross')
  })
  // QA 18-nov: la Timba no tiene tabla bruta; sus puntos sin sesión ya vienen en la modalidad real.
  it('la Timba dice su modalidad real aunque el visor no tenga el neto', () => {
    const timba = 'personalizado' as never
    const vista = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: timba })
    expect(vista.soloBruto).toBe(true)
    expect(etiquetaDelFormato(vista, timba, 'neto')).toBe('Timba libre Neto')
  })
})
