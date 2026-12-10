// @vitest-environment jsdom
// LB-18: «Varios» agrega con UN toque. La lista que se ve debajo es la revisión; antes había que tocar
// «Confirmar y agregar» y después «Agregar N invitados».
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

import { AgregarVarios } from '../AgregarVarios'
import { useLoteDelAlta } from '../../hooks/useLoteDelAlta'
import { leerListaPegada } from '../../hooks/listaPegada'

function Montar({ onInscribirBatch }: { onInscribirBatch: (e: Array<{ name: string; hcp: number | null }>) => Promise<number> }) {
  const lote = useLoteDelAlta()
  return <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode="whs" />
}

describe('AgregarVarios', () => {
  it('un solo toque inscribe toda la lista y la limpia', async () => {
    const onInscribirBatch = vi.fn(async (e: unknown[]) => e.length)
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
    render(<Montar onInscribirBatch={async () => 0} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar 1 jugador' })).toBeTruthy())
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Juan')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('avisa los nombres repetidos y lo que no es una lista', () => {
    render(<Montar onInscribirBatch={async () => 0} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Ana\nana, 12\nLuis' } })
    expect(screen.getByRole('note').textContent).toBe('Repetido en la lista: Ana')
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: ', 12' } })
    expect(screen.getByRole('alert').textContent).toMatch(/No encontramos nombres/)
    expect(screen.queryByRole('button', { name: /Agregar/ })).toBeNull()
  })
})

describe('leerListaPegada', () => {
  it('cada repetido se nombra una vez, con la forma de su primera aparición', () => {
    expect(leerListaPegada('Ana\nLuis\nANA\nluis\nPedro').repetidos).toEqual(['Ana', 'Luis'])
    expect(leerListaPegada('\n\nAna, 3\n').lineas).toEqual([{ name: 'Ana', hcp: 3 }])
  })
})
