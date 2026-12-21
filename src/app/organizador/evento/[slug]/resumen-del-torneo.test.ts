import { describe, it, expect } from 'vitest'
import { conInscripcionesAbiertas, filasDeLaPreparacion, loQueFalta, nombreDeLosGrupos, resumenDelTorneoEnElEvento } from './resumen-del-torneo'
import type { TorneoDelPanelDelEvento } from '@/lib/data/panel-del-evento'

const RYDER: TorneoDelPanelDelEvento = {
  id: 't1', slug: 'lb-ryder', name: 'LB Open 2026 Ryder Junior vs Senior', status: 'open', formato_juego: 'match_play', format: null,
  modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1, total_rounds: 1, date_start: '2026-12-12', organizer_id: 'u1',
  cancha: 'C.G. Los Leones', preparacion: { inscritos: 16, grupos: 6, incompletos: 0, conAnotador: 4, sinGrupo: 4 },
}
const PH: TorneoDelPanelDelEvento = {
  ...RYDER, id: 't2', slug: 'lb-ph', name: 'LB Open 2026 Padre e Hijo', status: 'draft', formato_juego: 'scramble',
  hoyo_inicio: 10, preparacion: { inscritos: 0, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 0 },
}

describe('resumenDelTorneoEnElEvento', () => {
  it('lista abierta: «Armando lista», Preparar e Iniciar (la hoja de inicio), sin abrir inscripciones', () => {
    const r = resumenDelTorneoEnElEvento(RYDER, 'LB Open 2026')
    expect(r.nombre).toBe('Ryder Junior vs Senior')
    expect(r.estado.label).toBe('Armando lista')
    expect(r.bajada).toContain('Hoyos 1-9')
    expect(r.preparar).toBe('/organizador/lb-ryder/jugadores?paso=preparar')
    expect(r.iniciar).toBe('/organizador/lb-ryder/jugadores?paso=preparar&iniciar=1')
    expect(r.abrirInscripciones).toBe(false)
    expect(r.verEnVivo).toBeNull()
  })

  it('scramble de 9 por el 10 con formato_juego null (solo `format`): la bajada dice «Hoyos 10-18»', () => {
    const r = resumenDelTorneoEnElEvento({ ...PH, formato_juego: null, format: 'scramble' }, 'LB Open 2026')
    expect(r.bajada).toContain('Hoyos 10-18')
    expect(r.bajada).not.toContain('Hoyos 1-9')
  })

  it('borrador: también se puede preparar e iniciar; ofrece abrir inscripciones', () => {
    const r = resumenDelTorneoEnElEvento(PH, 'LB Open 2026')
    expect(r.estado.label).toBe('Borrador')
    expect(r.bajada).toContain('Hoyos 10-18')
    expect(r.iniciar).not.toBeNull()
    expect(r.abrirInscripciones).toBe(true)
  })

  it('en juego: sin Iniciar, con Ver en vivo; Preparar sigue', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, status: 'in_progress' }, 'LB Open 2026')
    expect(r.estado.label).toBe('En curso')
    expect(r.iniciar).toBeNull()
    expect(r.abrirInscripciones).toBe(false)
    expect(r.verEnVivo).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver en vivo' })
    expect(r.preparar).toContain('/organizador/lb-ryder/jugadores')
  })

  it('terminado: Ver resultado', () => {
    for (const status of ['closed', 'published']) {
      const r = resumenDelTorneoEnElEvento({ ...RYDER, status }, 'LB Open 2026')
      expect(r.iniciar).toBeNull()
      expect(r.verEnVivo?.etiqueta).toBe('Ver resultado')
    }
  })

  it('sin la preparación leída: lo dice (sinDatos) y no inventa ceros', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, preparacion: null }, 'LB Open 2026')
    expect(r.sinDatos).toBe(true)
    expect(r.filas).toEqual([])
  })
})

describe('filasDeLaPreparacion', () => {
  it('copa: matches armados, los que faltan por ubicar y anotadores', () => {
    expect(filasDeLaPreparacion(RYDER)).toEqual([
      { etiqueta: 'Inscritos', valor: '16' },
      { etiqueta: 'Matches armados', valor: '6 · 4 sin match' },
      { etiqueta: 'Con anotador', valor: '4 de 6' },
    ])
  })

  it('match play con matches incompletos: los armados son los completos y los incompletos se dicen al lado', () => {
    const p = { inscritos: 16, grupos: 6, incompletos: 1, conAnotador: 6, sinGrupo: 3 }
    expect(filasDeLaPreparacion({ ...RYDER, preparacion: p })[1]).toEqual({ etiqueta: 'Matches armados', valor: '6 · 1 incompleto · 3 sin match' })
    expect(filasDeLaPreparacion({ ...RYDER, preparacion: { ...p, incompletos: 2, sinGrupo: 0 } })[1].valor).toBe('6 · 2 incompletos')
  })

  it('sin grupos no hay fila de anotadores («0 de 0» no dice nada)', () => {
    expect(filasDeLaPreparacion(PH)).toEqual([
      { etiqueta: 'Inscritos', valor: '0' },
      { etiqueta: 'Grupos armados', valor: '0' },
    ])
  })

  it('nombreDeLosGrupos: match play → matches; el resto → grupos', () => {
    expect(nombreDeLosGrupos('match_play').plural).toBe('Matches')
    expect(nombreDeLosGrupos('scramble').plural).toBe('Grupos')
    expect(nombreDeLosGrupos(null).plural).toBe('Grupos')
  })
})

describe('conInscripcionesAbiertas', () => {
  it('un borrador abierto desde el panel pasa a open; otro estado o torneo no cambia', () => {
    const abiertos = new Set(['t2'])
    expect(conInscripcionesAbiertas(PH, abiertos).status).toBe('open')
    expect(conInscripcionesAbiertas({ ...PH, status: 'in_progress' }, abiertos).status).toBe('in_progress')
    expect(conInscripcionesAbiertas(RYDER, abiertos)).toBe(RYDER)
    expect(conInscripcionesAbiertas(PH, new Set())).toBe(PH)
  })
})

describe('un solo botón: Preparar mientras falte algo, Iniciar con todo listo (Juanjo 9-dic)', () => {
  const p = (x: Partial<NonNullable<TorneoDelPanelDelEvento['preparacion']>>) =>
    ({ formato_juego: 'match_play', preparacion: { inscritos: 16, grupos: 8, incompletos: 0, conAnotador: 8, sinGrupo: 0, ...x } })

  it('loQueFalta dice lo primero que falta, en orden, y null con todo listo', () => {
    expect(loQueFalta({ formato_juego: 'match_play', preparacion: null })).toBe('revisarlo en «Preparar»')
    expect(loQueFalta(p({ inscritos: 0, grupos: 0, conAnotador: 0 }))).toBe('los jugadores')
    expect(loQueFalta(p({ sinGrupo: 1 }))).toBe('1 jugador sin match')
    expect(loQueFalta(p({ sinGrupo: 4 }))).toBe('4 jugadores sin match')
    expect(loQueFalta(p({ incompletos: 1 }))).toBe('1 match incompleto')
    expect(loQueFalta(p({ incompletos: 2 }))).toBe('2 matches incompletos')
    expect(loQueFalta(p({ grupos: 0, conAnotador: 0 }))).toBe('los matches')
    expect(loQueFalta(p({ conAnotador: 7 }))).toBe('el anotador de 1 match')
    expect(loQueFalta(p({ conAnotador: 5 }))).toBe('el anotador de 3 matches')
    expect(loQueFalta({ formato_juego: 'scramble', preparacion: { inscritos: 8, grupos: 2, incompletos: 0, conAnotador: 1, sinGrupo: 0 } })).toBe('el anotador de 1 grupo')
    expect(loQueFalta(p({}))).toBeNull()
  })

  it('sin ningún anotador está listo: cada jugador anota su fila (regla de `motivoAnotadores`)', () => {
    expect(loQueFalta(p({ conAnotador: 0 }))).toBeNull()
  })

  it('un borrador con todo armado no ofrece iniciar: falta abrir el evento', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, status: 'draft', preparacion: { inscritos: 16, grupos: 8, incompletos: 0, conAnotador: 8, sinGrupo: 0 } }, 'LB Open 2026')
    expect(r.accion.tipo).toBe('preparar')
    expect(r.falta).toBe('abrir el evento')
  })

  it('un borrador vacío también pide abrir el evento primero, no lo que falta adentro', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, status: 'draft', preparacion: { inscritos: 0, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 0 } }, 'LB Open 2026')
    expect(r.falta).toBe('abrir el evento')
  })

  it('sin nadie inscrito, Preparar abre en la lista', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, preparacion: { inscritos: 0, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 0 } }, 'LB Open 2026')
    expect(r.accion.href).toBe('/organizador/lb-ryder/jugadores?paso=inscritos')
  })

  it('falta algo: la acción es Preparar y dice qué falta', () => {
    const r = resumenDelTorneoEnElEvento(RYDER, 'LB Open 2026')
    expect(r.accion).toEqual({ tipo: 'preparar', href: r.preparar, etiqueta: expect.any(String) })
    expect(r.falta).toBe('4 jugadores sin match')
  })

  it('todo listo: la acción es Iniciar torneo, sin «falta»', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, preparacion: { inscritos: 16, grupos: 8, incompletos: 0, conAnotador: 8, sinGrupo: 0 } }, 'LB Open 2026')
    expect(r.accion).toEqual({ tipo: 'iniciar', href: r.iniciar, etiqueta: 'Iniciar torneo' })
    expect(r.falta).toBeNull()
  })

  it('sin la preparación leída nunca ofrece iniciar', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, preparacion: null }, 'LB Open 2026')
    expect(r.accion.tipo).toBe('preparar')
  })

  it('en juego: Ver en vivo, sin «falta»', () => {
    const r = resumenDelTorneoEnElEvento({ ...RYDER, status: 'in_progress' }, 'LB Open 2026')
    expect(r.accion.tipo).toBe('ver')
    expect(r.accion.href).toBe(r.verEnVivo?.href)
    expect(r.falta).toBeNull()
  })
})

describe('lineaDeLaPreparacion (variante B: lo armado en una línea)', () => {
  const base = { formato_juego: 'match_play', preparacion: { inscritos: 12, grupos: 6, incompletos: 0, conAnotador: 6, sinGrupo: 0, conValor: [{ valor: 2, matches: 1 }] } }
  it('copa con Capitanes ×2: «12 inscritos · 6 matches · 1 match ×2 · 6 de 6 con anotador»', async () => {
    const { lineaDeLaPreparacion } = await import('./resumen-del-torneo')
    expect(lineaDeLaPreparacion(base)).toBe('12 inscritos · 6 matches · 1 match ×2 · 6 de 6 con anotador')
  })
  it('scramble sin grupos: no dice «0 de 0»; sin lectura: null', async () => {
    const { lineaDeLaPreparacion } = await import('./resumen-del-torneo')
    expect(lineaDeLaPreparacion({ formato_juego: 'scramble', preparacion: { inscritos: 1, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 1 } })).toBe('1 inscrito · 0 grupos · 1 sin grupo')
    expect(lineaDeLaPreparacion({ formato_juego: 'scramble', preparacion: null })).toBeNull()
  })
})
