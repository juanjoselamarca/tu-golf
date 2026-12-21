import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { otroDelVinculo, TarjetaDelOtroFormato } from './TarjetaDelOtroFormato'
import type { VinculoDelPanel } from '@/lib/data/torneos-dos-formatos'

const vinculo: VinculoDelPanel = {
  id: 'v', slug: 'lb-open', nombre: 'LB Open', compartible: true,
  primero: { id: 'r', slug: 'lb-ryder', name: 'Ryder', status: 'draft', formato_juego: 'match_play', format: null, hole_count: 9, hoyo_inicio: 1 },
  segundo: { id: 'p', slug: 'lb-padre-hijo', name: 'Padre-Hijo', status: 'draft', formato_juego: 'scramble', format: null, hole_count: 9, hoyo_inicio: 10 },
}

describe('otroDelVinculo', () => {
  it('desde el Ryder: después viene el Padre-Hijo por el 10', () => {
    expect(otroDelVinculo(vinculo, 'r')).toMatchObject({ titulo: 'Después de Ryder', bajada: 'Padre-Hijo · Hoyos 10-18' })
  })
  it('desde el Padre-Hijo: antes va el Ryder 1-9', () => {
    expect(otroDelVinculo(vinculo, 'p')).toMatchObject({ titulo: 'Antes de Padre-Hijo', bajada: 'Ryder · Hoyos 1-9' })
  })
  it('con el Ryder ya cerrado: «Sigue: Padre-Hijo»; cerrado el Padre-Hijo (el segundo), lo de siempre', () => {
    expect(otroDelVinculo(vinculo, 'r', { cerrado: true })).toMatchObject({ titulo: 'Sigue: Padre-Hijo', bajada: 'Hoyos 10-18' })
    expect(otroDelVinculo(vinculo, 'p', { cerrado: true })).toMatchObject({ titulo: 'Antes de Padre-Hijo' })
  })
})

describe('TarjetaDelOtroFormato', () => {
  it('lleva al panel del otro torneo', () => {
    render(<TarjetaDelOtroFormato vinculo={vinculo} torneoId="r" />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/organizador/lb-padre-hijo/jugadores')
  })
})
