// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AvisoFaltaHoyoDelMatch } from './AvisoMatchDecidido'

afterEach(cleanup)

describe('AvisoFaltaHoyoDelMatch', () => {
  it('hoyo propio sin anotar: lo dice y lleva al hoyo', () => {
    const onIr = vi.fn()
    render(<AvisoFaltaHoyoDelMatch hoyo={3} onIr={onIr} />)
    expect(screen.getByRole('status').textContent).toContain('Falta anotar el hoyo 3')
    fireEvent.click(screen.getByRole('button', { name: 'Ir al hoyo 3' }))
    expect(onIr).toHaveBeenCalledWith(3)
  })

  it('revisión Fable 02-dic: el hoyo que falta es del rival → dice de quién y no ofrece ir', () => {
    render(<AvisoFaltaHoyoDelMatch hoyo={3} deQuien="Bruno" />)
    expect(screen.getByRole('status').textContent).toContain('Falta el hoyo 3 de Bruno')
    expect(screen.queryByRole('button')).toBeNull()
  })
})
