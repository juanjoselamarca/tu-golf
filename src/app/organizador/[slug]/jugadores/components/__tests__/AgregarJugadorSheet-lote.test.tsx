// @vitest-environment jsdom
// La lista pegada en «Varios» sobrevive a cerrar la hoja (tocar fuera o deslizar): la guarda el panel, no el formulario.
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { createRef, useState } from 'react'

import { AgregarJugadorSheet } from '../AgregarJugadorSheet'
import { useLoteDelAlta } from '../../hooks/useLoteDelAlta'

function Panel() {
  const [abierto, setAbierto] = useState(true)
  const lote = useLoteDelAlta()
  const noop = () => {}
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>Abrir hoja</button>
      <AgregarJugadorSheet
        abierto={abierto} onCerrar={() => setAbierto(false)}
        dropdownRef={createRef<HTMLDivElement>()} search="" setSearch={noop} results={[]} searching={false} failed={false} showResults={false}
        setShowResults={noop} selectedProfile={null} setSelectedProfile={noop} loading={false} onInscribir={noop}
        mode="batch" setMode={noop} guestName="" setGuestName={noop} guestHcp="" setGuestHcp={noop}
        teeDelInvitado={{ courseTees: [], teeId: null, onTee: noop }} onInscribirGuest={noop}
        onInscribirBatch={async () => ({ agregados: 0, fallidas: [] })} lote={lote}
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
})
