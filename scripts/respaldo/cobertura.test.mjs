import { describe, it, expect } from 'vitest'
import { avisosDeCobertura, avisosDeCopiasEncogidas, conservarElDeHoy, ultimaFechaConTabla } from './cobertura.mjs'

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

  it('eliminar la última copia: con su schema avisa un solo día; si el schema queda vacío, siempre', () => {
    const conCopia = { dia: '2026-12-22', tablas: { ...AYER('x').tablas, 'respaldos.copia': {} } }
    const dia = (schemasExistentes, previo) => avisosDeCobertura({ schemasExistentes, tablas: PUBLIC_Y_AUTH, previo })
    expect(dia(['public'], conCopia)).toHaveLength(1)
    expect(dia(['public'], AYER('2026-12-23'))).toEqual([])
    expect(dia(['public', 'respaldos'], AYER('2026-12-23'))).toHaveLength(1)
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
  const dia = (d, filas) => ({ dia: d, tablas: { 'respaldos.copia': { filas }, 'public.courses': { filas: 10 } } })
  const manifiestos = [dia('2026-12-22', 324)]
  const hoy = filas => ({ 'respaldos.copia': { filas } })

  it('una copia vaciada o recortada se avisa con las dos cantidades y la fecha buena', () => {
    const [aviso, ...resto] = avisosDeCopiasEncogidas({ tablas: hoy(0), manifiestos })
    expect(resto).toEqual([])
    expect(aviso).toContain('respaldos.copia tiene 0 filas')
    expect(aviso).toContain('324')
    expect(aviso).toContain('--fecha 2026-12-22')
    expect(avisosDeCopiasEncogidas({ tablas: hoy(323), manifiestos })).toHaveLength(1)
  })

  it('sigue avisando los días siguientes, también si un día la tabla no se exportó', () => {
    const [aviso] = avisosDeCopiasEncogidas({ tablas: hoy(0), manifiestos: [...manifiestos, dia('2026-12-23', 0), { dia: '2026-12-24', tablas: {} }] })
    expect(aviso).toContain('--fecha 2026-12-22')
  })

  it('igual, más filas, copia nueva, tabla de public o sin respaldos previos: nada', () => {
    expect(avisosDeCopiasEncogidas({ tablas: hoy(324), manifiestos })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: { ...hoy(400), 'respaldos.nueva': { filas: 0 }, 'public.courses': { filas: 1 } }, manifiestos })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: hoy(0), manifiestos: [] })).toEqual([])
    expect(avisosDeCopiasEncogidas({ tablas: hoy(0), manifiestos: [{ dia: '2026-12-22' }] })).toEqual([])
  })
})

describe('conservarElDeHoy', () => {
  const deHoy = { tablas: { 'respaldos.c': { filas: 324 }, 'public.courses': { filas: 10 } } }
  it('solo una copia de respaldos que en esta corrida trae menos filas', () => {
    expect(conservarElDeHoy('respaldos.c', 0, deHoy)).toBe(true)
    expect(conservarElDeHoy('respaldos.c', 324, deHoy)).toBe(false)
    expect(conservarElDeHoy('respaldos.nueva', 0, deHoy)).toBe(false)
    expect(conservarElDeHoy('public.courses', 1, deHoy)).toBe(false)
    expect(conservarElDeHoy('respaldos.c', 0, null)).toBe(false)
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
  it('de una copia de respaldos, el último con más filas: no uno recortado', () => {
    const copia = filas => ({ 'respaldos.c': { filas } })
    expect(ultimaFechaConTabla([m('2026-12-20', copia(324)), m('2026-12-21', copia(324)), m('2026-12-22', copia(100))], 'respaldos.c')).toBe('2026-12-21')
  })
  it('null si ninguna la trae', () => {
    expect(ultimaFechaConTabla([m('2026-12-20', {})], 't.a')).toBeNull()
    expect(ultimaFechaConTabla([], 't.a')).toBeNull()
  })
})
