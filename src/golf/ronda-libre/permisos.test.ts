import { describe, it, expect } from 'vitest'
import { esMiTarjeta, handicapOcultoSinSesion, indiceVieneDelPerfil, puedeDescartarRonda, origenSegunSuTorneo, origenSegunLaMarca, anotaLaRonda, elScorerDelGrupoDejaAnotar, anotaSuFilaDesdeScore } from './permisos'

describe('puedeDescartarRonda — espejo de descartar_ronda_libre (P0003)', () => {
  const ronda = { creador_id: 'u1', es_demo: false }
  it('sólo el creador con sesión', () => {
    expect(puedeDescartarRonda(ronda, 'u1', 'suelta')).toBe(true)
    expect(puedeDescartarRonda(ronda, 'u2', 'suelta')).toBe(false)
    expect(puedeDescartarRonda(ronda, null, 'suelta')).toBe(false)
    expect(puedeDescartarRonda(ronda, undefined, 'suelta')).toBe(false)
  })
  it('nunca una demo, nunca sin ronda o sin creador', () => {
    expect(puedeDescartarRonda({ ...ronda, es_demo: true }, 'u1', 'suelta')).toBe(false)
    expect(puedeDescartarRonda(null, 'u1', 'suelta')).toBe(false)
    expect(puedeDescartarRonda({ creador_id: null }, 'u1', 'suelta')).toBe(false)
    expect(puedeDescartarRonda({}, 'u1', 'suelta')).toBe(false)
  })
  // Dead-end hunter 6-dic (LB Open): las tarjetas de grupo de un torneo las crea el organizador; si anota, veía
  // «Descartar ronda» y el servidor la rechaza siempre (P0003 'ronda de torneo').
  it('nunca una tarjeta de torneo, ni mientras no se sabe si es de torneo', () => {
    expect(puedeDescartarRonda(ronda, 'u1', 'de_torneo')).toBe(false)
    expect(puedeDescartarRonda(ronda, 'u1', 'no_se_sabe')).toBe(false)
    expect(puedeDescartarRonda(ronda, 'u1', 'suelta')).toBe(true)
  })
  it('origenSegunSuTorneo: undefined = no se sabe, null = suelta, un torneo = de torneo', () => {
    expect(origenSegunSuTorneo(undefined)).toBe('no_se_sabe')
    expect(origenSegunSuTorneo(null)).toBe('suelta')
    expect(origenSegunSuTorneo({ torneoId: 't1' })).toBe('de_torneo')
  })
  // /score no lee el torneo para esto: la marca de inscripción. Sin ella, la regla de antes (el servidor responde).
  it('origenSegunLaMarca: con handicap_de_inscripcion en alguna fila es de torneo; sin ella, suelta', () => {
    expect(origenSegunLaMarca([{ handicap_de_inscripcion: null }, { handicap_de_inscripcion: true }])).toBe('de_torneo')
    expect(origenSegunLaMarca([{ handicap_de_inscripcion: null }])).toBe('suelta')
    expect(puedeDescartarRonda({ creador_id: 'u1' }, 'u1', origenSegunLaMarca([{ handicap_de_inscripcion: null }]))).toBe(true)
  })
})

describe('esMiTarjeta — fuente única de "es mi tarjeta" (finalizadores y máscara del GWI)', () => {
  it('sólo con el mismo user_id no vacío', () => {
    expect(esMiTarjeta({ user_id: 'u1' }, 'u1')).toBe(true)
    expect(esMiTarjeta({ user_id: 'u2' }, 'u1')).toBe(false)
  })
  it('user_id vacío, null o ausente nunca es propia (ni con visor vacío)', () => {
    expect(esMiTarjeta({ user_id: '' }, '')).toBe(false)
    expect(esMiTarjeta({ user_id: '' }, 'u1')).toBe(false)
    expect(esMiTarjeta({ user_id: 'u1' }, '')).toBe(false)
    expect(esMiTarjeta({ user_id: null }, null)).toBe(false)
    expect(esMiTarjeta({}, undefined)).toBe(false)
    expect(esMiTarjeta(null, 'u1')).toBe(false)
  })
})

// Tabla completa: user_id (con/sin) × handicap (null/0/número) × marca (true/false/null).
// [user_id, handicap, marca, indiceVieneDelPerfil, handicapOcultoSinSesion, caso]
const TABLA: Array<[string | null, number | null, boolean | null, boolean, boolean, string]> = [
  ['u1', null, false, true, true, 'cuenta sin handicap en la tarjeta (torneo raw individual): perfil y oculto'],
  ['u1', null, null, true, true, 'ídem con la marca null'],
  ['u1', null, true, false, true, 'torneo WHS sin índice inscrito: no cae al perfil (S/Ind), oculto'],
  ['u1', 12, false, false, false, 'creador de ronda libre que tipeó su índice: manda la tarjeta y se ve'],
  ['u1', 12, null, false, false, 'ídem con la marca null'],
  ['u1', 0, false, false, false, 'cuenta con handicap 0 tipeado: se ve'],
  ['u1', 12, true, false, true, 'torneo con hándicap inscrito: manda la tarjeta, pero oculto'],
  ['u1', 0, true, false, true, 'torneo con hándicap inscrito 0: oculto'],
  [null, 7, false, false, false, 'invitado de ronda libre'],
  [null, 7, true, false, false, 'invitado de torneo: su número se ve'],
  [null, 0, true, false, false, 'invitado de torneo con 0'],
  [null, null, false, false, false, 'invitado sin índice'],
  [null, null, true, false, false, 'invitado de torneo sin índice'],
  [null, null, null, false, false, 'invitado sin índice, marca null'],
]

describe('indiceVieneDelPerfil (FUENTE) y handicapOcultoSinSesion (PRIVACIDAD) — tabla completa', () => {
  it.each(TABLA)('user_id=%s handicap=%s marca=%s → perfil=%s oculto=%s (%s)', (user_id, handicap, marca, perfil, oculto) => {
    const fila = { user_id, handicap, handicap_de_inscripcion: marca }
    expect(indiceVieneDelPerfil(fila)).toBe(perfil)
    expect(handicapOcultoSinSesion(fila)).toBe(oculto)
  })
  it('handicap ausente (undefined) equivale a null', () => {
    expect(indiceVieneDelPerfil({ user_id: 'u1', handicap_de_inscripcion: false })).toBe(true)
    expect(handicapOcultoSinSesion({ user_id: 'u1', handicap_de_inscripcion: false })).toBe(true)
  })
  it('invariante: todo índice que sale del perfil está oculto sin sesión', () => {
    for (const [user_id, handicap, marca] of TABLA) {
      const fila = { user_id, handicap, handicap_de_inscripcion: marca }
      if (indiceVieneDelPerfil(fila)) expect(handicapOcultoSinSesion(fila)).toBe(true)
    }
  })
})

describe('anotaLaRonda (quién lleva el score del grupo: fuente única de las redirecciones del scorer)', () => {
  it('solo el admin de una ronda en modo admin', () => {
    expect(anotaLaRonda({ admin_mode: true, admin_user_id: 'u1' }, 'u1')).toBe(true)
    expect(anotaLaRonda({ admin_mode: true, admin_user_id: 'u1' }, 'u2')).toBe(false)
  })
  it('sin modo admin nadie anota el grupo, aunque admin_user_id coincida (era el bucle /score ↔ /score-grupo)', () => {
    expect(anotaLaRonda({ admin_mode: false, admin_user_id: 'u1' }, 'u1')).toBe(false)
  })
  it('sin sesión o sin ronda: no', () => {
    expect(anotaLaRonda({ admin_mode: true, admin_user_id: null }, null)).toBe(false)
    expect(anotaLaRonda(null, 'u1')).toBe(false)
  })
})

describe('elScorerDelGrupoDejaAnotar (panel del organizador: no ofrecer un Anotar que rebota)', () => {
  it('match play con modo admin: solo el anotador', () => {
    const r = { formato_juego: 'match_play', admin_mode: true, admin_user_id: 'juan' }
    expect(elScorerDelGrupoDejaAnotar(r, 'juan')).toBe(true)
    expect(elScorerDelGrupoDejaAnotar(r, 'organizador')).toBe(false)
  })
  it('individual sin modo admin: cada jugador anota su fila en /score; el organizador no entra al de grupo', () => {
    expect(elScorerDelGrupoDejaAnotar({ formato_juego: 'stroke_play', admin_mode: false, admin_user_id: null }, 'organizador')).toBe(false)
  })
  it('formato por equipos: entra', () => {
    expect(elScorerDelGrupoDejaAnotar({ formato_juego: 'scramble', admin_mode: true, admin_user_id: 'juan' }, 'organizador')).toBe(true)
  })
  it('sin sesión: no', () => {
    expect(elScorerDelGrupoDejaAnotar({ formato_juego: 'scramble', admin_mode: false }, null)).toBe(false)
  })
})

describe('filtroQuienAnota: la regla de anotaLaRonda como filtro de consulta', () => {
  it('una ronda que cumple el filtro la anota ese usuario, y solo él', async () => {
    const { anotaLaRonda, filtroQuienAnota } = await import('./permisos')
    expect(anotaLaRonda(filtroQuienAnota('u1'), 'u1')).toBe(true)
    expect(anotaLaRonda(filtroQuienAnota('u1'), 'u2')).toBe(false)
  })
})

describe('anotaSuFilaDesdeScore — «Continuar marcando» de la ronda en vivo (PlayerScoringBar)', () => {
  const jugadores = [{ user_id: 'u1' }, { user_id: null }]
  it('ronda individual sin admin_mode: el jugador con cuenta anota su fila desde /score', () => {
    expect(anotaSuFilaDesdeScore({ formato_juego: 'stroke_play', admin_mode: false, ronda_libre_jugadores: jugadores }, 'u1', [])).toBe(true)
    expect(anotaSuFilaDesdeScore({ formato_juego: 'stroke_play', admin_mode: null, ronda_libre_jugadores: jugadores }, 'u1', [])).toBe(true)
  })
  it('quien no juega, sin sesión o con admin_mode: no', () => {
    expect(anotaSuFilaDesdeScore({ formato_juego: 'stroke_play', admin_mode: false, ronda_libre_jugadores: jugadores }, 'u2', [])).toBe(false)
    expect(anotaSuFilaDesdeScore({ formato_juego: 'stroke_play', admin_mode: false, ronda_libre_jugadores: jugadores }, null, [])).toBe(false)
    expect(anotaSuFilaDesdeScore({ formato_juego: 'stroke_play', admin_mode: true, ronda_libre_jugadores: jugadores }, 'u1', [])).toBe(false)
  })
  it('un celular por equipo (bola compartida con equipo de club): se anota el equipo, no la fila', () => {
    const r = { formato_juego: 'scramble', admin_mode: false, ronda_libre_jugadores: jugadores }
    expect(anotaSuFilaDesdeScore(r, 'u1', [{ handicap_origen: 'club' }])).toBe(false)
    expect(anotaSuFilaDesdeScore(r, 'u1', [{ handicap_origen: null }])).toBe(true)
  })
})
