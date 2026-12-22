import { describe, it, expect } from 'vitest'
import { avisosDeCobertura, avisosDeCopiasEncogidas, ultimaFechaConTabla } from './cobertura.mjs'

const PUBLIC_Y_AUTH = ['public.courses', 'public.profiles', 'auth.users']
const AYER = dia => ({ dia, tablas: Object.fromEntries(PUBLIC_Y_AUTH.map(t => [t, { filas: 1, bytes: 1 }])) })

describe('avisosDeCobertura', () => {
  it('un día normal no avisa nada', () => {
    expect(avisosDeCobertura({
      schemasExistentes: ['public', 'respaldos'],
      tablas: [...PUBLIC_Y_AUTH, 'respaldos.yardaje_blanco_dorado_20261222'],
      previo: AYER('2026-10-30'),
    })).toEqual([])
  })

  it('un schema que existe sin aportar tablas se avisa y se nombra', () => {
    const avisos = avisosDeCobertura({
      schemasExistentes: ['public', 'respaldos'],
      tablas: PUBLIC_Y_AUTH,
      previo: null,
    })
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toContain('respaldos')
    expect(avisos[0]).toMatch(/NO cubre/)
  })

  it('un schema que todavía no existe no es error: su migración no corrió', () => {
    // Es el estado de `respaldos` hasta que se aprueba el workflow `migraciones-prod`.
    expect(avisosDeCobertura({
      schemasExistentes: ['public'],
      tablas: PUBLIC_Y_AUTH,
      previo: null,
    })).toEqual([])
  })

  // El guard del schema solo mira si aportó ALGUNA tabla: es la tolerancia del tamaño del error.
  // Con tres copias en `respaldos` y dos dropeadas, el schema sigue "aportando tablas" y el
  // respaldo pasaría verde justo cuando perdió dos de las tres copias que son el único lugar donde
  // vive ese dato. Por eso el segundo guard compara contra el respaldo de ayer.
  it('caza las tablas que ayer estaban y hoy no, aunque su schema siga aportando otras', () => {
    const avisos = avisosDeCobertura({
      schemasExistentes: ['public', 'respaldos'],
      tablas: [...PUBLIC_Y_AUTH, 'respaldos.copia_c'],
      previo: { dia: '2026-10-30', tablas: { ...AYER('x').tablas, 'respaldos.copia_a': {}, 'respaldos.copia_b': {}, 'respaldos.copia_c': {} } },
    })
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toContain('respaldos.copia_a')
    expect(avisos[0]).toContain('respaldos.copia_b')
    expect(avisos[0]).not.toContain('respaldos.copia_c')
  })

  it('también caza una tabla de public que desapareció, no solo las copias', () => {
    const avisos = avisosDeCobertura({
      schemasExistentes: ['public'],
      tablas: ['public.courses', 'auth.users'],
      previo: AYER('2026-10-30'),
    })
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toContain('public.profiles')
  })

  it('una tabla NUEVA no es un aviso: la cobertura creció', () => {
    expect(avisosDeCobertura({
      schemasExistentes: ['public'],
      tablas: [...PUBLIC_Y_AUTH, 'public.tabla_nueva'],
      previo: AYER('2026-10-30'),
    })).toEqual([])
  })

  it('sin respaldo previo no inventa avisos (primera corrida)', () => {
    expect(avisosDeCobertura({ schemasExistentes: ['public'], tablas: PUBLIC_Y_AUTH, previo: null })).toEqual([])
  })

  it('el aviso dice la fecha del respaldo con que se comparó', () => {
    const [aviso] = avisosDeCobertura({
      schemasExistentes: ['public'],
      tablas: ['public.courses'],
      previo: AYER('2026-10-28'),
    })
    expect(aviso).toContain('2026-10-28')
  })

  it('no explota con un manifiesto previo sin tablas', () => {
    expect(avisosDeCobertura({ schemasExistentes: ['public'], tablas: PUBLIC_Y_AUTH, previo: { dia: '2026-10-30' } })).toEqual([])
  })
})

describe('avisosDeCopiasEncogidas', () => {
  const previo = { dia: '2026-12-22', tablas: { 'respaldos.copia': { filas: 324 }, 'public.courses': { filas: 10 } } }

  it('una copia vaciada o recortada se avisa con las dos cantidades y la fecha buena', () => {
    const [aviso, ...resto] = avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 0 } }, previo })
    expect(resto).toEqual([])
    expect(aviso).toContain('respaldos.copia tiene 0 filas')
    expect(aviso).toContain('324')
    expect(aviso).toContain('--fecha 2026-12-22')
    expect(avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 323 } }, previo })).toHaveLength(1)
  })

  it('igual, más filas, copia nueva, tabla de public o sin previo: nada', () => {
    expect(avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 324 } }, previo })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 400 }, 'respaldos.nueva': { filas: 0 }, 'public.courses': { filas: 1 } }, previo })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 0 } }, previo: null })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: { 'respaldos.copia': { filas: 0 } }, previo: { dia: '2026-12-22' } })).toEqual([])
  })
})

describe('ultimaFechaConTabla', () => {
  const m = (dia, tablas) => ({ dia, tablas })
  it('salta el día fallido, el que no trae la tabla y el que la trae vacía', () => {
    expect(ultimaFechaConTabla([
      m('2026-12-20', { 't.a': { filas: 5 } }),
      m('2026-12-21', { 't.a': { filas: 7 } }),
      m('2026-12-22', { 't.a': { filas: 0 } }),
      m('2026-12-23', { 't.b': { filas: 3 } }),
      m('2026-12-24', {}),
      { dia: '2026-12-25' },
    ], 't.a')).toBe('2026-12-21')
  })
  it('null si ninguna la trae', () => {
    expect(ultimaFechaConTabla([m('2026-12-20', {})], 't.a')).toBeNull()
    expect(ultimaFechaConTabla([], 't.a')).toBeNull()
  })
})
