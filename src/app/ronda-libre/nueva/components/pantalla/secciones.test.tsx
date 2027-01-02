import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ID_DEL_CREADOR, type RivalDelCreador } from '../../hooks/useFormularioDeRonda'
import { LineaDeFecha } from './LineaDeFecha'
import { ArreglarEquipos } from './ArreglarEquipos'
import { SeccionEquipos } from './SeccionEquipos'
import { SeccionHoyos } from './SeccionHoyos'
import { SeccionJuego } from './SeccionJuego'

afterEach(() => { cleanup(); vi.useRealTimers() })

const rival = (id: string, nombre: string): RivalDelCreador =>
  ({ id, tipo: 'invitado', nombre, telefono: '', handicap: null, tees: null, profileId: null })

describe('SeccionJuego', () => {
  const pintar = (extra: { puedeTimba?: boolean; puedeSkins?: boolean; onFormato?: (f: string) => void; onTimba?: () => void } = {}) =>
    render(
      <SeccionJuego
        formato="stroke_play" juego={null} onFormato={extra.onFormato ?? vi.fn()} modo="gross" holes={18}
        timba={{ puedeElegir: extra.puedeTimba ?? false, actual: null, onElegir: extra.onTimba ?? vi.fn(), onTimba: vi.fn() }}
        skins={{ puedeElegir: extra.puedeSkins ?? false, actual: null, onElegir: vi.fn(), onSkins: vi.fn() }}
      />,
    )

  it('a la vista: stroke play, match play, scramble y «Más»; «Más» abre los 5 en la misma pantalla y «Menos juegos» los cierra', () => {
    pintar()
    expect(screen.getByRole('button', { name: /^Stroke Play/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: /^Stableford/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Más/ }))
    for (const n of [/^Stableford/, /^Best Ball/, /^Foursome/, /^Timba libre/, /^Skins/]) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Menos juegos' }))
    expect(screen.queryByRole('button', { name: /^Stableford/ })).toBeNull()
  })

  it('Timba y Skins sin permiso: «Próximamente», aria-disabled y tocarlos explica el juego sin elegirlo', () => {
    const onTimba = vi.fn()
    pintar({ onTimba })
    fireEvent.click(screen.getByRole('button', { name: /^Más/ }))
    const timba = screen.getByRole('button', { name: /^Timba libre/ })
    expect(timba.getAttribute('aria-disabled')).toBe('true')
    expect(timba.textContent).toContain('Próximamente')
    fireEvent.click(timba)
    expect(onTimba).not.toHaveBeenCalled()
    const banner = screen.getByRole('dialog', { name: 'Timba libre' })
    expect(banner.textContent).toContain('Próximamente')
    fireEvent.click(within(banner).getByRole('button', { name: 'Cerrar' }))
    const skins = screen.getByRole('button', { name: /^Skins/ })
    expect(skins.getAttribute('style')).toBe(timba.getAttribute('style'))
    fireEvent.click(skins)
    expect(screen.getByRole('dialog', { name: 'Skins' }).textContent).toContain('Si empatan, nadie lo gana')
  })

  it('con permiso: Timba se elige y no dice «Próximamente»', () => {
    const onTimba = vi.fn()
    pintar({ puedeTimba: true, onTimba })
    fireEvent.click(screen.getByRole('button', { name: /^Más/ }))
    const timba = screen.getByRole('button', { name: /^Timba libre/ })
    expect(timba.getAttribute('aria-disabled')).toBeNull()
    expect(timba.textContent).not.toContain('Próximamente')
    fireEvent.click(timba)
    expect(onTimba).toHaveBeenCalledOnce()
  })

  it('un formato de «Más» elegido nunca queda escondido: el cuarto botón lo nombra', () => {
    render(
      <SeccionJuego
        formato="stableford" juego={null} onFormato={vi.fn()} modo="neto" holes={18}
        timba={{ puedeElegir: false, actual: null, onElegir: vi.fn(), onTimba: vi.fn() }}
        skins={{ puedeElegir: false, actual: null, onElegir: vi.fn(), onSkins: vi.fn() }}
      />,
    )
    // Abre con «Más» desplegado (lo elegido está ahí) y con «Menos juegos» lo nombra el cuarto botón.
    fireEvent.click(screen.getByRole('button', { name: 'Menos juegos' }))
    const cuarto = screen.getByRole('button', { name: /^Stableford/ })
    expect(cuarto.getAttribute('aria-pressed')).toBe('true')
    expect(cuarto.textContent).toContain('Más juegos')
  })
})

describe('SeccionHoyos', () => {
  const base = {
    esMultiRecorrido: false, loops: [], recorridosElegidos: [], onElegirRecorridos: vi.fn(),
    onElegirHoyos: vi.fn(), mitad: 'front' as const, onElegirMitad: vi.fn(), holes: 18, hoyoInicio: 1,
  }

  it('18 hoyos: sin vuelta y con la línea de salida simultánea, que abre la grilla de 18', () => {
    const onElegirHoyoDeSalida = vi.fn()
    render(<SeccionHoyos {...base} hoyosElegidos={18} onElegirHoyoDeSalida={onElegirHoyoDeSalida} />)
    expect(screen.queryByRole('button', { name: /^1ª vuelta/ })).toBeNull()
    expect(screen.getByText('Empiezan en el hoyo 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el hoyo de salida (salida simultánea)' }))
    const grilla = screen.getByRole('group', { name: 'Hoyo de salida' })
    expect(within(grilla).getAllByRole('button')).toHaveLength(18)
    fireEvent.click(within(grilla).getByRole('button', { name: 'Hoyo 10' }))
    expect(onElegirHoyoDeSalida).toHaveBeenCalledWith(10)
  })

  it('9 hoyos: pregunta la vuelta y no ofrece salida simultánea', () => {
    render(<SeccionHoyos {...base} hoyosElegidos={9} holes={9} onElegirHoyoDeSalida={vi.fn()} />)
    expect(screen.getByRole('button', { name: /^1ª vuelta/ }).textContent).toContain('1 al 9')
    expect(screen.getByRole('button', { name: /^2ª vuelta/ }).textContent).toContain('10 al 18')
    expect(screen.queryByRole('button', { name: /salida simultánea/ })).toBeNull()
  })

  it('con salida en otro hoyo, la línea lo dice', () => {
    render(<SeccionHoyos {...base} hoyosElegidos={18} hoyoInicio={7} onElegirHoyoDeSalida={vi.fn()} />)
    expect(screen.getByText('Salida simultánea · empiezan en el hoyo 7')).toBeTruthy()
  })

  const loops27 = ['Este', 'Norte', 'Sur'].map(recorrido => ({ recorrido, holes: 9, par: 36 })) as never[]
  const nueves = () => within(screen.getByRole('group', { name: 'Recorrido' })).getAllByRole('button')

  it('cancha de 27 con 18 (boceto 14): primero 18 · 9, después los nueves en el orden en que se juegan', () => {
    const onElegirRecorridos = vi.fn()
    render(<SeccionHoyos {...base} esMultiRecorrido loops={loops27} recorridosElegidos={['Norte', 'Este']} onElegirRecorridos={onElegirRecorridos} hoyosElegidos={18} onElegirHoyoDeSalida={vi.fn()} />)
    expect(screen.getByRole('button', { name: '18 hoyos' }).getAttribute('aria-pressed')).toBe('true')
    // El orden lo da lo tocado, no el catálogo: Norte es el 1 al 9.
    expect(nueves().map(o => o.textContent)).toEqual(['Este10 al 18', 'Norte1 al 9', 'Sur'])
    expect(nueves().map(o => o.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false'])
    expect(screen.getByText('Empiezan en el hoyo 1')).toBeTruthy()
    fireEvent.click(nueves()[2])
    expect(onElegirRecorridos).toHaveBeenCalledWith(['Norte', 'Sur'])
  })

  it('cancha de 27 con 9: un nueve, sin hoyos en la segunda línea ni salida simultánea', () => {
    const onElegirRecorridos = vi.fn()
    // Precargó dos nueves, pero con 9 hoyos se juega el primero.
    render(<SeccionHoyos {...base} esMultiRecorrido loops={loops27} recorridosElegidos={['Sur', 'Este']} onElegirRecorridos={onElegirRecorridos} hoyosElegidos={9} holes={9} onElegirHoyoDeSalida={vi.fn()} />)
    expect(nueves().map(o => o.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
    expect(nueves().map(o => o.textContent)).toEqual(['Este', 'Norte', 'Sur'])
    expect(screen.queryByRole('button', { name: /salida simultánea/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^1ª vuelta/ })).toBeNull()
    fireEvent.click(nueves()[1])
    expect(onElegirRecorridos).toHaveBeenCalledWith(['Norte'])
  })
})

describe('SeccionEquipos', () => {
  const pintar = (onMoverAlEquipo = vi.fn()) => render(
    <SeccionEquipos
      formato="best_ball"
      equipos={[{ nombre: '', miembros: [ID_DEL_CREADOR, 'r1'] }, { nombre: 'Los Pumas', miembros: ['r2', 'r3'] }]}
      rivales={[rival('r1', 'Pedro'), rival('r2', 'Carla'), rival('r3', '')]}
      nombreDelCreador="Ana"
      onAgregarEquipo={vi.fn()} onQuitarEquipo={vi.fn()} onRenombrarEquipo={vi.fn()} onMoverAlEquipo={onMoverAlEquipo}
    />,
  )

  it('una línea por equipo con su gente; un rival sin nombre se lee «Jugador N»', () => {
    pintar()
    expect(screen.getByText('Equipo 1 · Ana, Pedro')).toBeTruthy()
    expect(screen.getByText('Los Pumas · Carla, Jugador 4')).toBeTruthy()
    expect(screen.queryByText(/Juega contra el par/)).toBeNull()
  })

  it('la hoja mueve rivales, nunca al creador; el primer equipo no se quita', () => {
    const onMover = vi.fn()
    pintar(onMover)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar los equipos' }))
    const hoja = screen.getByRole('dialog', { name: 'Equipos' })
    const primero = within(hoja).getByRole('region', { name: 'Equipo 1' })
    expect(within(primero).queryByRole('button', { name: 'Quitar' })).toBeNull()
    expect(within(primero).getAllByRole('button', { name: /^(Mover|Cambiar)/ })).toHaveLength(1)
    fireEvent.click(within(primero).getByRole('button', { name: /^(Mover|Cambiar)/ }))
    expect(onMover).toHaveBeenCalledWith('r1')
    expect(within(within(hoja).getByRole('region', { name: 'Los Pumas' })).getByRole('button', { name: 'Quitar' })).toBeTruthy()
  })

  it('un solo equipo: juega contra el par', () => {
    render(
      <SeccionEquipos
        formato="scramble" equipos={[{ nombre: '', miembros: [ID_DEL_CREADOR] }]} rivales={[]} nombreDelCreador="Ana"
        onAgregarEquipo={vi.fn()} onQuitarEquipo={vi.fn()} onRenombrarEquipo={vi.fn()} onMoverAlEquipo={vi.fn()}
      />,
    )
    expect(screen.getByText('Juega contra el par. Con un rival hay ganador.')).toBeTruthy()
  })
})

describe('ArreglarEquipos', () => {
  const LARGO = 'Maximiliano Undurraga Errázuriz'
  const hoja = (enColumnas: boolean) => render(
    <ArreglarEquipos
      {...(enColumnas && { enColumnas: true })}
      formato="best_ball"
      equipos={[{ nombre: '', miembros: [ID_DEL_CREADOR, 'r1'] }, { nombre: '', miembros: ['r2', 'r3'] }]}
      rivales={[rival('r1', 'Pedro'), rival('r2', 'Carla'), rival('r3', LARGO)]}
      nombreDelCreador="Ana"
      onAgregarEquipo={vi.fn()} onQuitarEquipo={vi.fn()} onRenombrarEquipo={vi.fn()} onMoverAlEquipo={vi.fn()}
    />,
  )

  it('la clásica no cambia: la frase a la vista, «Quitar» junto al nombre del equipo', () => {
    hoja(false)
    const cambiar = screen.getByRole('button', { name: `Cambiar con ${LARGO}` })
    expect(cambiar.textContent).toBe(`Cambiar con ${LARGO}`)
    expect(cambiar.parentElement?.children).toHaveLength(2)
    expect(screen.getByText('Ana').parentElement?.children).toHaveLength(1)
    expect(screen.getByText(LARGO).style.textOverflow).toBe('')
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(1)
  })

  it('en columnas: todas las filas iguales, mover es un ícono con la frase para el lector, y «Quitar» no angosta un equipo', () => {
    hoja(true)
    const cambiar = screen.getByRole('button', { name: `Pedro: Cambiar con ${LARGO}` })
    expect(cambiar.textContent).toBe('')
    expect(cambiar.querySelector('svg')).toBeTruthy()
    for (const nombre of ['Ana', 'Pedro', 'Carla', LARGO]) {
      const [texto, columna, ...resto] = [...(screen.getByText(nombre).parentElement?.children ?? [])] as HTMLElement[]
      expect([texto.style.textOverflow, columna.style.width, columna.style.height, resto.length]).toEqual(['ellipsis', '44px', '44px', 0])
    }
    expect(screen.queryByRole('button', { name: /^Quitar/ })).toBeNull()
  })

  it('en columnas: al tocar se realzan las dos filas que cambiaron, el lector lo oye, y el realce se va', () => {
    vi.useFakeTimers()
    const { container } = hoja(true)
    const realzadas = () => [...container.querySelectorAll('[data-cambio]')].map(f => f.textContent)
    fireEvent.click(screen.getByRole('button', { name: /^Pedro: / }))
    expect(screen.getByRole('status').textContent).toBe(`Pedro y ${LARGO} cambiaron de equipo`)
    expect(realzadas()).toEqual(['Pedro', LARGO])
    act(() => { vi.advanceTimersByTime(2000) })
    expect(realzadas()).toEqual([])
    expect(screen.getByRole('status').textContent).not.toBe('')
  })

  it('la flecha apunta al otro equipo: abajo en el primero, arriba en el segundo', () => {
    hoja(true)
    const flecha = (n: RegExp) => screen.getByRole('button', { name: n }).querySelector('svg')?.getAttribute('class')
    expect(flecha(/^Pedro: /)).toContain('arrow-down')
    expect(flecha(/^Carla: /)).toContain('arrow-up')
  })

  it('en columnas: quien crea la ronda no se cambia de equipo, y un candado lo dice en la columna de las flechas', () => {
    hoja(true)
    const columna = screen.getByText('Ana').parentElement?.children[1] as HTMLElement
    expect(columna).toBe(screen.getByRole('img', { name: 'Fijo en este equipo' }))
    expect(columna.querySelector('svg')).toBeTruthy()
  })

  it('en columnas: con un solo equipo nadie se mueve, así que no hay candado', () => {
    render(
      <ArreglarEquipos
        enColumnas formato="best_ball" equipos={[{ nombre: '', miembros: [ID_DEL_CREADOR, 'r1'] }]} rivales={[rival('r1', 'Pedro')]} nombreDelCreador="Ana"
        onAgregarEquipo={vi.fn()} onQuitarEquipo={vi.fn()} onRenombrarEquipo={vi.fn()} onMoverAlEquipo={vi.fn()}
      />,
    )
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('la clásica no anuncia ni realza', () => {
    const { container } = hoja(false)
    fireEvent.click(screen.getByRole('button', { name: `Cambiar con ${LARGO}` }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(container.querySelector('[data-cambio]')).toBeNull()
  })
})

describe('LineaDeFecha', () => {
  it('«Se juega hoy»; la hoja ofrece de mañana a una semana atrás y elegir cambia la fecha', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0))
    const onFecha = vi.fn()
    render(<LineaDeFecha fecha="2026-12-30" onFecha={onFecha} />)
    expect(screen.getByText('Se juega hoy')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar la fecha' }))
    const dias = within(screen.getByRole('group', { name: 'Fecha de la ronda' })).getAllByRole('button')
    expect(dias).toHaveLength(9)
    expect(dias.slice(0, 3).map(d => d.textContent)).toEqual(['Mañana', 'Hoy', 'Ayer'])
    fireEvent.click(dias[2])
    expect(onFecha).toHaveBeenCalledWith('2026-12-29')
  })

  it('a las 23:30 «hoy» sigue siendo el día local, no el de UTC', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 30, 23, 30))
    render(<LineaDeFecha fecha="2026-12-30" onFecha={vi.fn()} />)
    expect(screen.getByText('Se juega hoy')).toBeTruthy()
  })
})
