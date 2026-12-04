// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { HoraDelGrupoCampo } from './HoraDelGrupoCampo'

const campo = () => screen.getByLabelText('Hora de salida de Match 3') as HTMLInputElement
const montar = (onGuardar = vi.fn(async () => true), guardada = '08:20') => {
  render(<HoraDelGrupoCampo grupoId="g3" nombre="Match 3" guardada={guardada} onGuardar={onGuardar} />)
  return onGuardar
}
const escribir = (v: string) => { fireEvent.change(campo(), { target: { value: v } }); fireEvent.blur(campo()) }

describe('HoraDelGrupoCampo', () => {
  it('guarda la hora nueva al salir del campo', async () => {
    const onGuardar = montar()
    escribir('08:30')
    await waitFor(() => expect(onGuardar).toHaveBeenCalledWith('g3', '08:30'))
    expect(campo().value).toBe('08:30')
  })

  it('sin cambio no guarda', () => {
    const onGuardar = montar()
    fireEvent.blur(campo())
    expect(onGuardar).not.toHaveBeenCalled()
  })

  it('una hora a medio escribir (vacía) no borra la guardada: no guarda y vuelve a mostrarla', () => {
    const onGuardar = montar()
    escribir('')
    expect(onGuardar).not.toHaveBeenCalled()
    expect(campo().value).toBe('08:20')
  })

  it('si no se guardó, el campo vuelve a la hora que quedó en la base', async () => {
    const onGuardar = montar(vi.fn(async () => false))
    escribir('09:00')
    await waitFor(() => expect(onGuardar).toHaveBeenCalled())
    await waitFor(() => expect(campo().value).toBe('08:20'))
  })
})
