// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HandicapDeParejaCampo } from './HandicapDeParejaCampo'

const campo = () => screen.getByLabelText('Hándicap de Los Pérez (18 hoyos)') as HTMLInputElement
describe('HandicapDeParejaCampo en una copa de 9 hoyos del LB Open (excepción Juanjo 8-dic)', () => {
  it('rotula los 9 hoyos y el tope es 18: 19 avisa, 18 se guarda tal cual', () => {
    const p = props({ pareja: { calculado: 6, comite: null, hoyos: 9, hoyoInicio: 1 } })
    render(<HandicapDeParejaCampo {...p} />)
    const caja = screen.getByLabelText('Hándicap de Los Pérez (9 hoyos)') as HTMLInputElement
    expect(screen.getByText('HCP pareja · Front 9')).toBeTruthy()
    expect(caja.value).toBe('6')
    fireEvent.change(caja, { target: { value: '19' } })
    fireEvent.blur(caja)
    expect(screen.getByRole('alert').textContent).toBe('Va de 0 a 18, sin decimales. Queda 6.')
    expect(p.guardar).not.toHaveBeenCalled()
    fireEvent.change(caja, { target: { value: '18' } })
    fireEvent.blur(caja)
    expect(p.guardar).toHaveBeenCalledWith('g1', 18)
  })

  it('sin hoyo de salida no nombra un nueve, pero sí dice que el número es de 9 hoyos', () => {
    render(<HandicapDeParejaCampo {...props({ pareja: { calculado: 6, comite: null, hoyos: 9, hoyoInicio: null } })} />)
    expect(screen.getByText('HCP pareja · 9 hoyos')).toBeTruthy()
    expect(screen.queryByText(/Front 9|Back 9/)).toBeNull()
  })

  it('en 18 hoyos no hay aclaración', () => {
    render(<HandicapDeParejaCampo {...props()} />)
    expect(screen.getByText('HCP pareja')).toBeTruthy()
  })
})

const props = (over: Partial<Parameters<typeof HandicapDeParejaCampo>[0]> = {}) => ({
  grupoId: 'g1',
  nombre: 'Los Pérez',
  pareja: { calculado: 11, comite: null, hoyos: 18 as const, hoyoInicio: null },
  editable: true,
  guardar: vi.fn(async () => null),
  ...over,
})

describe('HandicapDeParejaCampo', () => {
  // DESIGN.md §4: piso 13 px y prohibido el caption de 12 px en mayúsculas con tracking. El comité escribe este número
  // en la cancha, al sol: el rótulo, la línea «Comité · calculado» y el error se leen a 13 px como mínimo (QA 6-dic).
  it('rótulo, origen y error en la escala: 13 px o más, sin mayúsculas forzadas ni tracking', async () => {
    const p = props({ pareja: { calculado: 11, comite: 9, hoyos: 18, hoyoInicio: null }, guardar: vi.fn(async () => 'No se pudo guardar') })
    render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '12' } })
    fireEvent.blur(campo())
    const error = await screen.findByRole('alert')
    for (const el of [screen.getByText('HCP pareja'), screen.getByText(/^Comité/), error]) {
      expect(parseFloat(el.style.fontSize), el.textContent ?? '').toBeGreaterThanOrEqual(13)
      expect(el.style.textTransform, el.textContent ?? '').not.toBe('uppercase')
      expect(el.style.letterSpacing, el.textContent ?? '').toBe('')
    }
  })

  it('sin número del comité muestra el calculado (18 hoyos) y no ofrece volver', () => {
    render(<HandicapDeParejaCampo {...props()} />)
    expect(campo().value).toBe('11')
    expect(screen.queryByText('Usar calculado')).toBeNull()
  })

  it('con número del comité lo muestra, dice el calculado y vuelve a él', async () => {
    const p = props({ pareja: { calculado: 11, comite: 7, hoyos: 18, hoyoInicio: null } })
    render(<HandicapDeParejaCampo {...p} />)
    expect(campo().value).toBe('7')
    expect(screen.getByText('Comité · calculado 11')).toBeTruthy()
    fireEvent.click(screen.getByText('Usar calculado'))
    await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', null))
  })

  it('escribe y al salir guarda el número; fuera de rango avisa sin guardar', async () => {
    const p = props()
    render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '37' } })
    fireEvent.blur(campo())
    // Dice qué número queda (el texto escrito sigue en el campo para corregirlo) y marca el campo inválido.
    expect(screen.getByRole('alert').textContent).toBe('Va de 0 a 36, sin decimales. Queda 11.')
    expect(campo().getAttribute('aria-invalid')).toBe('true')
    expect(p.guardar).not.toHaveBeenCalled()
    fireEvent.change(campo(), { target: { value: '8' } })
    fireEvent.blur(campo())
    await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', 8))
  })

  it('si el servidor rechaza, muestra su mensaje y vuelve al número vigente', async () => {
    const p = props({ guardar: vi.fn(async () => 'Alguien cambió el hándicap de esta pareja recién.') })
    render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '9' } })
    fireEvent.blur(campo())
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Alguien cambió/))
    expect(campo().value).toBe('11')
  })

  it('una relectura mientras el comité escribe no le borra el número', async () => {
    const p = props({ pareja: undefined })
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '3' } })
    rerender(<HandicapDeParejaCampo {...p} pareja={{ calculado: 11, comite: null, hoyos: 18, hoyoInicio: null }} />)
    expect(campo().value).toBe('3')
    fireEvent.blur(campo())
    await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', 3))
  })

  it('sin nada escrito, una relectura sí actualiza el número mostrado', () => {
    const p = props()
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    rerender(<HandicapDeParejaCampo {...p} pareja={{ calculado: 14, comite: null, hoyos: 18, hoyoInicio: null }} />)
    expect(campo().value).toBe('14')
  })

  it('borrar el número del comité vuelve a mostrar el calculado', async () => {
    const p = props({ pareja: { calculado: 12, comite: 10, hoyos: 18, hoyoInicio: null } })
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '' } })
    fireEvent.blur(campo())
    await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', null))
    rerender(<HandicapDeParejaCampo {...p} pareja={{ calculado: 12, comite: null, hoyos: 18, hoyoInicio: null }} />)
    await waitFor(() => expect(campo().value).toBe('12'))
  })

  it('escribir y tocar «Usar calculado» deja el calculado, y salir después no guarda lo escrito', async () => {
    const p = props({ pareja: { calculado: 12, comite: 10, hoyos: 18, hoyoInicio: null } })
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '15' } })
    fireEvent.click(screen.getByText('Usar calculado'))
    await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', null))
    rerender(<HandicapDeParejaCampo {...p} pareja={{ calculado: 12, comite: null, hoyos: 18, hoyoInicio: null }} />)
    await waitFor(() => expect(campo().value).toBe('12'))
    fireEvent.blur(campo())
    expect(p.guardar).toHaveBeenCalledTimes(1)
  })

  it('si el campo deja de ser editable, lo escrito se descarta y no reaparece', () => {
    const p = props()
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '14' } })
    rerender(<HandicapDeParejaCampo {...p} editable={false} />)
    expect(campo().value).toBe('11')
    rerender(<HandicapDeParejaCampo {...p} editable />)
    expect(campo().value).toBe('11')
    fireEvent.blur(campo())
    expect(p.guardar).not.toHaveBeenCalled()
  })

  it('un rechazo del servidor no queda marcado cuando el campo pasa a solo lectura', async () => {
    const p = props({ guardar: vi.fn(async () => 'Alguien cambió el hándicap de esta pareja recién.') })
    const { rerender } = render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '9' } })
    fireEvent.blur(campo())
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    rerender(<HandicapDeParejaCampo {...p} editable={false} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('salir mientras otro guardado viaja no manda un segundo', async () => {
    let soltar: (v: string | null) => void = () => {}
    const p = props({ pareja: { calculado: 12, comite: 8, hoyos: 18, hoyoInicio: null }, guardar: vi.fn(() => new Promise<string | null>((ok) => { soltar = ok })) })
    render(<HandicapDeParejaCampo {...p} />)
    fireEvent.change(campo(), { target: { value: '12' } })
    fireEvent.click(screen.getByText('Usar calculado'))
    fireEvent.blur(campo())
    expect(p.guardar).toHaveBeenCalledTimes(1)
    soltar(null)
    await waitFor(() => expect(campo().readOnly).toBe(false))
  })

  it('enfocar y salir sin escribir no guarda; «011» igual al vigente queda «11» sin error', async () => {
    const p = props()
    render(<HandicapDeParejaCampo {...p} />)
    fireEvent.focus(campo())
    fireEvent.blur(campo())
    expect(p.guardar).not.toHaveBeenCalled()
    fireEvent.change(campo(), { target: { value: '011' } })
    fireEvent.blur(campo())
    await waitFor(() => expect(campo().value).toBe('11'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('no editable (pareja ya con tarjeta): solo lectura', () => {
    render(<HandicapDeParejaCampo {...props({ editable: false, pareja: { calculado: 11, comite: 7, hoyos: 18, hoyoInicio: null } })} />)
    expect(campo().readOnly).toBe(true)
    expect(screen.queryByText('Usar calculado')).toBeNull()
  })

  // Ensayo LB Open 7-dic: el campo traía «3», el comité lo tocó, escribió «5» y quedó «35».
  describe('lo que se escribe reemplaza el número prellenado', () => {
    it('al tocarlo se selecciona todo y la tecla lo reemplaza; Enter guarda ese número', async () => {
      const user = userEvent.setup()
      const p = props({ pareja: { calculado: 3, comite: null, hoyos: 18, hoyoInicio: null } })
      render(<HandicapDeParejaCampo {...p} />)
      await user.click(campo())
      expect([campo().selectionStart, campo().selectionEnd]).toEqual([0, 1])
      await user.keyboard('5')
      expect(campo().value).toBe('5')
      await user.keyboard('{Enter}')
      await waitFor(() => expect(p.guardar).toHaveBeenCalledWith('g1', 5))
    })

    it('si el teléfono pierde la selección (cursor al final), la primera tecla igual reemplaza; la segunda suma', async () => {
      const user = userEvent.setup()
      render(<HandicapDeParejaCampo {...props({ pareja: { calculado: 3, comite: null, hoyos: 18, hoyoInicio: null } })} />)
      await user.click(campo())
      campo().setSelectionRange(1, 1)
      await user.keyboard('1')
      expect(campo().value).toBe('1')
      await user.keyboard('2')
      expect(campo().value).toBe('12')
    })

    it('al volver a entrar, reemplaza otra vez (no solo la primera vez)', async () => {
      const user = userEvent.setup()
      render(<HandicapDeParejaCampo {...props({ pareja: { calculado: 3, comite: 9, hoyos: 18, hoyoInicio: null } })} />)
      await user.click(campo())
      campo().setSelectionRange(1, 1)
      await user.keyboard('8')
      expect(campo().value).toBe('8')
      await user.click(document.body)
      await waitFor(() => expect(campo().value).toBe('9'))
      await user.click(campo())
      campo().setSelectionRange(campo().value.length, campo().value.length)
      await user.keyboard('4')
      expect(campo().value).toBe('4')
    })

    it('tras «Usar calculado» con el foco en el campo, la próxima tecla reemplaza (no «75»)', async () => {
      const user = userEvent.setup()
      const guardar = vi.fn(async () => null)
      const { rerender } = render(<HandicapDeParejaCampo {...props({ pareja: { calculado: 7, comite: 9, hoyos: 18, hoyoInicio: null }, guardar })} />)
      await user.click(campo())
      await user.keyboard('8')
      expect(campo().value).toBe('8')
      await user.click(screen.getByRole('button', { name: 'Usar calculado' }))
      await waitFor(() => expect(guardar).toHaveBeenCalledWith('g1', null))
      rerender(<HandicapDeParejaCampo {...props({ pareja: { calculado: 7, comite: null, hoyos: 18, hoyoInicio: null }, guardar })} />)
      expect(document.activeElement).toBe(campo())
      expect(campo().value).toBe('7')
      campo().setSelectionRange(1, 1)
      await user.keyboard('5')
      expect(campo().value).toBe('5')
    })

    it('de solo lectura no selecciona ni cambia', async () => {
      const user = userEvent.setup()
      render(<HandicapDeParejaCampo {...props({ editable: false, pareja: { calculado: 3, comite: null, hoyos: 18, hoyoInicio: null } })} />)
      await user.click(campo())
      await user.keyboard('5')
      expect(campo().value).toBe('3')
    })
  })
})
