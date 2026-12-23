// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ConfirmModal, confirmPhraseMatches } from './ConfirmModal'

afterEach(cleanup)

describe('confirmPhraseMatches', () => {
  it.each([
    ['Copa Los Leones', 'Copa Los Leones'],
    ['  copa   los leones ', 'Copa Los Leones'],
    ['COPA ÑANDÚ', 'Copa Ñandú'],
    ['copa nandu', 'Copa Ñandú'],
    ['copa o\u2019higgins', "Copa O'Higgins"],
    ['copa \u2014 final\u2026', 'Copa -- Final...'],
  ])('%j matches %j', (typed, phrase) => {
    expect(confirmPhraseMatches(typed, phrase)).toBe(true)
  })

  it.each([
    ['Copa Los', 'Copa Los Leones'],
    ['Copa Los Leones 2', 'Copa Los Leones'],
    ['', '   '],
  ])('%j does not match %j', (typed, phrase) => {
    expect(confirmPhraseMatches(typed, phrase)).toBe(false)
  })
})

describe('ConfirmModal with confirmPhrase', () => {
  function renderModal() {
    const onConfirm = vi.fn()
    render(
      <ConfirmModal isOpen onConfirm={onConfirm} onCancel={vi.fn()} title="Eliminar" description="d"
        confirmText="Eliminar" confirmPhrase="Copa Ñandú" />,
    )
    return { onConfirm, input: screen.getByRole('textbox'), button: screen.getByRole('button', { name: 'Eliminar' }) }
  }

  it('confirm stays disabled until the phrase is typed, and the input has focus', () => {
    const { onConfirm, input, button } = renderModal()
    expect(document.activeElement).toBe(input)
    expect(button).toHaveProperty('disabled', true)
    fireEvent.change(input, { target: { value: 'copa' } })
    fireEvent.click(button)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'copa ñandu' } })
    expect(button).toHaveProperty('disabled', false)
    fireEvent.click(button)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('Enter confirms once the phrase matches', () => {
    const { onConfirm, input } = renderModal()
    fireEvent.change(input, { target: { value: 'Copa Ñandú' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('the typed phrase starts empty every time it opens', () => {
    const props = { onConfirm: vi.fn(), onCancel: vi.fn(), title: 't', description: 'd', confirmPhrase: 'Copa' }
    const { rerender } = render(<ConfirmModal isOpen {...props} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Copa' } })
    rerender(<ConfirmModal isOpen={false} {...props} />)
    rerender(<ConfirmModal isOpen {...props} />)
    expect(screen.getByRole('textbox')).toHaveProperty('value', '')
  })
})

describe('ConfirmModal without confirmPhrase', () => {
  it('no input, confirm enabled and focused, as before', () => {
    const onConfirm = vi.fn()
    render(<ConfirmModal isOpen onConfirm={onConfirm} onCancel={vi.fn()} title="t" description="d" confirmText="Sí" />)
    expect(screen.queryByRole('textbox')).toBeNull()
    const button = screen.getByRole('button', { name: 'Sí' })
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('ConfirmModal with campo (reemplaza window.prompt)', () => {
  it('entrega lo escrito sin espacios a los lados, con el botón; Enter en el campo NO confirma (un DQ no tiene deshacer)', () => {
    const onConfirm = vi.fn()
    render(<ConfirmModal isOpen onConfirm={onConfirm} onCancel={vi.fn()} title="DQ" description="d" confirmText="Descalificar"
      campo={{ etiqueta: 'Motivo (opcional)', maxLength: 200 }} />)
    const input = screen.getByRole('textbox', { name: 'Motivo (opcional)' })
    expect(input).toHaveProperty('maxLength', 200)
    fireEvent.change(input, { target: { value: '  Firmó mal la tarjeta ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Descalificar' }))
    expect(onConfirm).toHaveBeenLastCalledWith('Firmó mal la tarjeta')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('vacío: confirma con texto vacío (el motivo es opcional)', () => {
    const onConfirm = vi.fn()
    render(<ConfirmModal isOpen onConfirm={onConfirm} onCancel={vi.fn()} title="DQ" description="d" confirmText="Descalificar"
      campo={{ etiqueta: 'Motivo (opcional)' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Descalificar' }))
    expect(onConfirm).toHaveBeenCalledWith('')
  })
})
