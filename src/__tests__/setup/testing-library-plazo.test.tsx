import { describe, it, expect } from 'vitest'
import { getConfig, render } from '@testing-library/react'
import { PLAZO_TESTING_LIBRARY_MS } from './testing-library-plazo'

describe('plazo de testing-library en la suite', () => {
  it('waitFor/findBy esperan 5 s, no el segundo por defecto', () => {
    expect(PLAZO_TESTING_LIBRARY_MS).toBe(5000)
    expect(getConfig().asyncUtilTimeout).toBe(PLAZO_TESTING_LIBRARY_MS)
  })

  // El mock envuelve el módulo real: su limpieza automática entre tests (afterEach) tiene que seguir registrada.
  it('deja un render montado para el test siguiente', () => {
    render(<div data-testid="queda-montado" />)
    expect(document.body.innerHTML).not.toBe('')
  })

  it('el test siguiente parte con el DOM limpio', () => {
    expect(document.body.innerHTML).toBe('')
  })
})
