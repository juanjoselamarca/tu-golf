import { describe, it, expect } from 'vitest'
import { conInscripcionesAbiertas, filasDeLaPreparacion, nombreDeLosGrupos, resumenDelTorneoEnElEvento } from './resumen-del-torneo'
import type { TorneoDelPanelDelEvento } from '@/lib/data/panel-del-evento'

const RYDER: TorneoDelPanelDelEvento = {
  id: 't1', slug: 'lb-ryder', name: 'LB Open 2026 Ryder Junior vs Senior', status: 'open', formato_juego: 'match_play',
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
