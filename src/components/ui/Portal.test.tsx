import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { DestinoDelPortal, Portal } from './Portal'

describe('Portal', () => {
  it('va a body; dentro de un DestinoDelPortal, a ese elemento; `destino` manda sobre los dos', () => {
    const telefono = document.body.appendChild(document.createElement('div'))
    const hueco = document.body.appendChild(document.createElement('div'))
    render(
      <>
        <Portal><i id="a" /></Portal>
        <DestinoDelPortal.Provider value={telefono}>
          <Portal><i id="b" /></Portal>
          <Portal destino={hueco}><i id="c" /></Portal>
        </DestinoDelPortal.Provider>
      </>,
    )
    expect(['a', 'b', 'c'].map((id) => document.getElementById(id)!.parentElement)).toEqual([document.body, telefono, hueco])
  })
})
