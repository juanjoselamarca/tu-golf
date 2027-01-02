// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PantallaDeNuevaRonda } from '@/lib/interruptores'
import { InterruptorDeNuevaRonda } from './InterruptorDeNuevaRonda'

const m = vi.hoisted(() => ({ completa: true }))
// La guarda es la de verdad; acá solo se pone si la pantalla de dos pasos está completa, valga lo que valga hoy la constante.
vi.mock('@/lib/interruptores', async original => {
  const real = await original<typeof import('@/lib/interruptores')>()
  return { ...real, pantallaHabilitada: (valor: PantallaDeNuevaRonda) => real.pantallaHabilitada(valor, m.completa) }
})

const red = vi.fn()
const responder = (cuerpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(cuerpo), { status }))
const marcado = () => screen.getAllByRole('button').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent)
const boton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

beforeEach(() => { m.completa = true; red.mockReset(); vi.stubGlobal('fetch', red) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('InterruptorDeNuevaRonda', () => {
  it('muestra el estado puesto y lo cambia cuando el servidor lo confirma', async () => {
    red.mockReturnValueOnce(responder({ pantalla_nueva_ronda: 'apagado' }))
    render(<InterruptorDeNuevaRonda />)
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Apagada', 'A pedido', 'Para todos'])
    expect(marcado()).toEqual([])
    await waitFor(() => expect(marcado()).toEqual(['Apagada']))

    let confirmar!: (r: Response) => void
    red.mockReturnValueOnce(new Promise<Response>(ok => { confirmar = ok }))
    fireEvent.click(boton('A pedido'))
    expect(red).toHaveBeenLastCalledWith('/api/admin/interruptores', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ clave: 'pantalla_nueva_ronda', valor: 'a_pedido' }),
    }))
    // Mientras guarda no se da por hecho ni acepta otro toque.
    expect(marcado()).toEqual(['Apagada'])
    expect(boton('Para todos').disabled).toBe(true)
    confirmar(new Response('{}', { status: 200 }))
    await waitFor(() => expect(marcado()).toEqual(['A pedido']))
  })

  it('con la pantalla sin completar «Para todos» no se puede tocar y dice por qué; completa, sí', async () => {
    const nota = /Para todos: falta completar la pantalla/
    red.mockImplementation(() => responder({ pantalla_nueva_ronda: 'apagado' }))
    m.completa = false
    render(<InterruptorDeNuevaRonda />)
    await waitFor(() => expect(marcado()).toEqual(['Apagada']))
    expect([boton('A pedido').disabled, boton('Para todos').disabled]).toEqual([false, true])
    expect(screen.getByText(nota)).toBeTruthy()
    fireEvent.click(boton('Para todos'))
    expect(red).toHaveBeenCalledTimes(1)
    cleanup()

    m.completa = true
    render(<InterruptorDeNuevaRonda />)
    await waitFor(() => expect(boton('Para todos').disabled).toBe(false))
    expect(screen.queryByText(nota)).toBeNull()
  })

  it('si la base quedó en «todos» con la pantalla sin completar, lo muestra y deja bajarlo', async () => {
    m.completa = false
    red.mockImplementation(() => responder({ pantalla_nueva_ronda: 'todos' }))
    render(<InterruptorDeNuevaRonda />)
    await waitFor(() => expect(marcado()).toEqual(['Para todos']))
    const guardado = '«Para todos» está guardado, pero hoy opera como «A pedido»: falta completar la pantalla.'
    expect(screen.getByText(guardado)).toBeTruthy()
    fireEvent.click(boton('A pedido'))
    await waitFor(() => expect(marcado()).toEqual(['A pedido']))
    expect(screen.queryByText(guardado)).toBeNull()
  })

  it('tocar el que ya está puesto no hace nada', async () => {
    red.mockReturnValueOnce(responder({ pantalla_nueva_ronda: 'todos' }))
    render(<InterruptorDeNuevaRonda />)
    await waitFor(() => expect(marcado()).toEqual(['Para todos']))
    fireEvent.click(boton('Para todos'))
    expect(red).toHaveBeenCalledTimes(1)
  })

  it('si no se guarda, queda el anterior y dice por qué', async () => {
    red.mockReturnValueOnce(responder({ pantalla_nueva_ronda: 'apagado' }))
    render(<InterruptorDeNuevaRonda />)
    await waitFor(() => expect(marcado()).toEqual(['Apagada']))
    red.mockReturnValueOnce(responder({ error: 'Falta aprobar la migración.' }, 503))
    fireEvent.click(boton('Para todos'))
    expect((await screen.findByRole('alert')).textContent).toBe('Falta aprobar la migración.')
    expect(marcado()).toEqual(['Apagada'])
  })

  it('si no se puede leer no inventa un estado: nada marcado, nada que tocar, y «Reintentar»', async () => {
    red.mockRejectedValueOnce(new TypeError('sin red'))
    render(<InterruptorDeNuevaRonda />)
    await screen.findByRole('alert')
    expect(marcado()).toEqual([])
    expect(boton('Para todos').disabled).toBe(true)
    red.mockReturnValueOnce(responder({ pantalla_nueva_ronda: 'a_pedido' }))
    fireEvent.click(boton('Reintentar'))
    await waitFor(() => expect(marcado()).toEqual(['A pedido']))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
