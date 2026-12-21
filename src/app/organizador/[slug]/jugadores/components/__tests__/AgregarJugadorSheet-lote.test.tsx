// @vitest-environment jsdom
// La lista pegada en «Varios» sobrevive a cerrar la hoja (tocar fuera o deslizar): la guarda el panel, no el formulario.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { createRef, useState } from 'react'

import { AgregarJugadorSheet } from '../AgregarJugadorSheet'
import { ID_TITULO_INSCRITOS } from '../ids'
import { useLoteDelAlta } from '../../hooks/useLoteDelAlta'

function Panel({ agregados = 0 }: { agregados?: number }) {
  const [abierto, setAbierto] = useState(true)
  const lote = useLoteDelAlta()
  const noop = () => {}
  return (
    <>
      <h2 id={ID_TITULO_INSCRITOS}>Inscritos</h2>
      <button type="button" onClick={() => setAbierto(true)}>Abrir hoja</button>
      <AgregarJugadorSheet
        abierto={abierto} onCerrar={() => setAbierto(false)}
        dropdownRef={createRef<HTMLDivElement>()} search="" setSearch={noop} results={[]} searching={false} failed={false} showResults={false}
        setShowResults={noop} selectedProfile={null} setSelectedProfile={noop} loading={false} onInscribir={noop}
        mode="batch" setMode={noop} guestName="" setGuestName={noop} guestHcp="" setGuestHcp={noop}
        teeDelInvitado={{ courseTees: [], teeId: null, onTee: noop }} onInscribirGuest={noop}
        onInscribirBatch={async () => ({ agregados, fallidas: [] })} lote={lote}
      />
    </>
  )
}

describe('AgregarJugadorSheet — Varios', () => {
  it('cerrar y volver a abrir la hoja conserva la lista pegada', () => {
    render(<Panel />)
    const lista = 'Juan Perez, 18.4\nMaria Lopez, 12.0'
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: lista } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByLabelText(/Pega una lista/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir hoja' }))
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe(lista)
  })

  it('al cerrar después de agregar una lista, la pantalla sube al título: ahí están los grupos por armar', async () => {
    const subir = vi.fn()
    HTMLElement.prototype.scrollIntoView = subir
    render(<Panel agregados={2} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Perez, 18.4\nMaria Lopez, 12.0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await screen.findByText('2 agregados')
    subir.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(subir.mock.contexts).toEqual([document.getElementById(ID_TITULO_INSCRITOS)])

    // Abrir y cerrar de nuevo sin agregar a nadie no mueve la pantalla.
    subir.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir hoja' }))
    subir.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(subir).not.toHaveBeenCalled()
  })
})
