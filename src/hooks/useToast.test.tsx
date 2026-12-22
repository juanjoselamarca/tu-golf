// Ensayo LB Open (7-dic): el aviso «¡Invitado inscrito!» quedaba encima del Índice y el Equipo de la hoja «Agregar
// jugador» y se tragaba el toque (un jugador quedó inscrito sin índice); crear cuatro equipos apilaba cuatro avisos.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { ToastContainer, addToast, MAX_TOASTS_VISIBLES, _reiniciarToastsParaTests } from './useToast'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  act(() => _reiniciarToastsParaTests())
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const capa = () => document.querySelector('[data-posicion]') as HTMLElement

describe('ToastContainer', () => {
  it('el aviso no recibe toques: ni la capa ni la caja, solo el «×»', () => {
    render(<ToastContainer />)
    act(() => addToast({ type: 'success', title: '¡Invitado inscrito!', duration: 4000 }))
    expect(capa().style.pointerEvents).toBe('none')
    expect(screen.getByRole('alert').style.pointerEvents).toBe('none')
    const cerrar = screen.getByRole('button', { name: 'Cerrar' })
    expect(cerrar.style.pointerEvents).toBe('auto')
    expect(cerrar.style.width).toBe('44px')
    expect(cerrar.style.height).toBe('44px')
  })

  it('con una hoja modal abierta el aviso va arriba, no sobre sus campos', () => {
    render(<ToastContainer />)
    act(() => addToast({ type: 'info', title: 'Sin hoja', duration: 0 }))
    expect(capa().dataset.posicion).toBe('abajo')
    expect(capa().className).toBe('toast-container')

    const hoja = document.createElement('div')
    hoja.setAttribute('role', 'dialog')
    hoja.setAttribute('aria-modal', 'true')
    document.body.appendChild(hoja)
    act(() => addToast({ type: 'success', title: '¡Invitado inscrito!', duration: 0 }))
    expect(capa().dataset.posicion).toBe('arriba')
    expect(capa().style.top).not.toBe('')
    expect(capa().style.bottom).toBe('')
    // Otra clase: las reglas de `.toast-container` en globals.css lo devolverían abajo con !important.
    expect(capa().className).toBe('toast-container-arriba')
    // Sobre el modal ningún aviso tiene «×»: no puede caer sobre el cierre de la hoja (arriba a la derecha).
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull()
  })

  it('si la hoja se abre con el aviso ya en pantalla, el aviso sube; al cerrarla, vuelve abajo', async () => {
    render(<ToastContainer />)
    act(() => addToast({ type: 'success', title: '¡Invitado inscrito!', duration: 0 }))
    expect(capa().dataset.posicion).toBe('abajo')

    const hoja = document.createElement('div')
    hoja.setAttribute('role', 'dialog')
    hoja.setAttribute('aria-modal', 'true')
    await act(async () => { document.body.appendChild(hoja); await Promise.resolve() })
    expect(capa().dataset.posicion).toBe('arriba')

    await act(async () => { hoja.remove(); await Promise.resolve() })
    expect(capa().dataset.posicion).toBe('abajo')
    // De vuelta abajo, el «×» vuelve: un aviso sin tiempo (duration 0) se puede cerrar.
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy()
  })

  it('pasado el tope sale el más viejo que no es error; un error solo si todos lo son', () => {
    render(<ToastContainer />)
    act(() => {
      addToast({ type: 'error', title: 'No se guardó', duration: 0 })
      addToast({ type: 'success', title: 'Equipo 1 creado', duration: 0 })
      addToast({ type: 'success', title: 'Equipo 2 creado', duration: 0 })
      addToast({ type: 'success', title: 'Equipo 3 creado', duration: 0 })
    })
    expect(screen.getAllByRole('alert').map((a) => a.textContent?.slice(1).replace('×', ''))).toEqual(['No se guardó', 'Equipo 2 creado', 'Equipo 3 creado'])
    act(() => {
      addToast({ type: 'error', title: 'Error 2', duration: 0 })
      addToast({ type: 'error', title: 'Error 3', duration: 0 })
      addToast({ type: 'error', title: 'Error 4', duration: 0 })
    })
    expect(screen.getAllByRole('alert').map((a) => a.textContent?.slice(1).replace('×', ''))).toEqual(['Error 2', 'Error 3', 'Error 4'])
  })

  it('con tres errores visibles, un aviso nuevo que no es error igual se ve (sale el error más viejo)', () => {
    render(<ToastContainer />)
    act(() => {
      addToast({ type: 'error', title: 'Error 1', duration: 0 })
      addToast({ type: 'error', title: 'Error 2', duration: 0 })
      addToast({ type: 'error', title: 'Error 3', duration: 0 })
      addToast({ type: 'warning', title: 'Índice inválido', duration: 0 })
    })
    expect(screen.getAllByRole('alert').map((a) => a.textContent?.slice(1).replace('×', ''))).toEqual(['Error 2', 'Error 3', 'Índice inválido'])
  })

  it(`no apila más de ${MAX_TOASTS_VISIBLES}: se va el más viejo`, () => {
    render(<ToastContainer />)
    act(() => {
      for (let i = 1; i <= 5; i++) addToast({ type: 'success', title: `Equipo ${i} creado`, duration: 0 })
    })
    const titulos = screen.getAllByRole('alert').map((a) => a.textContent)
    expect(titulos).toHaveLength(MAX_TOASTS_VISIBLES)
    expect(titulos[0]).toContain('Equipo 3 creado')
    expect(titulos[2]).toContain('Equipo 5 creado')
  })

  it('el mismo aviso repetido no se apila', () => {
    render(<ToastContainer />)
    act(() => {
      addToast({ type: 'success', title: 'Equipo creado', duration: 0 })
      addToast({ type: 'success', title: 'Equipo creado', duration: 0 })
    })
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('un aviso nuevo no le reinicia el tiempo a los que ya estaban', () => {
    render(<ToastContainer />)
    act(() => addToast({ type: 'success', title: 'Primero', duration: 4000 }))
    act(() => { vi.advanceTimersByTime(3000) })
    act(() => addToast({ type: 'success', title: 'Segundo', duration: 4000 }))
    // 4000 ms del primero + 300 ms de salida: a los 4,4 s ya no está, aunque llegó otro aviso a los 3 s.
    act(() => { vi.advanceTimersByTime(1400) })
    const titulos = screen.getAllByRole('alert').map((a) => a.textContent)
    expect(titulos).toHaveLength(1)
    expect(titulos[0]).toContain('Segundo')
  })
})
