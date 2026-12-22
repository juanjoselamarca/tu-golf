// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AnotadorDelGrupoCampo } from './AnotadorDelGrupoCampo'
import { COPY_OTRO_USUARIO, COPY_SIN_ANOTADOR } from '@/lib/data/tournaments/anotador-antes-de-iniciar'

let resultados: Array<{ id: string; name: string; email: string; indice: null }> = []
vi.mock('../hooks/useProfileSearch', () => ({
  useProfileSearch: () => ({
    search: 'rodr', setSearch: vi.fn(), results: resultados, searching: false, failed: false,
    showResults: true, setShowResults: vi.fn(),
  }),
}))

const candidatos = [{ userId: 'u-a', nombre: 'Ana', grupo: null }, { userId: 'u-c', nombre: 'Cata', grupo: 'Match 3' }]
const props = (over: Partial<Parameters<typeof AnotadorDelGrupoCampo>[0]> = {}) => ({
  grupoId: 'g4', nombre: 'Match 4', anotadorUserId: null, candidatos, nombreDelElegido: null,
  guardando: false, enEspera: false, onElegir: vi.fn(), ...over,
})
const select = () => screen.getByLabelText('Quién anota Match 4') as HTMLSelectElement

describe('AnotadorDelGrupoCampo', () => {
  it('«Otro usuario de Golfers+…» abre el buscador sin guardar nada; elegir asigna esa cuenta', () => {
    resultados = [
      { id: 'u-padre', name: 'Rodrigo Ossandón', email: 'r@x.cl', indice: null },
      { id: 'u-d', name: 'Rodrigo Díaz', email: 'd@x.cl', indice: null },
    ]
    const onElegirOtro = vi.fn()
    const p = props({ onElegirOtro, motivoParaNoElegir: (_g: string, p: { id: string }) => (p.id === 'u-d' ? 'Juega en otra salida' : null) })
    render(<AnotadorDelGrupoCampo {...p} />)
    expect([...select().options].map((o) => o.text).at(-1)).toBe(COPY_OTRO_USUARIO)
    fireEvent.change(select(), { target: { value: '__otro__' } })
    expect(p.onElegir).not.toHaveBeenCalled()
    expect(screen.getByTestId('buscador-de-anotador')).toBeTruthy()
    expect(screen.getByText('Juega en otra salida')).toBeTruthy()
    const elegir = screen.getAllByRole('button', { name: 'Elegir' })
    expect(elegir).toHaveLength(1)
    fireEvent.click(elegir[0])
    expect(onElegirOtro).toHaveBeenCalledWith('g4', { id: 'u-padre', name: 'Rodrigo Ossandón' })
    expect(screen.queryByTestId('buscador-de-anotador')).toBeNull()
  })

  it('el anotador que no juega se muestra con su nombre, sin aviso de «no sale con este grupo»', () => {
    render(<AnotadorDelGrupoCampo {...props({ anotadorUserId: 'u-padre', nombreDelElegido: 'Rodrigo Ossandón', anotadorNoJuega: true, onElegirOtro: vi.fn() })} />)
    expect(select().selectedOptions[0].text).toBe('Rodrigo Ossandón')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sin onElegirOtro no se ofrece el buscador', () => {
    render(<AnotadorDelGrupoCampo {...props()} />)
    expect([...select().options].map((o) => o.text)).not.toContain(COPY_OTRO_USUARIO)
  })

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

  // DESIGN.md §4: piso 13 px. El comité elige al anotador en la cancha, al sol (QA 7-dic: iban en 12 px).
  it('el rótulo «Anota» y el aviso van a 13 px o más', () => {
    render(<AnotadorDelGrupoCampo {...props({ anotadorUserId: 'u-z', nombreDelElegido: 'Zoe' })} />)
    const rotulo = select().closest('label') as HTMLElement
    for (const el of [rotulo, screen.getByRole('alert')]) {
      expect(parseFloat(el.style.fontSize), el.textContent ?? '').toBeGreaterThanOrEqual(13)
    }
  })

  it('mientras otro grupo se guarda, espera', () => {
    render(<AnotadorDelGrupoCampo {...props({ enEspera: true })} />)
    expect(select().disabled).toBe(true)
  })
})
