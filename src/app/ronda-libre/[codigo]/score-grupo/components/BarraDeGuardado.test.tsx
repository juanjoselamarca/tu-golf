import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { BarraDeGuardado, colorDeBarraDeGuardado } from './BarraDeGuardado'

describe('BarraDeGuardado', () => {
  it('en reposo no se pinta', () => {
    render(<BarraDeGuardado estado="idle" />)
    expect(screen.queryByTestId('barra-de-guardado')).toBeNull()
  })
  it('dorada enviando (con pulso), verde enviada, roja con error', () => {
    expect(colorDeBarraDeGuardado('saving')).toBe('#C4992A')
    expect(colorDeBarraDeGuardado('saved')).toBe('#00e676')
    expect(colorDeBarraDeGuardado('error')).toBe('#ff4444')
    render(<BarraDeGuardado estado="saving" />)
    expect(screen.getByTestId('barra-de-guardado').style.animation).toContain('savePulse')
  })
})
