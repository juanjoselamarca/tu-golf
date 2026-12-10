// @vitest-environment jsdom
// LB-18: «Varios» agrega con UN toque. La lista que se ve debajo es la revisión; antes había que tocar
// «Confirmar y agregar» y después «Agregar N invitados».
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

import { AgregarVarios } from '../AgregarVarios'
import { useLoteDelAlta } from '../../hooks/useLoteDelAlta'
import { leerListaPegada, escribirLinea, type LineaDeLaLista, type ResultadoDeInscribir } from '../../hooks/listaPegada'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

type Inscribir = (e: LineaDeLaLista[]) => Promise<ResultadoDeInscribir>
const ninguno: Inscribir = async () => ({ agregados: 0, fallidas: [] })

function Montar({ onInscribirBatch }: { onInscribirBatch: Inscribir }) {
  const lote = useLoteDelAlta()
  return <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode="whs" />
}

/** El panel guarda el lote; la hoja (y con ella el formulario) se monta y desmonta, como al cerrarla y reabrirla. */
function PanelConHoja({ onInscribirBatch }: { onInscribirBatch: Inscribir }) {
  const lote = useLoteDelAlta()
  const [abierta, setAbierta] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setAbierta(a => !a)}>hoja</button>
      {abierta && <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode="whs" />}
    </>
  )
}

describe('AgregarVarios', () => {
  it('un solo toque inscribe toda la lista y la limpia', async () => {
    const onInscribirBatch = vi.fn(async (e: LineaDeLaLista[]) => ({ agregados: e.length, fallidas: [] }))
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Pérez, 18.4\nAna Soto' } })

    const lista = screen.getByRole('list', { name: 'Se agregan' })
    expect(lista.textContent).toContain('Juan Pérez')
    expect(lista.textContent).toContain('sin índice')

    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 agregados'))
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)
    expect(onInscribirBatch).toHaveBeenCalledWith([{ name: 'Juan Pérez', hcp: 18.4 }, { name: 'Ana Soto', hcp: null }])
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('')
    // No queda ningún segundo paso de confirmación.
    expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull()
  })

  it('si no entra ninguno, la lista queda escrita para reintentar', async () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar 1 jugador' })).toBeTruthy())
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Juan')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('avisa los nombres repetidos y lo que no es una lista', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Ana\nana, 12\nLuis' } })
    expect(screen.getByRole('note').textContent).toBe('Repetido en la lista: Ana')
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: ', 12' } })
    expect(screen.getByRole('alert').textContent).toMatch(/No encontramos nombres/)
    expect(screen.queryByRole('button', { name: /Agregar/ })).toBeNull()
  })
})

describe('AgregarVarios — lo que no entra y lo que se lanzaría dos veces', () => {
  it('cerrar y reabrir la hoja a mitad del lote no permite lanzarlo otra vez', async () => {
    let terminar: (r: ResultadoDeInscribir) => void = () => {}
    const onInscribirBatch = vi.fn(() => new Promise<ResultadoDeInscribir>((res) => { terminar = res }))
    render(<PanelConHoja onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan\nAna' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))

    fireEvent.click(screen.getByRole('button', { name: 'hoja' })) // se cierra
    fireEvent.click(screen.getByRole('button', { name: 'hoja' })) // se reabre
    const boton = screen.getByRole('button', { name: 'Agregando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).readOnly).toBe(true)
    fireEvent.click(boton)
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)

    await act(async () => { terminar({ agregados: 2, fallidas: [] }) })
    expect(screen.getByRole('status').textContent).toBe('2 agregados')
  })

  it('éxito parcial: quedan escritos solo los que no entraron, cada uno con su motivo', async () => {
    const onInscribirBatch: Inscribir = async () => ({
      agregados: 2,
      fallidas: [{ name: 'Pedro', hcp: -2, motivo: 'sin conexión; revisa si ya aparece inscrito antes de reintentar' }],
    })
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 18.4\nAna\nPedro, +2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 jugadores' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('2 de 3 agregados'))
    expect(screen.getByRole('status').textContent).toContain('Pedro: sin conexión; revisa si ya aparece inscrito')
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Pedro, +2')
  })

  it('si el reintento tampoco entra, no queda a la vista el resultado del lote anterior', async () => {
    const onInscribirBatch = vi.fn<Inscribir>()
      .mockResolvedValueOnce({ agregados: 1, fallidas: [{ name: 'Pedro', hcp: null, motivo: 'no se pudo inscribir' }] })
      .mockResolvedValueOnce({ agregados: 0, fallidas: [{ name: 'Pedro', hcp: null, motivo: 'no se pudo inscribir' }] })
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan\nPedro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('1 de 2 agregados'))

    await new Promise(resolve => setTimeout(resolve, TAP_COOLDOWN_MS))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(onInscribirBatch).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Pedro')
  })

  it('un índice fuera de rango se marca antes de enviar y no deja agregar', () => {
    const onInscribirBatch = vi.fn(ninguno)
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 184\nAna, 12' } })
    expect(screen.getByRole('list', { name: 'Se agregan' }).textContent).toContain('fuera de rango')
    expect(screen.getByRole('alert').textContent).toMatch(/Corrige el índice fuera de rango/)
    const boton = screen.getByRole('button', { name: 'Agregar 2 jugadores' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    fireEvent.click(boton)
    expect(onInscribirBatch).not.toHaveBeenCalled()
  })

  it('"Pérez, Juan" avisa que se toma solo «Pérez»', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Pérez, Juan\nAna, ana@x.com, 12' } })
    const nota = screen.getByRole('note').textContent ?? ''
    expect(nota).toContain('«Pérez» (sin «Juan»)')
    expect(nota).not.toContain('Ana')
  })
})

describe('leerListaPegada', () => {
  it('escribirLinea devuelve lo que vuelve a leerse igual (plus incluido)', () => {
    for (const l of [{ name: 'Ana', hcp: null }, { name: 'Juan', hcp: 18.4 }, { name: 'Pedro', hcp: -2 }]) {
      expect(leerListaPegada(escribirLinea(l)).lineas).toEqual([l])
    }
  })

  it('cada repetido se nombra una vez, con la forma de su primera aparición', () => {
    expect(leerListaPegada('Ana\nLuis\nANA\nluis\nPedro').repetidos).toEqual(['Ana', 'Luis'])
    expect(leerListaPegada('\n\nAna, 3\n').lineas).toEqual([{ name: 'Ana', hcp: 3 }])
  })
})

describe('AgregarVarios — double tap', () => {
  it('sends the list once even before `agregando` reaches the button', () => {
    const noop = () => {}
    const onInscribirBatch = vi.fn<Inscribir>(() => new Promise(() => {}))
    render(
      <AgregarVarios
        lote={{ texto: 'Juan Pérez, 18.4\nAna Soto', setTexto: noop, resultado: null, setResultado: noop, agregando: false, setAgregando: noop }}
        onInscribirBatch={onInscribirBatch} hcpCalcMode="whs"
      />,
    )
    const boton = screen.getByRole('button', { name: 'Agregar 2 jugadores' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)
  })
})
