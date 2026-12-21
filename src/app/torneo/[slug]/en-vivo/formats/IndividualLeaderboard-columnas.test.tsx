import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import IndividualLeaderboard from './IndividualLeaderboard'

// El ancho real lo mide e2e/en-vivo-thru-cabe.spec.ts; acá, qué tablas marcan HCP para salir antes (7+ columnas).
const jugador = { id: 'p1', name: 'Ana', scores_per_hole: [4], gross_total: 4, vs_par: 0, thru: 1, clave_empate: '0#0', handicap_index: 12, net_total: 3 }

function tabla(ui: React.ReactElement) {
  const { container } = render(ui)
  return { caja: container.querySelector('.lb-individual') as HTMLElement, table: container.querySelector('table')!, container }
}

describe('IndividualLeaderboard — columnas que caben por ancho de caja', () => {
  it('la caja es un container con nombre (las reglas miran su ancho, no el del viewport)', () => {
    const { caja } = tabla(<IndividualLeaderboard players={[jugador]} format="stroke_play" modo="neto" />)
    expect(caja.style.containerType).toBe('inline-size')
    expect(caja.style.containerName).toBe('lb-individual')
  })
  it('neto con sesión (7 columnas): HCP marcada y la tabla en el grupo de 7 columnas', () => {
    const { table } = tabla(<IndividualLeaderboard players={[jugador]} format="stroke_play" modo="neto" />)
    expect(table.querySelectorAll('thead th')).toHaveLength(7)
    expect(table.classList.contains('lb-muchas-columnas')).toBe(true)
    expect(table.querySelectorAll('.lb-col-hcp')).toHaveLength(2)
  })
  it('Stableford (6 columnas): HCP solo sale en la caja más angosta', () => {
    const { table } = tabla(<IndividualLeaderboard players={[{ ...jugador, points_total: 2 }]} format="stableford" modo="neto" />)
    expect(table.querySelectorAll('thead th')).toHaveLength(6)
    expect(table.classList.contains('lb-muchas-columnas')).toBe(false)
  })
  it('sólo bruto (5 columnas): sin HCP que esconder', () => {
    const { table } = tabla(<IndividualLeaderboard players={[jugador]} format="stroke_play" modo="gross" soloBruto />)
    expect(table.querySelectorAll('thead th')).toHaveLength(5)
    expect(table.classList.contains('lb-muchas-columnas')).toBe(false)
    expect(table.querySelectorAll('.lb-col-hcp')).toHaveLength(0)
  })
  it('Cat no cuenta para el grupo (sale primero, por CSS) y va marcada', () => {
    const { table } = tabla(<IndividualLeaderboard players={[{ ...jugador, points_total: 2, category_name: 'A' }]} format="stableford" modo="neto" />)
    expect(table.querySelectorAll('thead th')).toHaveLength(7)
    expect(table.classList.contains('lb-muchas-columnas')).toBe(false)
    expect(table.querySelectorAll('.lb-col-cat')).toHaveLength(2)
  })
  it('el HCP tiene su segunda línea bajo el nombre para cuando la columna no cabe; sólo bruto no la tiene', () => {
    const { table } = tabla(<IndividualLeaderboard players={[jugador]} format="stroke_play" modo="neto" />)
    expect(table.querySelector('tbody .lb-hcp-inline')!.textContent).toBe('HCP 12')
    const solo = tabla(<IndividualLeaderboard players={[jugador]} format="stroke_play" modo="gross" soloBruto />)
    expect(solo.container.querySelector('.lb-hcp-inline')).toBeNull()
  })
  it('la segunda línea trae la categoría (para cuando no hay columna Cat) y el separador solo con HCP', () => {
    const { table } = tabla(<IndividualLeaderboard players={[{ ...jugador, category_name: 'Primera' }]} format="stroke_play" modo="neto" />)
    const linea = table.querySelector('tbody .lb-linea')!
    expect(linea.querySelector('.lb-cat-inline')!.textContent).toBe('Primera')
    expect(linea.textContent).toBe('Primera · HCP 12')
    const solo = tabla(<IndividualLeaderboard players={[{ ...jugador, category_name: 'Primera' }]} format="stroke_play" modo="gross" soloBruto />)
    expect(solo.table.querySelector('.lb-linea')!.textContent).toBe('Primera')
    expect(solo.table.querySelector('.lb-sep')).toBeNull()
  })
  it('sin categoría (o «—»): la línea no la nombra', () => {
    const { table } = tabla(<IndividualLeaderboard players={[jugador, { ...jugador, id: 'p2', category_name: '—' }, { ...jugador, id: 'p3', category_name: 'A' }]} format="stroke_play" modo="neto" />)
    const lineas = Array.from(table.querySelectorAll('tbody .lb-linea')).map((l) => l.textContent)
    expect(lineas).toEqual(['HCP 12', 'HCP 12', 'A · HCP 12'])
  })
  it('HCP plus con «+» y HCP nulo con «—» en la línea', () => {
    const { table } = tabla(<IndividualLeaderboard players={[{ ...jugador, handicap_index: -2 }, { ...jugador, id: 'p2', handicap_index: undefined }]} format="stroke_play" modo="neto" />)
    expect(Array.from(table.querySelectorAll('tbody .lb-hcp-inline')).map((l) => l.textContent)).toEqual(['HCP +2', 'HCP —'])
  })
  it('fila sin empezar: atenuada por color, no por opacity', () => {
    const { table } = tabla(<IndividualLeaderboard players={[{ ...jugador, thru: 0 }]} format="stroke_play" modo="neto" />)
    const fila = table.querySelector('tbody tr') as HTMLElement
    expect(fila.style.opacity).toBe('')
    expect(fila.style.color).toBe('var(--text-3)')
  })
})
