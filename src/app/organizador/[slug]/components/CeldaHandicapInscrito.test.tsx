// Ensayo LB Open (7-dic): editar el índice de alguien con «--» y escribir «12.0» dio «Índice inválido». La casilla
// abre vacía (nunca con «--»), con lo escrito seleccionado y sin la puntuación inteligente del iPhone.

import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CeldaHandicapInscrito } from './CeldaHandicapInscrito'
import type { UseHcpEditorReturn } from '../scoring/hooks/useHcpEditor'

function editorFalso(abierta: boolean, editValue: string): UseHcpEditorReturn {
  return {
    editingId: abierta ? 'p1' : null, campo: 'inscrito', editValue, setEditValue: vi.fn(), startEdit: vi.fn(),
    cancel: vi.fn(), save: vi.fn(async () => {}), salir: vi.fn(), guardando: new Set<string>(),
  }
}

describe('CeldaHandicapInscrito', () => {
  it('sin dato muestra «--» y al tocarla abre el editor con lo inscrito (null), no con la marca', () => {
    const editor = editorFalso(false, '')
    render(<CeldaHandicapInscrito playerId="p1" nombre="Ana" inscrito={null} editor={editor} hcpCalcMode="whs" falta />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar índice de Ana: --' }))
    expect(editor.startEdit).toHaveBeenCalledWith('p1', null)
  })

  it('abierta: vacía con un ejemplo, sin autocorrección, y lo escrito queda seleccionado al enfocar', () => {
    const { unmount } = render(<CeldaHandicapInscrito playerId="p1" nombre="Ana" inscrito={null} editor={editorFalso(true, '')} hcpCalcMode="whs" />)
    const vacia = screen.getByRole('textbox', { name: 'Índice de inscripción' }) as HTMLInputElement
    expect(vacia.value).toBe('')
    expect(vacia.placeholder).not.toBe('')
    expect(vacia.getAttribute('autocorrect')).toBe('off')
    expect(vacia.getAttribute('autocapitalize')).toBe('off')
    expect(vacia.getAttribute('spellcheck')).toBe('false')
    unmount()

    render(<CeldaHandicapInscrito playerId="p1" nombre="Ana" inscrito={12.4} editor={editorFalso(true, '12.4')} hcpCalcMode="whs" />)
    const llena = screen.getByRole('textbox', { name: 'Índice de inscripción' }) as HTMLInputElement
    llena.setSelectionRange(0, 0)
    fireEvent.focus(llena)
    expect([llena.selectionStart, llena.selectionEnd]).toEqual([0, 4])
  })
})
