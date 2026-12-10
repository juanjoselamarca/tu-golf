// Qué modo se nombra junto al formato en la cabecera del torneo y la tarjeta del evento (sufijoDeModalidad), y que
// formatLabel siga igual: Stableford sin sufijo SOLO en formatLabel (incidente Los Leones 04-oct: en la cabecera
// «Stableford Gross» y «Stableford Neto» no pueden verse iguales).
import { describe, it, expect } from 'vitest'
import { formatLabel, sufijoDeModalidad } from './rules'

describe('sufijoDeModalidad', () => {
  it.each([
    ['stroke_play', 'gross', 'Gross'], ['stroke_play', 'neto', 'Neto'],
    ['stableford', 'gross', 'Gross'], ['stableford', 'neto', 'Neto'],
    ['match_play', 'gross', null], ['match_play', 'neto', 'Neto'],
    ['scramble', 'gross', 'Gross'], ['scramble', 'neto', 'Neto'],
    ['best_ball', 'neto', 'Neto'], ['foursome', 'gross', 'Gross'],
    ['skins', 'gross', 'Gross'], ['skins', 'neto', 'Neto'],
    ['stroke_play', null, null], ['stableford', undefined, null],
  ])('%s %s → %s', (formato, modo, esperado) => {
    expect(sufijoDeModalidad(formato, modo)).toBe(esperado)
  })
})

describe('formatLabel no cambia', () => {
  it.each([
    ['stroke_play', 'neto', 'Stroke Play Neto'], ['stroke_play', 'gross', 'Stroke Play Gross'],
    ['stableford', 'neto', 'Stableford'], ['stableford', 'gross', 'Stableford'],
    ['match_play', 'gross', 'Match Play'], ['match_play', 'neto', 'Match Play Neto'],
    ['scramble', 'neto', 'Scramble Neto'], ['stroke_play', null, 'Stroke Play'],
  ])('%s %s → %s', (formato, modo, esperado) => {
    expect(formatLabel(formato, modo)).toBe(esperado)
  })
})
