// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { ChangeEvent, FocusEvent } from 'react'
import { useReemplazoAlEnfocar } from './reemplazo-al-enfocar'

// El campo con «3» (selección perdida: el teléfono deja el cursor al final) y lo que el navegador manda al teclear.
function preparar(prellenado: string) {
  const input = document.createElement('input')
  input.value = prellenado
  document.body.appendChild(input)
  const { result } = renderHook(() => useReemplazoAlEnfocar())
  input.focus()
  result.current.onFocus({ currentTarget: input } as unknown as FocusEvent<HTMLInputElement>)
  input.setSelectionRange(prellenado.length, prellenado.length)
  const cambio = (valor: string, inputType: string, data: string | null) => {
    input.value = valor
    return result.current.textoDelCambio({ target: input, nativeEvent: { inputType, data } } as unknown as ChangeEvent<HTMLInputElement>)
  }
  return { cambio }
}

describe('useReemplazoAlEnfocar', () => {
  it('teclado con insertText: la primera tecla reemplaza, la segunda suma', () => {
    const { cambio } = preparar('3')
    expect(cambio('35', 'insertText', '5')).toBe('5')
    expect(cambio('57', 'insertText', '7')).toBe('57')
  })

  // Gboard (Android) escribe con composición: manda `insertCompositionText`, no `insertText` (revisión #1012).
  it('Gboard con insertCompositionText: la primera tecla también reemplaza («5», no «35»)', () => {
    const { cambio } = preparar('3')
    expect(cambio('35', 'insertCompositionText', '5')).toBe('5')
  })

  it('Gboard que retoma el número como palabra («3» → compone «35»): queda solo lo tecleado', () => {
    const { cambio } = preparar('3')
    expect(cambio('35', 'insertCompositionText', '35')).toBe('5')
  })

  it('pegar o borrar no reemplaza: queda el texto del campo', () => {
    expect(preparar('3').cambio('312', 'insertFromPaste', '12')).toBe('312')
    expect(preparar('13').cambio('1', 'deleteContentBackward', null)).toBe('1')
  })
})
