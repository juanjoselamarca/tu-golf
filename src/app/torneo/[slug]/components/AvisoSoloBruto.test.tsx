import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { AvisoSoloBruto } from './AvisoSoloBruto'

describe('AvisoSoloBruto', () => {
  it('con sesión por iniciar ofrece el login; `sinCta` (match play) solo rotula la tabla', () => {
    expect(render(<AvisoSoloBruto slug="x" />).container.textContent).toBe('Clasificación bruta·Inicia sesión para ver el neto')
    expect(render(<AvisoSoloBruto slug="x" sinCta />).container.textContent).toBe('Clasificación bruta')
  })
})
