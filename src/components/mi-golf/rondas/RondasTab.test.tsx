import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RondasTab } from './RondasTab'
import type { RondasVM } from '@/lib/mi-golf/view-models'

const LEONES = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL' }

describe('RondasTab (provisional)', () => {
  it('total, récords y acceso a todas las rondas', () => {
    const vm: RondasVM = {
      enJuego: { estado: 'nada' },
      lista: {
        estado: 'ok', total: 23, record9: null,
        record18: { score: 84, vsPar: 12, fecha: '2026-10-10', roundId: 'r1', club: LEONES },
        porFiltro: {} as Extract<RondasVM['lista'], { estado: 'ok' }>['porFiltro'],
      },
    }
    render(<RondasTab vm={vm} />)
    expect(screen.getByText('23 rondas jugadas')).toBeTruthy()
    expect(screen.getByText('Tu récord en 18 hoyos')).toBeTruthy()
    expect(screen.getByText('+12')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver todas tus rondas' }).getAttribute('href')).toBe('/perfil/historial')
  })

  it('si no cargan las rondas, lo dice (no afirma que no tienes)', () => {
    render(<RondasTab vm={{ enJuego: { estado: 'nada' }, lista: { estado: 'error' } }} />)
    expect(screen.getByText(/No pudimos cargar tus rondas/)).toBeTruthy()
    expect(screen.queryByText(/Aún no tienes rondas/)).toBeNull()
  })
})
