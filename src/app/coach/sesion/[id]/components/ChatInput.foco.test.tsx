import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ChatInput } from './ChatInput'
import { ChatStyles } from './ChatStyles'

describe('ChatInput — el campo se distingue y muestra el foco', () => {
  it('no apaga el contorno y tiene regla de foco visible; el borde no es dorado al 30 %', () => {
    const { container } = render(
      <><ChatStyles /><ChatInput value="" onChange={() => {}} onSend={() => {}} streaming={false} keyboardInset={0} keyboardOpen={false} /></>,
    )
    const campo = screen.getByRole('textbox')
    expect(campo.style.outline).toBe('')
    expect(campo.className).toContain('taiger-input')
    expect(container.querySelector('style')?.textContent).toMatch(/\.taiger-input:focus-visible \{ outline: 2px solid/)
    expect(campo.style.border).toContain('var(--text-3)')
  })
})
