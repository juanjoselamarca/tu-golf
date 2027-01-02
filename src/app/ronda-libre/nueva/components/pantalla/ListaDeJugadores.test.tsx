import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect } from 'react'
import type { ModoJuego } from '@/golf/core/rules'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import type { SearchResult } from '../../hooks/usePlayerSearch'
import type { SugerenciaDeJugador } from '../../hooks/sugerencias-de-jugador'

const busqueda = vi.hoisted(() => ({ resultados: [] as SearchResult[] }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('../../hooks/usePlayerSearch', () => ({
  usePlayerSearch: (texto: string) => ({
    results: texto.trim().length >= 2 ? busqueda.resultados : [], searching: false, open: false, dismiss: vi.fn(),
    containerRef: { current: null },
  }),
}))

import { ID_DEL_CREADOR, useFormularioDeRonda } from '../../hooks/useFormularioDeRonda'
import { sinHcpPorTee } from '@/golf/ronda-libre/neto-sin-tee'
import { ListaDeJugadores } from './ListaDeJugadores'

const TEES: CourseTee[] = [
  { nombre: 'Azul', color: 'azul' } as unknown as CourseTee,
  { nombre: 'Blanco', color: 'blanco' } as unknown as CourseTee,
]

const RECORDADA: SugerenciaDeJugador = {
  clave: 'carla', nombre: 'Carla Soto', indice: 18.2, tee: 'Blanco', perfilId: null, genero: 'F', origen: 'reciente',
}

let ultimoForm: ReturnType<typeof useFormularioDeRonda> | null = null

/** La lista con el hook real del formulario, como la arma la página. */
function Lista({ modo = 'neto', holes = 18, indiceDelCreador = 12.4, tees = TEES, rojoSinLeer, reintentar = vi.fn(), sinHcp = j => sinHcpPorTee(tees, j), hcpVisibleDe = (i: number | null | undefined) => (i == null ? null : Math.round(i)) }: {
  modo?: ModoJuego; holes?: number; indiceDelCreador?: number; tees?: CourseTee[]; rojoSinLeer?: true; reintentar?: () => void
  sinHcp?: (j: { tees: string | null; genero: string | null }) => boolean
  hcpVisibleDe?: (i: number | null | undefined, t: string | null | undefined) => number | null
}) {
  const form = useFormularioDeRonda()
  // En un efecto, no en el render: el test lee el último estado ya confirmado.
  useEffect(() => { ultimoForm = form })
  return (
    <ListaDeJugadores
      modo={modo}
      holes={holes}
      formato={form.formato}
      esFormatoDeEquipo={form.esFormatoDeEquipo}
      tees={tees}
      setup={{ rojoSinLeer, releyendo: false, reintentar }}
      teeGlobal="Azul"
      creador={{ id: 'yo', nombre: 'Ana Pérez', indice: indiceDelCreador, genero: 'F' }}
      rivales={form.rivales}
      equipos={form.equipos}
      ocultarRivales={false}
      recordados={[RECORDADA]}
      hcpManualDe={form.hcpManualDe}
      onHcpManual={form.ponerHcpManual}
      hcpVisibleDe={hcpVisibleDe}
      sinHcp={sinHcp}
      datosParaMostrar={() => ({ slope: 130, courseRating: 72.1, par: 72 })}
      onIndiceCreador={vi.fn()}
      onTeeGlobal={vi.fn()}
      onAgregarRival={base => form.agregarRival(base)}
      onCampoRival={form.actualizarRival}
      onQuitarRival={form.quitarRival}
    />
  )
}

it('en una carta que solo publica el Rojo de damas, al varón sin índice no se le pide: «—»', () => {
  render(<Lista tees={[{ nombre: 'Rojo' } as CourseTee]} />)
  act(() => { ultimoForm?.agregarRival({ nombre: 'Nico', genero: 'M', profileId: 'p1', tees: 'blanco' }) })
  expect(screen.getByRole('button', { name: 'HCP de Nico: sin dato. Editar' }).textContent).toBe('—')
  expect(screen.queryByText('Índice')).toBeNull()
  act(() => { ultimoForm?.agregarRival({ nombre: 'Pía', genero: 'F', profileId: 'p2', tees: 'rojo' }) })
  expect(screen.getByRole('button', { name: 'Agregar el índice de Pía' }).textContent).toBe('Índice')
})

it('si todavía no se sabe (la ficha de varones no se pudo leer), se le pide como a cualquiera: lo decide `nueva.sinHcp`', () => {
  render(<Lista tees={[{ nombre: 'Rojo' } as CourseTee]} sinHcp={() => false} />)
  act(() => { ultimoForm?.agregarRival({ nombre: 'Nico', genero: 'M', profileId: 'p1', tees: 'blanco' }) })
  expect(screen.getByRole('button', { name: 'Agregar el índice de Nico' }).textContent).toBe('Índice')
})

const campo = (n: number) => screen.getByLabelText(`Nombre del jugador ${n}`) as HTMLInputElement

beforeEach(() => { busqueda.resultados = [] })
afterEach(() => { cleanup(); ultimoForm = null })

describe('ListaDeJugadores', () => {
  describe('el Rojo es solo de damas', () => {
    const CON_ROJO = [...TEES, { nombre: 'Rojo', color: 'rojo', genero: 'F', deOtraCarta: true } as unknown as CourseTee]
    const abrirLaDePedro = (genero: string | null) => {
      act(() => ultimoForm!.agregarRival({ nombre: 'Pedro', handicap: 9, tees: 'azul', genero }))
      fireEvent.click(screen.getByRole('button', { name: /^HCP de Pedro/ }))
      return within(screen.getByRole('group', { name: 'Tee de salida' })).getAllByRole('button').map(b => b.textContent)
    }

    it.each([['M', 2], ['F', 3], [null, 3]])('género %s: %i tees para elegir', (genero, cuantos) => {
      render(<Lista tees={CON_ROJO} />)
      expect(abrirLaDePedro(genero)).toHaveLength(cuantos)
    })

    it('con solo el Rojo, a un varón no se le pide un tee que no hay: se le avisa y nada frena', () => {
      const SOLO_ROJO = [{ nombre: 'Rojo', genero: 'F' } as unknown as CourseTee]
      render(<Lista tees={SOLO_ROJO} />)
      act(() => ultimoForm!.agregarRival({ nombre: 'Pedro', handicap: 9, tees: 'blanco', genero: 'M' }))
      expect(screen.queryByText('Blanco')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /^HCP de Pedro/ }))
      expect(screen.queryByRole('group', { name: 'Tee de salida' })).toBeNull()
      expect(screen.queryByText(/sin él no se crea/)).toBeNull()
      expect(screen.getByRole('note').textContent).toContain('Datos parciales')
    })

    it('si no cargó, una dama ve la fila y puede reintentar; un varón no', () => {
      const reintentar = vi.fn()
      render(<Lista rojoSinLeer reintentar={reintentar} />)
      fireEvent.click(screen.getByRole('button', { name: /^HCP de Ana/ }))
      expect(screen.getByText('Rojo no cargó')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(reintentar).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
      abrirLaDePedro('M')
      expect(screen.queryByText('Rojo no cargó')).toBeNull()
    })
  })

  it('el creador va primero, con «(tú)» y su HCP; abajo el campo «Jugador 2» listo para escribir', () => {
    render(<Lista />)
    expect(screen.getByText('(tú)')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^HCP de Ana Pérez: 12\. Editar$/ })).toBeTruthy()
    expect(campo(2).placeholder).toBe('Jugador 2')
  })

  it('el primer carácter suma al jugador y el campo no pierde el foco; aparece «Jugador 3»', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'P' } })
    expect(ultimoForm?.rivales).toHaveLength(1)
    expect(document.activeElement).toBe(campo(2))
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    expect(campo(2).value).toBe('Pedro')
    expect(campo(3).placeholder).toBe('Jugador 3')
  })

  it('borrar el nombre y salir del campo quita al jugador', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    fireEvent.change(campo(2), { target: { value: '' } })
    fireEvent.blur(campo(2))
    expect(ultimoForm?.rivales).toHaveLength(0)
  })

  it('con teclado: ↓ marca la sugerencia sin sacar el foco del campo y Enter la elige', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.focus(campo(2))
    fireEvent.keyDown(campo(2), { key: 'ArrowDown' })
    const opcion = screen.getByRole('option', { name: /Carla Soto/ })
    expect(campo(2).getAttribute('aria-activedescendant')).toBe(opcion.id)
    expect(opcion.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(campo(2), { key: 'Enter' })
    expect(ultimoForm?.rivales[0]).toMatchObject({ nombre: 'Carla Soto', handicap: 18.2, tees: 'Blanco' })
  })

  it('Esc cierra las sugerencias y seguir escribiendo las vuelve a abrir', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.focus(campo(2))
    expect(screen.queryByRole('option', { name: /Carla Soto/ })).toBeTruthy()
    fireEvent.keyDown(campo(2), { key: 'Escape' })
    expect(screen.queryByRole('option', { name: /Carla Soto/ })).toBeNull()
    fireEvent.change(campo(2), { target: { value: 'Ca' } })
    expect(screen.queryByRole('option', { name: /Carla Soto/ })).toBeTruthy()
  })

  it('con el campo vacío y enfocado se ofrecen los recordados; elegir uno trae su índice y su tee', () => {
    render(<Lista />)
    fireEvent.focus(campo(2))
    const opcion = screen.getByRole('option', { name: /Carla Soto/ })
    expect(opcion.textContent).toContain('Índice 18.2')
    fireEvent.click(opcion)
    const [r] = ultimoForm?.rivales ?? []
    expect(r).toMatchObject({ nombre: 'Carla Soto', handicap: 18.2, tees: 'Blanco', tipo: 'invitado' })
  })

  it('una cuenta elegida queda vinculada: «Cuenta Golfers+» y tipo cuenta; cambiarle el nombre la desvincula', () => {
    busqueda.resultados = [{ id: 'p9', name: 'Pedro Lagos', indice: 9.1, genero: 'M' }]
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pe' } })
    fireEvent.click(screen.getByRole('option', { name: /Pedro Lagos/ }))
    expect(ultimoForm?.rivales[0]).toMatchObject({ nombre: 'Pedro Lagos', profileId: 'p9', tipo: 'cuenta', handicap: 9.1 })
    expect(screen.getByText('Cuenta Golfers+')).toBeTruthy()
    fireEvent.change(campo(2), { target: { value: 'Pedro L' } })
    expect(ultimoForm?.rivales[0]).toMatchObject({ profileId: null, tipo: 'invitado' })
  })

  it('un invitado escrito igual que una cuenta: «¿Es X?» lo vincula; «No» lo deja como invitado', () => {
    busqueda.resultados = [{ id: 'p9', name: 'Pedro Lagos', indice: 9.1, genero: 'M' }]
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro Lagos' } })
    fireEvent.blur(campo(2))
    expect(screen.getByText('¿Es Pedro Lagos?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    expect(screen.queryByText('¿Es Pedro Lagos?')).toBeNull()
    expect(ultimoForm?.rivales[0].profileId).toBeNull()

    cleanup()
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'pedro lagos' } })
    fireEvent.blur(campo(2))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, es él' }))
    expect(ultimoForm?.rivales[0]).toMatchObject({ nombre: 'Pedro Lagos', profileId: 'p9', tipo: 'cuenta' })
  })

  it('un invitado sin índice en neto: el cuadro pide el índice', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    expect(screen.getByRole('button', { name: 'Agregar el índice de Pedro' })).toBeTruthy()
  })

  it('el lápiz abre la hoja; «HCP a mano» guarda un entero solo para esta ronda y el cuadro lo muestra', () => {
    render(<Lista />)
    fireEvent.click(screen.getByRole('button', { name: /^HCP de Ana Pérez/ }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Ana Pérez' })
    expect(hoja.textContent).toContain('12.4 × 130 ÷ 113 + (72.1 − 72)')
    expect(hoja.textContent).toContain('Fórmula del WHS.')
    fireEvent.click(within(hoja).getByRole('button', { name: 'HCP a mano' }))
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '15' } })
    expect(ultimoForm?.hcpManualDe(ID_DEL_CREADOR)).toBe(15)
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '15.5' } })
    expect(hoja.textContent).toContain('El HCP es un número entero, sin decimales.')
    expect(ultimoForm?.hcpManualDe(ID_DEL_CREADOR)).toBeNull()
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '15' } })
    // Volver al índice borra el HCP a mano.
    fireEvent.click(within(hoja).getByRole('button', { name: 'Tu índice' }))
    expect(ultimoForm?.hcpManualDe(ID_DEL_CREADOR)).toBeNull()
    // Volver a «HCP a mano»: el campo sigue diciendo 15 y la ronda vuelve a jugar con 15, no con el HCP del motor.
    fireEvent.click(within(hoja).getByRole('button', { name: 'HCP a mano' }))
    expect((within(hoja).getByLabelText('HCP en esta ronda') as HTMLInputElement).value).toBe('15')
    expect(ultimoForm?.hcpManualDe(ID_DEL_CREADOR)).toBe(15)
  })

  it('en 9 hoyos la hoja dice que el HCP es a 18 y que se recibe cerca de la mitad', () => {
    render(<Lista holes={9} />)
    fireEvent.click(screen.getByRole('button', { name: /^HCP de Ana Pérez/ }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Ana Pérez' })
    expect(within(hoja).getByText('HCP a 18 hoyos')).toBeTruthy()
    expect(hoja.textContent).toContain('En 9 hoyos recibes cerca de la mitad.')
    fireEvent.click(within(hoja).getByRole('button', { name: 'HCP a mano' }))
    expect(within(hoja).getByLabelText('HCP a 18 hoyos')).toBeTruthy()
  })

  it('«Listo» no cierra con un HCP a mano mal escrito: espera a que se corrija', () => {
    render(<Lista />)
    fireEvent.click(screen.getByRole('button', { name: /^HCP de Ana Pérez/ }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Ana Pérez' })
    fireEvent.click(within(hoja).getByRole('button', { name: 'HCP a mano' }))
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '12.5' } })
    expect((screen.getByRole('button', { name: 'Listo' }) as HTMLButtonElement).disabled).toBe(true)
    // Tampoco Escape ni el telón: la hoja sigue abierta con el aviso.
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('bottom-sheet-fondo'))
    expect(screen.getByRole('dialog', { name: 'Datos de Ana Pérez' })).toBeTruthy()
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '12' } })
    expect((screen.getByRole('button', { name: 'Listo' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('«Quitar» sale de la hoja aunque el HCP a mano esté mal escrito', () => {
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar el índice de Pedro' }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Pedro' })
    fireEvent.click(within(hoja).getByRole('button', { name: 'HCP a mano' }))
    fireEvent.change(within(hoja).getByLabelText('HCP en esta ronda'), { target: { value: '12.5' } })
    fireEvent.click(within(hoja).getByRole('button', { name: /^Quitar/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ultimoForm?.rivales).toHaveLength(0)
  })

  it('«Sí, es él» con una cuenta sin índice no borra el índice ya escrito', () => {
    busqueda.resultados = [{ id: 'p9', name: 'Pedro Lagos', indice: null, genero: 'M' }]
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'pedro lagos' } })
    act(() => { ultimoForm?.actualizarRival(0, 'handicap', 14.2) })
    fireEvent.blur(campo(2))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, es él' }))
    expect(ultimoForm?.rivales[0]).toMatchObject({ profileId: 'p9', tipo: 'cuenta', handicap: 14.2 })
  })

  it('elegir otra persona de la lista no hereda el HCP a mano, el índice, el tee ni el teléfono de quien estaba en la fila', () => {
    busqueda.resultados = [{ id: 'p7', name: 'Juan Soto', indice: null, genero: 'M' }]
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    act(() => {
      ultimoForm?.actualizarRival(0, 'handicap', 14.2)
      ultimoForm?.ponerHcpManual(ultimoForm.rivales[0].id, 9)
      ultimoForm?.actualizarRival(0, 'tees', 'Blanco')
      ultimoForm?.actualizarRival(0, 'telefono', '+56911112222')
    })
    fireEvent.change(campo(2), { target: { value: 'Ju' } })
    fireEvent.click(screen.getByRole('option', { name: /Juan Soto/ }))
    expect(ultimoForm?.rivales[0]).toMatchObject({ nombre: 'Juan Soto', profileId: 'p7', handicap: null, tees: null, telefono: '' })
    expect(ultimoForm?.hcpManualDe(ultimoForm.rivales[0].id)).toBeNull()
  })

  it('«Sí, es él» con una cuenta de varón le saca el rojo que la fila había heredado: no existe Rojo de varones', () => {
    busqueda.resultados = [{ id: 'p9', name: 'Pedro Lagos', indice: 9.1, genero: 'M' }]
    render(<Lista />)
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'pedro lagos' } })
    act(() => { ultimoForm?.actualizarRival(0, 'tees', 'Rojo') })
    fireEvent.blur(campo(2))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, es él' }))
    expect(ultimoForm?.rivales[0]).toMatchObject({ profileId: 'p9', genero: 'M', tees: null })
  })

  it('con un índice plus, la fórmula lo escribe como lo que es en la cuenta: (−2.0)', () => {
    render(<Lista indiceDelCreador={-2} />)
    fireEvent.click(screen.getByRole('button', { name: /^HCP de Ana Pérez/ }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Ana Pérez' })
    expect(hoja.textContent).toContain('(−2.0) × 130 ÷ 113 + (72.1 − 72)')
  })

  it('gross: sin tee ni HCP en las filas; el lápiz del rival abre su teléfono y «Quitar»', () => {
    render(<Lista modo="gross" />)
    expect(screen.queryByRole('button', { name: /^HCP de/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Tee de/ })).toBeNull()
    campo(2).focus()
    fireEvent.change(campo(2), { target: { value: 'Pedro' } })
    fireEvent.blur(campo(2))
    fireEvent.click(screen.getByRole('button', { name: 'Editar a Pedro' }))
    const hoja = screen.getByRole('dialog', { name: 'Datos de Pedro' })
    expect(within(hoja).queryByText('HCP en esta ronda')).toBeNull()
    fireEvent.change(within(hoja).getByLabelText('Teléfono (opcional)'), { target: { value: '+56911112222' } })
    expect(ultimoForm?.rivales[0].telefono).toBe('+56911112222')
    act(() => { fireEvent.click(within(hoja).getByRole('button', { name: /^Quitar a Pedro/ })) })
    expect(ultimoForm?.rivales).toHaveLength(0)
  })
})
