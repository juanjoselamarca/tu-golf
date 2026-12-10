// @vitest-environment jsdom
// La cabecera del torneo dice el modo: «Stableford Gross» y «Stableford Neto» no se ven iguales (incidente 04-oct),
// y el Match Play gross dice solo «Match Play» (no «Match Play Gross»).
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { TorneoHeader } from './TorneoHeader'
import type { TorneoConFechas } from '@/golf/tournament-live-status'

const torneo = { status: 'open', date_start: '2026-12-12', date_end: null } as unknown as TorneoConFechas

function meta(format: string, modo: 'gross' | 'neto') {
  const { container, unmount } = render(<TorneoHeader name="T" format={format} modo={modo} torneo={torneo} courseName="C.G. Los Leones" dateStr="12 dic" />)
  const texto = container.textContent ?? ''
  unmount()
  return texto
}

describe('TorneoHeader — modalidad', () => {
  it('Stableford dice gross o neto', () => {
    expect(meta('stableford', 'gross')).toContain('Stableford Gross')
    expect(meta('stableford', 'neto')).toContain('Stableford Neto')
  })
  it('Match Play gross no dice «Gross»; el neto sí', () => {
    // La línea exacta: «Match Play» seguido del separador, sin ningún sufijo (ni «Gross» ni «Bruto»).
    expect(meta('match_play', 'gross')).toContain('C.G. Los Leones  ·  Match Play  ·  12 dic')
    expect(meta('match_play', 'neto')).toContain('Match Play Neto')
  })
})
