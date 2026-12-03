// LB Open (inbox 17926d64, 7d9c04f0): antes de iniciar no había dónde corregir un índice; el aviso de inicio mandaba a
// «Scoring», que solo aparece en juego.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PlayersTable } from '../PlayersTable'
import type { Player } from '../../types'
import type { UseHcpEditorReturn } from '../../../scoring/hooks/useHcpEditor'

const jugador = (over: Partial<Player>): Player => ({
  id: 'p1', player_name: 'Ana', handicap_at_registration: 12.4, status: 'approved', profiles: null, categories: null, ...over,
})

function pintar(status: string, editor: Partial<UseHcpEditorReturn> = {}, players = [jugador({})]) {
  const hcpEditor: UseHcpEditorReturn = {
    editingId: null, editValue: '', setEditValue: vi.fn(), startEdit: vi.fn(), cancel: vi.fn(), save: vi.fn(), salir: vi.fn(), guardando: new Set(), ...editor,
  }
  render(
    <PlayersTable players={players} groups={[]} tournamentStatus={status} hcpCalcMode="whs" hcpEditor={hcpEditor}
      getPlayerGroupId={() => ''} notaGruposFijos={null} onAssignPlayer={vi.fn()} categories={[]} onAssignCategory={vi.fn()}
      guardandoCategoriaIds={new Set()} onWithdraw={vi.fn()} onDisqualify={vi.fn()} />,
  )
  return hcpEditor
}

describe('PlayersTable — índice editable en el panel', () => {
  it.each(['draft', 'open', 'in_progress'])('%s: tocar el índice abre el editor con lo inscrito', (status) => {
    const e = pintar(status)
    fireEvent.click(screen.getByRole('button', { name: /^Editar índice de Ana: / }))
    expect(e.startEdit).toHaveBeenCalledWith('p1', 12.4)
  })

  it('un invitado sin índice también se puede completar', () => {
    const e = pintar('open', {}, [jugador({ handicap_at_registration: null })])
    fireEvent.click(screen.getByRole('button', { name: /^Editar índice de Ana: / }))
    expect(e.startEdit).toHaveBeenCalledWith('p1', null)
  })

  it('en edición, Enter guarda a ese jugador', () => {
    const e = pintar('open', { editingId: 'p1', editValue: '10' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Índice de inscripción' }), { key: 'Enter' })
    expect(e.save).toHaveBeenCalledWith('p1')
  })

  it.each(['withdrawn', 'disqualified'])('%s: es texto (no mueve el hándicap del equipo)', (status) => {
    pintar('in_progress', {}, [jugador({ status })])
    expect(screen.queryByRole('button', { name: /Editar índice/ })).toBeNull()
  })

  it('buscar o filtrar sale de la casilla abierta: guarda lo escrito y la fila no reaparece con el texto viejo', () => {
    const e = pintar('open', { editingId: 'p1', editValue: '10' })
    fireEvent.change(screen.getByPlaceholderText('Buscar jugador...'), { target: { value: 'x' } })
    expect(e.salir).toHaveBeenCalledWith('p1')
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
    expect(e.salir).toHaveBeenCalledTimes(2)
  })

  it('torneo cerrado: es texto', () => {
    pintar('closed')
    expect(screen.queryByRole('button', { name: /Editar índice/ })).toBeNull()
    expect(screen.getByText('12.4')).toBeTruthy()
  })
})
