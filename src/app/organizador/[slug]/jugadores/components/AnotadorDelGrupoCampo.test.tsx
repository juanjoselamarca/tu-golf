// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AnotadorDelGrupoCampo } from './AnotadorDelGrupoCampo'
import { COPY_SIN_ANOTADOR } from '@/lib/data/tournaments/anotador-antes-de-iniciar'

const candidatos = [{ userId: 'u-a', nombre: 'Ana', grupo: null }, { userId: 'u-c', nombre: 'Cata', grupo: 'Match 3' }]
const props = (over: Partial<Parameters<typeof AnotadorDelGrupoCampo>[0]> = {}) => ({
  grupoId: 'g4', nombre: 'Match 4', anotadorUserId: null, candidatos, nombreDelElegido: null,
  guardando: false, enEspera: false, onElegir: vi.fn(), ...over,
})
const select = () => screen.getByLabelText('Quién anota Match 4') as HTMLSelectElement

describe('AnotadorDelGrupoCampo', () => {
  it('sin anotador lo dice, y ofrece a los de la salida con su grupo', () => {
    render(<AnotadorDelGrupoCampo {...props()} />)
    expect([...select().options].map((o) => o.text)).toEqual([COPY_SIN_ANOTADOR, 'Ana', 'Cata · Match 3'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('elegir y quitar avisan con el grupo', () => {
    const p = props()
    render(<AnotadorDelGrupoCampo {...p} />)
    fireEvent.change(select(), { target: { value: 'u-c' } })
    expect(p.onElegir).toHaveBeenLastCalledWith('g4', 'u-c')
    fireEvent.change(select(), { target: { value: '' } })
    expect(p.onElegir).toHaveBeenLastCalledWith('g4', null)
  })

  it('el anotador guardado que ya no sale con el grupo se muestra con su nombre y pide elegir otro', () => {
    render(<AnotadorDelGrupoCampo {...props({ anotadorUserId: 'u-z', nombreDelElegido: 'Zoe' })} />)
    expect(select().selectedOptions[0].text).toBe('Zoe · no sale con este grupo')
    expect(screen.getByRole('alert').textContent).toBe('Elige a alguien de esta salida para poder iniciar.')
  })

  it('mientras otro grupo se guarda, espera', () => {
    render(<AnotadorDelGrupoCampo {...props({ enEspera: true })} />)
    expect(select().disabled).toBe(true)
  })
})
