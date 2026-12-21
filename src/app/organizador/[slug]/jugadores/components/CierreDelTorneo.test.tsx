// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CierreDelTorneo, TEXTO_COMPARTIR_RESULTADO } from './CierreDelTorneo'
import Link from 'next/link'

describe('CierreDelTorneo', () => {
  it('compartir el resultado abre la hoja canónica; el otro formato va debajo; sin «Ver leaderboard» (está en la barra)', () => {
    render(<CierreDelTorneo compartir={{ title: 'Ryder', text: 'Así terminó', url: 'https://x/torneo/r' }} otroFormato={<Link href="/organizador/ph/jugadores">Sigue: Padre-Hijo</Link>} />)
    expect(screen.queryByText('Ver leaderboard')).toBeNull()
    expect(screen.getByRole('link', { name: 'Sigue: Padre-Hijo' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: TEXTO_COMPARTIR_RESULTADO }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
