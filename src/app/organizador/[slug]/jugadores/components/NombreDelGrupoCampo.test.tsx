// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { NombreDelGrupoCampo } from './NombreDelGrupoCampo'

describe('NombreDelGrupoCampo', () => {
  it('tocar el nombre lo abre para escribir; Enter guarda el nombre recortado', async () => {
    const onGuardar = vi.fn(async () => true)
    render(<NombreDelGrupoCampo grupoId="g1" nombre="Equipo 3" onGuardar={onGuardar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' }))
    const campo = screen.getByRole('textbox', { name: 'Nombre de Equipo 3' })
    expect(document.activeElement).toBe(campo)
    fireEvent.change(campo, { target: { value: '  Lamarca   Hijo ' } })
    fireEvent.keyDown(campo, { key: 'Enter' })
    await waitFor(() => expect(onGuardar).toHaveBeenCalledWith('g1', 'Lamarca Hijo'))
  })

  it('vacío o igual no guarda; Escape vuelve al nombre', async () => {
    const onGuardar = vi.fn(async () => true)
    render(<NombreDelGrupoCampo grupoId="g1" nombre="Equipo 3" onGuardar={onGuardar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '   ' } })
    fireEvent.blur(screen.getByRole('textbox'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Otro' } })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' })).toBeTruthy()
    expect(onGuardar).not.toHaveBeenCalled()
  })

  it('Escape no guarda aunque el navegador dispare blur al sacar el campo', async () => {
    const onGuardar = vi.fn(async () => true)
    render(<NombreDelGrupoCampo grupoId="g1" nombre="Equipo 3" onGuardar={onGuardar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' }))
    const campo = screen.getByRole('textbox')
    fireEvent.change(campo, { target: { value: 'Otro' } })
    // En el mismo lote: el blur llega con el campo aún montado y lo tipeado en el closure (sin el ref, guardaría).
    act(() => { fireEvent.keyDown(campo, { key: 'Escape' }); fireEvent.blur(campo) })
    await new Promise((r) => setTimeout(r, 0))
    expect(onGuardar).not.toHaveBeenCalled()
  })

  it('el campo no deja pasar de 30 caracteres', () => {
    render(<NombreDelGrupoCampo grupoId="g1" nombre="Equipo 3" onGuardar={vi.fn(async () => true)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nombre de Equipo 3' }))
    expect(screen.getByRole('textbox').getAttribute('maxlength')).toBe('30')
  })
})
