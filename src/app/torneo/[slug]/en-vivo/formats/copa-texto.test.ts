import { describe, it, expect } from 'vitest'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { HoyoDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import {
  avisoDelMatch, columnaDelMatch, etiquetaDelMatch, hoyosDelDuelo, textoSinMarcador, textosSinMarcador, lineasDeLaCopaParaCompartir, marcadorDeLaCopaConNombres, marcadorConNombre, apellidosDelMatch, inicialesDelMatch, orientarMatch, puntosDeCopa,
  titularDeLaCopa, titularDelMarcadorDeLaCopa, titularDelMatch, copaDefinida, avisoDeLaCopaAlOrganizador, textoDePuntosDeLaCopa, valorDelMatchEnFila, multiplicadorDelMatch, quienVaArribaEnLaFila,
} from './copa-texto'

const hoyo = (numero: number, extra: Partial<HoyoDelMatchEnVivo> = {}): HoyoDelMatchEnVivo => ({
  numero, par: 4, golpesA: 4, golpesB: 5, recibeA: 0, recibeB: 0, resultado: 'won_a', estado: 1, trasElCierre: false, ...extra,
})
const match = (extra: Partial<MatchEnVivo> = {}): MatchEnVivo => ({
  id: 'g1', grupo: 'Match 1', a: { nombre: 'Ana', lado: 'A' }, b: { nombre: 'Beto', lado: 'B' },
  estado: 'en_juego', marcador: '1 UP', lider: 'a', jugados: 1, hoyos: [hoyo(1), hoyo(2, { resultado: 'not_played', golpesA: null, golpesB: null, estado: 0 })],
  valor: 1, ...extra,
})
const LADOS = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
const marcador = (extra: Partial<NonNullable<CopaEnVivo['marcador']>> = {}): NonNullable<CopaEnVivo['marcador']> => ({
  oficial: { A: 0, B: 0 }, proyectado: { A: 0, B: 0 }, cerrados: 0, porCerrar: 0, enJuego: 0, sinEmpezar: 6, sinTerminar: 0,
  puntosEnJuego: 6, puntosParaGanar: 3.5, decidida: null, virtual: null, ...extra,
})

describe('copa-texto', () => {
  it('puntos con medio', () => {
    expect([0, 0.5, 1, 3.5, 6].map(puntosDeCopa)).toEqual(['0', '½', '1', '3½', '6'])
  })

  it('titular: decidida, virtual, empate y lo que falta', () => {
    const copa = (m: ReturnType<typeof marcador>): CopaEnVivo => ({ lados: LADOS, marcador: m, sinMarcador: [], matches: [] })
    // Mientras se juega no hay titular (Juanjo 10-dic: «Gana el primero en llegar a…» no aportaba).
    expect(titularDeLaCopa(copa(marcador()))).toBeNull()
    expect(titularDeLaCopa(copa(marcador({ decidida: 'A' })))).toBe('Junior gana la copa')
    expect(titularDeLaCopa(copa(marcador({ decidida: 'empate' })))).toBe('Copa empatada')
    expect(titularDeLaCopa(copa(marcador({ virtual: 'B' })))).toBe('Senior gana · falta cerrar tarjetas')
    expect(titularDeLaCopa({ lados: null, marcador: null, sinMarcador: [], matches: [] })).toBeNull()
  })

  it('titular del marcador: gana o empata la copa con el marcador oficial; mientras se juega, nada (Juanjo 10-dic)', () => {
    const copa = (m: ReturnType<typeof marcador>): CopaEnVivo => ({ lados: LADOS, marcador: m, sinMarcador: [], matches: [] })
    // «Empatados 1½ a 1½» y «Senior lidera 2½ a 1½» repetían las tiras.
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 1.5, B: 1.5 } })))).toBeNull()
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 1.5, B: 2.5 } })))).toBeNull()
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 3, B: 4 }, decidida: 'B' })))).toBe('Senior gana la copa 4 a 3')
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 3.5, B: 3.5 }, decidida: 'empate' })))).toBe('Copa empatada 3½ a 3½')
    // Antes del primer punto, nada; la virtual y lo que resuelve el comité, el texto de prod.
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 0, B: 0 } })))).toBeNull()
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 2, B: 3 }, virtual: 'B' })))).toBe('Senior gana · falta cerrar tarjetas')
    expect(titularDelMarcadorDeLaCopa(copa(marcador({ oficial: { A: 2, B: 3 }, sinEmpezar: 0, sinTerminar: 1 })))).toBe('Falta resolver 1 match')
    expect(titularDelMarcadorDeLaCopa({ lados: null, marcador: null, sinMarcador: [], matches: [] })).toBeNull()
  })

  it('titular: nada en juego ni por salir y matches sin terminar → lo que tiene que resolver el comité', () => {
    const copa = (m: ReturnType<typeof marcador>): CopaEnVivo => ({ lados: LADOS, marcador: m, sinMarcador: [], matches: [] })
    expect(titularDeLaCopa(copa(marcador({ sinEmpezar: 0, cerrados: 5, sinTerminar: 1 })))).toBe('Falta resolver 1 match')
    expect(titularDeLaCopa(copa(marcador({ sinEmpezar: 0, cerrados: 4, sinTerminar: 2 })))).toBe('Falta resolver 2 matches')
    // Con algo en juego o por salir, todavía se juega: sin titular.
    expect(titularDeLaCopa(copa(marcador({ sinEmpezar: 0, enJuego: 1, sinTerminar: 1 })))).toBeNull()
    expect(titularDeLaCopa(copa(marcador({ sinEmpezar: 1, sinTerminar: 1 })))).toBeNull()
    // Decidida igual manda.
    expect(titularDeLaCopa(copa(marcador({ sinEmpezar: 0, sinTerminar: 1, decidida: 'A' })))).toBe('Junior gana la copa')
  })

  // 9 hoyos: 6 jugados (Ana 1 UP) y 3 por jugar, como el lienzo 10b.
  const nueve = (): MatchEnVivo => match({
    a: { nombre: 'Agustín Pérez', lado: 'A' }, b: { nombre: 'Cristián Ross', lado: 'B' }, jugados: 6,
    hoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => n <= 6 ? hoyo(n) : hoyo(n, { resultado: 'not_played', golpesA: null, golpesB: null })),
  })

  it('columna central: estado grande y lo que queda', () => {
    expect(columnaDelMatch(match({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0 }))).toEqual({ principal: 'Por salir', secundaria: null })
    expect(columnaDelMatch(match({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0, salida: '2026-12-12T11:10:00Z' })))
      .toEqual({ principal: 'Por salir', secundaria: '08:10' })
    // En juego: solo el estado, sin «quedan N» (inbox 10-dic).
    expect(columnaDelMatch(nueve())).toEqual({ principal: '1 UP', secundaria: null })
    expect(columnaDelMatch({ ...nueve(), marcador: 'AS', lider: null })).toEqual({ principal: 'AS', secundaria: null })
    expect(columnaDelMatch(match())).toEqual({ principal: '1 UP', secundaria: null })
    expect(columnaDelMatch(match({ estado: 'cerrado', marcador: '2&1', lider: 'a' }))).toEqual({ principal: 'Ganó 2&1', secundaria: 'Final' })
    expect(columnaDelMatch(match({ estado: 'cerrado', marcador: 'AS', lider: null }))).toEqual({ principal: 'Empate', secundaria: '½ y ½' })
    expect(columnaDelMatch(match({ estado: 'por_cerrar', marcador: '2&1', lider: 'b' }))).toEqual({ principal: 'Ganó 2&1', secundaria: 'Falta cerrar la tarjeta' })
  })

  it('titular del match abierto', () => {
    expect(titularDelMatch(nueve())).toEqual({ titular: '1 UP Pérez', detalle: '6 de 9 hoyos' })
    expect(titularDelMatch({ ...nueve(), marcador: 'AS', lider: null })).toEqual({ titular: 'AS', detalle: '6 de 9 hoyos' })
    expect(titularDelMatch({ ...nueve(), estado: 'cerrado', marcador: '4&3', lider: 'b' })).toEqual({ titular: 'Ganó Ross 4&3', detalle: 'Final' })
    expect(titularDelMatch({ ...nueve(), estado: 'por_cerrar', marcador: 'AS', lider: null })).toEqual({ titular: 'Empate, ½ punto cada uno', detalle: 'Falta cerrar la tarjeta' })
    expect(titularDelMatch(match({ estado: 'sin_empezar' }))).toEqual({ titular: 'Por salir', detalle: null })
    // Con hora cargada, el match abierto dice cuándo sale (12-dic 11:10 UTC = 08:10 en Chile).
    expect(titularDelMatch(match({ estado: 'sin_empezar', salida: '2026-12-12T11:10:00Z' }))).toEqual({ titular: 'Por salir', detalle: 'Sale a las 08:10' })
  })

  it('nombres cortos: apellido; si se repite, nombre de pila; si también, completo', () => {
    expect(apellidosDelMatch('Agustín Pérez', 'Cristián Ross')).toEqual({ a: 'Pérez', b: 'Ross' })
    expect(apellidosDelMatch('Tomás Lamarca', 'Juan José Lamarca')).toEqual({ a: 'Tomás', b: 'Juan' })
    expect(apellidosDelMatch('Juan Ruiz', 'Juan Ruiz')).toEqual({ a: 'Juan Ruiz', b: 'Juan Ruiz' })
    expect(apellidosDelMatch('Ana', 'Beto')).toEqual({ a: 'Ana', b: 'Beto' })
    // El mismo apellido que la fila («J. Pérez»): el paterno, nunca el materno ni el sufijo.
    expect(apellidosDelMatch('Juan Pablo Pérez González', 'Cristián Ross')).toEqual({ a: 'Pérez', b: 'Ross' })
    expect(apellidosDelMatch('Francisco Errázuriz Jr.', 'Alberto Chadwick Sr.')).toEqual({ a: 'Errázuriz', b: 'Chadwick' })
    expect(apellidosDelMatch('Pedro de la Maza', 'Juan Ruiz')).toEqual({ a: 'de la Maza', b: 'Ruiz' })
    // Padre e hijo con el mismo nombre: el sufijo los distingue.
    expect(apellidosDelMatch('Alberto Chadwick Sr.', 'Alberto Chadwick Jr.')).toEqual({ a: 'Chadwick Sr.', b: 'Chadwick Jr.' })
  })

  it('una letra por jugador para la tira sin equipos: la del apellido, sin la partícula', () => {
    expect(inicialesDelMatch('Agustín Pérez', 'Cristián Ross')).toEqual({ a: 'P', b: 'R' })
    expect(inicialesDelMatch('Pedro de la Maza', 'Juan Ruiz')).toEqual({ a: 'M', b: 'R' })
    // Misma letra: A y B (antes «D»/«D» con «de la Maza» contra «del Río»).
    expect(inicialesDelMatch('Pedro de la Maza', 'Ana del Río')).toEqual({ a: 'M', b: 'R' })
    expect(inicialesDelMatch('Juan Ruiz', 'Pedro Rojas')).toEqual({ a: 'A', b: 'B' })
    // La inicial del segundo apellido es cola, no apellido: «Jorge Lamarca B.» es Lamarca (en la fila y en el titular).
    expect(apellidosDelMatch('Jorge Lamarca B.', 'Pedro Ruiz')).toEqual({ a: 'Lamarca', b: 'Ruiz' })
    expect(inicialesDelMatch('Jorge Lamarca B.', 'Pedro Ruiz')).toEqual({ a: 'L', b: 'R' })
    // Padre e hijo: «S»/«J» serían el sufijo, no la inicial de nadie.
    expect(inicialesDelMatch('Juan Chadwick Sr.', 'Juan Chadwick Jr.')).toEqual({ a: 'A', b: 'B' })
    expect(inicialesDelMatch('Juan Chadwick Sr.', 'Pedro Ruiz')).toEqual({ a: 'C', b: 'R' })
  })

  it('marcador con nombre (lector de pantalla)', () => {
    expect(marcadorConNombre(match())).toBe('Ana 1 UP')
    expect(marcadorConNombre(match({ estado: 'cerrado', marcador: '3&2', lider: 'b' }))).toBe('Beto gana 3&2')
    expect(marcadorConNombre(match({ marcador: 'AS', lider: null }))).toBe('AS')
    expect(marcadorConNombre(match({ estado: 'cerrado', marcador: 'AS', lider: null }))).toBe('Empate')
    expect(marcadorConNombre(match({ estado: 'sin_empezar', marcador: '', lider: null }))).toBe('')
  })

  it('etiqueta de la fila (lector de pantalla): sin terminar dice «Sin terminar», no un marcador en juego', () => {
    expect(etiquetaDelMatch(match())).toBe('Ana contra Beto. Ana 1 UP')
    // El capitán se nombra junto a su nombre (la C de la fila es decorativa).
    expect(etiquetaDelMatch(match({ b: { nombre: 'Beto', lado: 'B', capitan: true } }))).toBe('Ana contra Beto, capitán. Ana 1 UP')
    expect(etiquetaDelMatch(match({ estado: 'sin_terminar', marcador: '2 UP', jugados: 1 })))
      .toBe('Ana contra Beto. Sin terminar tras 1 de 2 hoyos, Ana 2 UP')
    expect(etiquetaDelMatch(match({ estado: 'sin_terminar', marcador: 'AS', lider: null, jugados: 1 })))
      .toBe('Ana contra Beto. Sin terminar tras 1 de 2 hoyos, AS')
    expect(etiquetaDelMatch(match({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0 }))).toBe('Ana contra Beto. Por salir')
    expect(etiquetaDelMatch(match({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0, salida: '2026-12-12T11:10:00Z' })))
      .toBe('Ana contra Beto. Por salir, sale a las 08:10')
  })

  it('orientar: el del primer equipo a la izquierda, con todo dado vuelta', () => {
    const alReves = match({
      a: { nombre: 'Beto', lado: 'B' }, b: { nombre: 'Ana', lado: 'A' }, lider: 'a',
      hoyos: [hoyo(1, { golpesA: 4, golpesB: 5, recibeA: 1, recibeB: 0, resultado: 'won_a', estado: 1 }), hoyo(2, { resultado: 'conceded_b', golpesA: null, golpesB: null, estado: 2 })],
    })
    const o = orientarMatch(alReves)
    expect(o.a.nombre).toBe('Ana')
    expect(o.lider).toBe('b')
    expect(o.hoyos[0]).toMatchObject({ golpesA: 5, golpesB: 4, recibeA: 0, recibeB: 1, resultado: 'won_b', estado: -1 })
    expect(o.hoyos[1]).toMatchObject({ resultado: 'conceded_a', estado: -2 })
    const derecho = match()
    expect(orientarMatch(derecho)).toBe(derecho)
    expect(orientarMatch(match({ a: { nombre: 'X', lado: null }, b: { nombre: 'Y', lado: 'A' } })).a.nombre).toBe('X')
  })

  it('hoyos en la forma de la vista de match play', () => {
    expect(hoyosDelDuelo([hoyo(3, { recibeB: 1, resultado: 'conceded_a', golpesA: null, golpesB: null, estado: -1, trasElCierre: false })])).toEqual([
      { numero: 3, par: 4, grossA: null, grossB: null, strokesA: 0, strokesB: 1, netoA: null, netoB: null, result: 'conceded_a', matchState: -1, afterMatchEnd: false },
    ])
  })

  it('textoSinMarcador: qué tiene que corregir el organizador', () => {
    expect(textoSinMarcador({ motivo: 'jugador_sin_lado', grupo: 'Match 2', jugador: 'Cristián Ross' }, LADOS))
      .toBe('Falta asignar Junior o Senior a Cristián Ross (Match 2).')
    expect(textoSinMarcador({ motivo: 'mismo_lado', grupo: 'Match 2', lado: 'Junior' }, LADOS))
      .toBe('Match 2: los dos jugadores son Junior.')
    expect(textoSinMarcador({ motivo: 'sin_dos_categorias', categorias: 3 }, null))
      .toBe('La copa necesita exactamente 2 categorías y el torneo tiene 3.')
    expect(textoSinMarcador({ motivo: 'match_incompleto', grupo: 'Match 2', jugadores: 1 }, LADOS))
      .toBe('Match 2 tiene 1 jugador; un match es de 2.')
    expect(textoSinMarcador({ motivo: 'match_incompleto', grupo: 'Match 3', jugadores: 3 }, LADOS))
      .toBe('Match 3 tiene 3 jugadores; un match es de 2.')
    expect(textoSinMarcador({ motivo: 'jugador_sin_enlace', grupo: 'Match 2', jugador: 'Cristián Ross' }, LADOS))
      .toBe('Cristián Ross (Match 2) está en la tarjeta pero no enlazado a su inscripción.')
    expect(textoSinMarcador({ motivo: 'match_sin_tarjeta', grupo: 'Match 4' }, LADOS))
      .toBe('Match 4 no tiene tarjeta: su match no se puede leer.')
  })

  it('lineasDeLaCopaParaCompartir: la copa cerrada se comparte con su ganador, el marcador y cada match, nunca un podio', () => {
    const copa: CopaEnVivo = {
      lados: LADOS,
      marcador: marcador({ oficial: { A: 2, B: 4 }, cerrados: 6, sinEmpezar: 0, decidida: 'B' }),
      sinMarcador: [],
      matches: [
        // La tarjeta trae primero al senior: la línea va con el junior a la izquierda, como la tabla.
        match({ id: 'g1', grupo: 'Match 1', a: { nombre: 'Cristián Ross', lado: 'B' }, b: { nombre: 'Agustín Pérez', lado: 'A' }, estado: 'cerrado', marcador: '3&2', lider: 'a' }),
        match({ id: 'g2', grupo: 'Match 2', estado: 'cerrado', marcador: 'AS', lider: null }),
        match({ id: 'g3', grupo: 'Match 3', estado: 'cerrado', marcador: '1 UP', lider: 'a' }),
        match({ id: 'g4', grupo: 'Match 4', estado: 'sin_terminar', marcador: '2 UP', lider: 'b' }),
      ],
    }
    expect(marcadorDeLaCopaConNombres(copa)).toBe('Senior 4 – Junior 2')
    expect(lineasDeLaCopaParaCompartir(copa)).toEqual([
      'Senior gana la copa',
      'Senior 4 – Junior 2',
      '',
      'Match 1: Cristián Ross le ganó 3&2 a Agustín Pérez',
      'Match 2: Ana y Beto, empate',
      'Match 3: Ana le ganó 1 UP a Beto',
      'Match 4: Ana vs Beto · Sin terminar',
    ])
  })

  it('lineasDeLaCopaParaCompartir: sin marcador (copa mal armada) solo van los matches; empate en puntos, el A primero', () => {
    const sinMarcador: CopaEnVivo = { lados: null, marcador: null, sinMarcador: [{ motivo: 'sin_dos_categorias', categorias: 1 }], matches: [match({ estado: 'cerrado', marcador: '2&1', lider: 'b' })] }
    expect(lineasDeLaCopaParaCompartir(sinMarcador)).toEqual(['Match 1: Beto le ganó 2&1 a Ana'])
    expect(marcadorDeLaCopaConNombres({ lados: LADOS, marcador: marcador({ oficial: { A: 3, B: 3 } }) })).toBe('Junior 3 – Senior 3')
  })

  it('marcadorDeLaCopaConNombres proyectado: cuenta cómo va cada match y pone primero al que va arriba ahí', () => {
    const copa = { lados: LADOS, marcador: marcador({ oficial: { A: 1, B: 0 }, proyectado: { A: 1, B: 2.5 } }) }
    expect(marcadorDeLaCopaConNombres(copa, 'proyectado')).toBe('Senior 2½ – Junior 1')
    expect(marcadorDeLaCopaConNombres(copa)).toBe('Junior 1 – Senior 0')
    expect(marcadorDeLaCopaConNombres({ lados: LADOS, marcador: null }, 'proyectado')).toBeNull()
  })

  it('textosSinMarcador: el aviso no repite un texto (dos filas sin nombre del mismo grupo)', () => {
    const sinEnlace = { motivo: 'jugador_sin_enlace', grupo: 'Match 2', jugador: '—' } as const
    expect(textosSinMarcador({ lados: LADOS, sinMarcador: [sinEnlace, sinEnlace, { motivo: 'match_sin_tarjeta', grupo: 'Match 4' }] }))
      .toEqual(['— (Match 2) está en la tarjeta pero no enlazado a su inscripción.', 'Match 4 no tiene tarjeta: su match no se puede leer.'])
  })

  it('avisoDelMatch: en juego, cómo va; decidido (con o sin la tarjeta cerrada), el resultado con nombres cortos', () => {
    const perezVsRoss = (extra: Partial<MatchEnVivo>) =>
      match({ a: { nombre: 'Agustín Pérez', lado: 'A' }, b: { nombre: 'Cristián Ross', lado: 'B' }, ...extra })
    expect(avisoDelMatch(perezVsRoss({ marcador: '2 UP' }))).toEqual({ texto: 'Pérez 2 UP', terminado: false })
    expect(avisoDelMatch(perezVsRoss({ marcador: 'AS', lider: null }))).toEqual({ texto: 'Pérez vs Ross · AS', terminado: false })
    for (const estado of ['por_cerrar', 'cerrado'] as const) {
      expect(avisoDelMatch(perezVsRoss({ estado, marcador: '3&2', lider: 'b' })), estado).toEqual({ texto: 'Ross le ganó 3&2 a Pérez', terminado: true })
      expect(avisoDelMatch(perezVsRoss({ estado, marcador: 'AS', lider: null })), estado).toEqual({ texto: 'Pérez y Ross, empate', terminado: true })
    }
    expect(avisoDelMatch(perezVsRoss({ estado: 'sin_terminar', marcador: '2 UP' }))).toEqual({ texto: 'Pérez vs Ross · Sin terminar', terminado: false })
    expect(avisoDelMatch(perezVsRoss({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0 }))).toBeNull()
  })

  it('tarjeta cerrada con el match sin terminar: «Sin terminar», sin «quedan N»', () => {
    const cortado = { ...nueve(), estado: 'sin_terminar' as const }
    expect(columnaDelMatch(cortado)).toEqual({ principal: 'Sin terminar', secundaria: '6 de 9' })
    expect(titularDelMatch(cortado)).toEqual({ titular: 'Sin terminar', detalle: '1 UP Pérez tras 6 de 9 hoyos' })
    expect(titularDelMatch({ ...cortado, marcador: 'AS', lider: null })).toEqual({ titular: 'Sin terminar', detalle: 'AS tras 6 de 9 hoyos' })
  })

  it('copa definida: solo con ganador o empate oficial (nunca con matches sin terminar ni sin marcador)', () => {
    expect(copaDefinida({ lados: LADOS, marcador: marcador({ decidida: 'A' }) })).toBe(true)
    expect(copaDefinida({ lados: LADOS, marcador: marcador({ decidida: 'empate' }) })).toBe(true)
    expect(copaDefinida({ lados: LADOS, marcador: marcador({ sinEmpezar: 0, cerrados: 4, sinTerminar: 2 }) })).toBe(false)
    expect(copaDefinida({ lados: LADOS, marcador: marcador({ virtual: 'B' }) })).toBe(false)
    expect(copaDefinida({ lados: null, marcador: null })).toBe(false)
  })

  it('aviso al organizador: en vivo «todavía», cerrada «no tiene marcador»; cerrada sin definir → reabrir y anotar', () => {
    const rota = { lados: LADOS, marcador: null, sinMarcador: [{ motivo: 'sin_dos_categorias' as const, categorias: 1 }] }
    const textos = ['La copa necesita exactamente 2 categorías y el torneo tiene 1.']
    expect(avisoDeLaCopaAlOrganizador(rota, false)).toEqual({ titulo: 'La copa no suma puntos todavía', textos, alPanel: false })
    expect(avisoDeLaCopaAlOrganizador(rota, true)).toEqual({ titulo: 'La copa no tiene marcador', textos, alPanel: false })
    const cortada = { lados: LADOS, marcador: marcador({ sinEmpezar: 0, cerrados: 4, sinTerminar: 2 }), sinMarcador: [] }
    expect(avisoDeLaCopaAlOrganizador(cortada, true)).toEqual({
      titulo: 'La copa no está definida',
      textos: ['Faltan 2 matches por terminar. Para definirla, reabre el torneo y anota los hoyos que faltan.'],
      alPanel: true,
    })
    expect(avisoDeLaCopaAlOrganizador({ ...cortada, marcador: marcador({ sinEmpezar: 0, cerrados: 5, sinTerminar: 1 }) }, true)?.textos[0])
      .toMatch(/^Falta 1 match por terminar\./)
    // En vivo, o cerrada y definida: sin aviso.
    expect(avisoDeLaCopaAlOrganizador(cortada, false)).toBeNull()
    expect(avisoDeLaCopaAlOrganizador({ ...cortada, marcador: marcador({ sinEmpezar: 0, sinTerminar: 1, decidida: 'A' }) }, true)).toBeNull()
  })
})

describe('valor por match en los textos (decisión 01-dic)', () => {
  it('textoDePuntosDeLaCopa: «7 puntos en juego · gana con 4»', () => {
    expect(textoDePuntosDeLaCopa(7)).toBe('7 puntos en juego · gana con 4')
    expect(textoDePuntosDeLaCopa(8)).toBe('8 puntos en juego · gana con 4½')
    expect(textoDePuntosDeLaCopa(6)).toBe('6 puntos en juego · gana con 3½')
  })
  it('multiplicadorDelMatch: «×2», «×3»; nada si vale 1 o un valor fuera de 1·2·3', () => {
    expect(multiplicadorDelMatch({ valor: 1 })).toBeNull()
    expect(multiplicadorDelMatch({ valor: 2 })).toBe('×2')
    expect(multiplicadorDelMatch({ valor: 3 })).toBe('×3')
    expect(multiplicadorDelMatch({ valor: 7 })).toBeNull()
  })

  it('valorDelMatchEnFila: solo lo que no es 1 (el capitán ya no es una marca del match)', () => {
    expect(valorDelMatchEnFila({ valor: 1 })).toBeNull()
    expect(valorDelMatchEnFila({ valor: 2 })).toBe('vale 2')
    expect(valorDelMatchEnFila({ valor: 3 })).toBe('vale 3')
  })
  it('compartir con todo a 1: idéntico a siempre; con valores, la línea de puntos y la marca en el match', () => {
    const base: CopaEnVivo = {
      lados: LADOS, marcador: marcador({ oficial: { A: 4, B: 2 }, cerrados: 6, sinEmpezar: 0, decidida: 'A' }), sinMarcador: [],
      matches: [match({ estado: 'cerrado', marcador: '3&2', lider: 'a' })],
    }
    expect(lineasDeLaCopaParaCompartir(base)).toEqual(['Junior gana la copa', 'Junior 4 – Senior 2', '', 'Match 1: Ana le ganó 3&2 a Beto'])
    const conValor: CopaEnVivo = {
      ...base,
      marcador: marcador({ oficial: { A: 4, B: 2 }, cerrados: 6, sinEmpezar: 0, decidida: 'A', puntosEnJuego: 7, puntosParaGanar: 4 }),
      matches: [match({ estado: 'cerrado', marcador: '3&2', lider: 'a', valor: 2 })],
    }
    expect(lineasDeLaCopaParaCompartir(conValor)).toEqual([
      'Junior gana la copa', 'Junior 4 – Senior 2', '7 puntos en juego · gana con 4', '', 'Match 1 (vale 2): Ana le ganó 3&2 a Beto',
    ])
  })
  it('titular sin decidir con valores: nada, tampoco lo que vale la copa (Juanjo 10-dic)', () => {
    const copa: CopaEnVivo = {
      lados: LADOS, marcador: marcador({ puntosEnJuego: 7, puntosParaGanar: 4 }), sinMarcador: [], matches: [match({ valor: 2 })],
    }
    expect(titularDeLaCopa(copa)).toBeNull()
    expect(titularDeLaCopa({ ...copa, matches: [match()] })).toBeNull()
  })
})

describe('empate con valor (Fable v1 P1-1): el reparto sale del valor del match', () => {
  const empate = (valor: number) => match({ estado: 'cerrado', marcador: '', lider: null, valor })
  it('fila: «½ y ½», «1 y 1», «1½ y 1½»', () => {
    expect([1, 2, 3].map((v) => columnaDelMatch(empate(v)).secundaria)).toEqual(['½ y ½', '1 y 1', '1½ y 1½'])
  })
  it('detalle abierto: «½ punto», «1 punto», «1½ puntos» cada uno', () => {
    expect([1, 2, 3].map((v) => titularDelMatch(empate(v)).titular))
      .toEqual(['Empate, ½ punto cada uno', 'Empate, 1 punto cada uno', 'Empate, 1½ puntos cada uno'])
  })
  it('lector de pantalla: la etiqueta del match de valor 2 dice «1 y 1»', () => {
    expect(etiquetaDelMatch(empate(2))).toMatch(/^vale 2\. .*, 1 y 1$/)
  })
  it('valorDelMatchEnFila normaliza un valor fuera de 1·2·3 a 1 (no muestra «vale 7»)', () => {
    expect(valorDelMatchEnFila({ valor: 7 })).toBeNull()
  })
})

describe('quienVaArribaEnLaFila (la fila dice con nombre quién va arriba, no solo con color)', () => {
  it('en juego y terminado: el nombre corto del que va arriba o ganó, del lado que sea', () => {
    expect(quienVaArribaEnLaFila(match({ a: { nombre: 'Benja Ross', lado: 'A' }, b: { nombre: 'Pedro Ross', lado: 'B' }, lider: 'b', marcador: '3 UP' }))).toBe('Pedro')
    expect(quienVaArribaEnLaFila(match({ a: { nombre: 'Agustín Pérez', lado: 'A' }, b: { nombre: 'Cristián Ross', lado: 'B' }, lider: 'a' }))).toBe('Pérez')
    expect(quienVaArribaEnLaFila(match({ estado: 'cerrado', marcador: '2&1', lider: 'b' }))).toBe('Beto')
    expect(quienVaArribaEnLaFila(match({ estado: 'por_cerrar', marcador: '2&1', lider: 'a' }))).toBe('Ana')
  })
  it('iguales, por salir o sin terminar: nadie', () => {
    expect(quienVaArribaEnLaFila(match({ marcador: 'AS', lider: null }))).toBeNull()
    expect(quienVaArribaEnLaFila(match({ estado: 'sin_empezar', marcador: '', lider: null, jugados: 0 }))).toBeNull()
    expect(quienVaArribaEnLaFila(match({ estado: 'sin_terminar', lider: 'a' }))).toBeNull()
  })
})
