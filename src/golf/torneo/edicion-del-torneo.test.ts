import { describe, it, expect } from 'vitest'
import { formatosParaElegirAlEditar, motivoDeLaModalidadFija, motivoDelFormatoFijo } from './edicion-del-torneo'

const valores = (f: string) => formatosParaElegirAlEditar(f).map((o) => o.value)

describe('formatosParaElegirAlEditar — solo entre formatos de la misma estructura', () => {
  it('Stroke Play ↔ Stableford', () => {
    expect(valores('stroke_play')).toEqual(['stroke_play', 'stableford'])
    expect(valores('stableford')).toEqual(['stroke_play', 'stableford'])
  })
  it.each(['match_play', 'scramble', 'best_ball', 'foursome'])('%s: solo el suyo (no ofrece Stroke Play ni Stableford)', (f) => {
    expect(valores(f)).toEqual([f])
  })
  it('un formato fuera de FORMAT_META (personalizado, skins): ninguno', () => {
    expect(valores('personalizado')).toEqual([])
  })
})

describe('motivoDelFormatoFijo', () => {
  it('borrador individual sin golpes: se puede cambiar', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false)).toBeNull()
  })
  it('el estado y los golpes mandan primero', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', true)).toMatch(/comenzaron a scorear/)
    expect(motivoDelFormatoFijo('match_play', 'open', false)).toBe('Para cambiar el formato, vuelve el torneo a borrador.')
    expect(motivoDelFormatoFijo('scramble', 'in_progress', false)).toBe('El formato ya no se puede cambiar: el torneo empezó.')
  })
  it('copa y equipos en borrador: fijo, con el porqué', () => {
    expect(motivoDelFormatoFijo('match_play', 'draft', false)).toMatch(/^En match play el formato queda fijo/)
    expect(motivoDelFormatoFijo('scramble', 'draft', false)).toMatch(/^En un torneo por equipos el formato queda fijo/)
    expect(motivoDelFormatoFijo('personalizado', 'draft', false)).toBe('Este formato no se cambia desde aquí.')
  })
})

describe('motivoDeLaModalidadFija — se edita solo en borrador sin golpes (decisión de Juanjo 10-dic)', () => {
  it('borrador sin golpes (o sin estado): editable', () => {
    expect(motivoDeLaModalidadFija('draft', false)).toBeNull()
    expect(motivoDeLaModalidadFija(null, false)).toBeNull()
  })
  it('golpes anotados mandan, aunque sea borrador', () => {
    expect(motivoDeLaModalidadFija('draft', true)).toMatch(/golpes anotados/)
  })
  it('abierto: explica por qué y cómo volver; en juego o cerrado: ya no', () => {
    expect(motivoDeLaModalidadFija('open', false)).toMatch(/^Con la inscripción abierta queda fija.*vuelve el torneo a borrador\.$/)
    expect(motivoDeLaModalidadFija('in_progress', false)).toBe('Ya no se puede cambiar: el torneo empezó.')
    expect(motivoDeLaModalidadFija('closed', false)).toBe('Ya no se puede cambiar: el torneo empezó.')
  })
})
