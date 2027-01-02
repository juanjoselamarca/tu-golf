// @vitest-environment jsdom
// Scramble rápido en «Nueva ronda»: «Con jugadores» | «Solo equipos» (`SoloEquiposDeClub`) y el pie con el botón (`PieDeLaRonda`).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { MAX_EQUIPOS_DE_CLUB } from '@/golf/ronda-libre/equipos-de-club'
import { DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB, validarNuevaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { useEquiposDeClub } from '../hooks/useEquiposDeClub'
import { textoDelCta } from '../hooks/texto-del-cta'
import { PieDeLaRonda } from './pantalla/PieDeLaRonda'
import { SoloEquiposDeClub } from './pantalla/SoloEquiposDeClub'

afterEach(cleanup)

/** El bloque con el hook real, el validador compartido y el pie de la pantalla, como los arma la página. */
function Paso({ formato = 'scramble', modoInicial = 'gross', netoBloqueado = false, holes = 18, onCrear = vi.fn() }: {
  formato?: FormatoJuego; modoInicial?: ModoJuego; netoBloqueado?: boolean; holes?: number; onCrear?: () => void
}) {
  const [modo, setModo] = useState<ModoJuego>(modoInicial)
  const club = useEquiposDeClub({ formato, modo, holes, netoBloqueado, onModo: setModo })
  const problema = club.paraEnviar
    ? validarNuevaRonda({
        cancha: 'Los Leones', formato, modo, jugadores: [{ nombre: 'Ana', indice: 12 }], equipos: [],
        equiposDeClub: { equipos: club.paraEnviar, holes, quienAnota: club.quienAnotaParaEnviar },
      })
    : null
  return (
    <>
      <SoloEquiposDeClub club={club} modo={modo} holes={holes} />
      {!club.soloEquipos && <input aria-label="Jugador 2" defaultValue="Pedro" />}
      <PieDeLaRonda cta={textoDelCta({ hayCancha: true, creando: false, problema, hoyoInicio: 1 })} creando={false} onCrear={onCrear} />
    </>
  )
}

const soloEquipos = () => screen.getByRole('button', { name: 'Equipos con hándicap del club' })
const conJugadores = () => screen.getByRole('button', { name: 'Jugadores con su índice' })
const revisar = () => document.getElementById('nueva-ronda-cta') as HTMLButtonElement
const aviso = () => document.getElementById('nueva-ronda-aviso') as HTMLElement
const handicaps = () => screen.queryAllByLabelText(/^Hándicap del equipo/) as HTMLInputElement[]

describe('SoloEquiposDeClub — «Con jugadores» | «Solo equipos»', () => {
  it('arranca en «Con jugadores»: el flujo de siempre, con la lista de jugadores', () => {
    render(<Paso />)
    expect(conJugadores().getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByDisplayValue('Pedro')).toBeTruthy()
    expect(handicaps()).toHaveLength(0)
  })

  it('«Solo equipos» pasa a Neto, esconde a los jugadores y pide el hándicap de cada equipo', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    expect(soloEquipos().getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByDisplayValue('Pedro')).toBeNull()
    expect(handicaps()).toHaveLength(1)
    expect(handicaps()[0].getAttribute('inputmode')).toBe('numeric')
    expect((screen.getByLabelText('Equipo 1') as HTMLInputElement).placeholder).toBe('Equipo 1')
  })

  it('sin hándicap se puede seguir: el label dice que se pone después (bug 28-nov)', () => {
    const onCrear = vi.fn()
    render(<Paso onCrear={onCrear} />)
    fireEvent.click(soloEquipos())
    expect(screen.getByText('(puedes ponerlo después)')).toBeTruthy()
    expect(handicaps()[0].value).toBe('')
    expect(revisar().disabled).toBe(false)
    fireEvent.click(revisar())
    expect(onCrear).toHaveBeenCalledTimes(1)
  })

  it('un hándicap fuera de rango marca el campo y el aviso da el rango de esos hoyos', () => {
    render(<Paso holes={9} />)
    fireEvent.click(soloEquipos())
    fireEvent.change(handicaps()[0], { target: { value: '19' } })
    expect(handicaps()[0].getAttribute('aria-invalid')).toBe('true')
    expect(aviso().textContent).toBe('El hándicap de Equipo 1 va de 0 a 18, sin decimales.')
    // Un dato mal se lee igual que el aviso del índice: color de error a 12px (AA en los dos temas).
    expect(aviso().parentElement!.style.color).toBe('var(--error-fg)')
    expect(aviso().parentElement!.style.fontSize).toBe('14px')
    expect(handicaps()[0].placeholder).toBe('0–18')
    fireEvent.change(handicaps()[0], { target: { value: '18' } })
    expect(handicaps()[0].getAttribute('aria-invalid')).toBeNull()
  })

  it('con el Neto bloqueado por plan queda en Gross: sin campo de hándicap y lo dice', () => {
    render(<Paso netoBloqueado />)
    fireEvent.click(soloEquipos())
    expect(handicaps()).toHaveLength(0)
    expect(screen.getByText(/En Gross no se usa hándicap\./)).toBeTruthy() // lo dice la opción elegida, una vez
    expect(revisar().disabled).toBe(false)
  })

  it('agrega equipos hasta el tope; ahí el botón cede su lugar al aviso del tope', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    for (let i = 1; i < MAX_EQUIPOS_DE_CLUB; i++) fireEvent.click(screen.getByRole('button', { name: '+ Agregar equipo' }))
    expect(handicaps()).toHaveLength(MAX_EQUIPOS_DE_CLUB)
    expect(screen.queryByRole('button', { name: '+ Agregar equipo' })).toBeNull()
    expect(screen.getByText(DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB)).toBeTruthy()
  })

  it('dos equipos con el mismo nombre: el aviso del validador', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar equipo' }))
    handicaps().forEach(h => fireEvent.change(h, { target: { value: '8' } }))
    fireEvent.change(screen.getByLabelText('Equipo 1'), { target: { value: 'Los Tigres' } })
    fireEvent.change(screen.getByLabelText('Equipo 2'), { target: { value: 'los tigres' } })
    expect(aviso().textContent).toBe('Dos equipos se llaman igual. Cambia uno.')
  })

  it('«¿Quién anota?»: no se pregunta con 1 equipo; con 2 es obligatorio y sin nada elegido', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    expect(screen.queryByRole('button', { name: 'Cada equipo en su celular' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar equipo' }))
    handicaps().forEach(h => fireEvent.change(h, { target: { value: '8' } }))
    const yo = screen.getByRole('button', { name: 'Yo anoto todos' })
    const cada = screen.getByRole('button', { name: 'Cada equipo en su celular' })
    expect(yo.getAttribute('aria-pressed')).toBe('false')
    expect(cada.getAttribute('aria-pressed')).toBe('false')
    expect(aviso().textContent).toBe('Elige quién anota.')
    expect(revisar().disabled).toBe(true)
    fireEvent.click(cada)
    expect(cada.getAttribute('aria-pressed')).toBe('true')
    expect(aviso().textContent).toBe('')
    // El creador anota el primer equipo (api/ronda-libre/create): la frase lo nombra.
    expect(screen.getByText('Tú anotas «Equipo 1» y les mandas el link a los demás. La ronda se cierra sola cuando termina el último equipo.')).toBeTruthy()
    // Vuelve a 1 equipo: la pregunta se va.
    fireEvent.click(screen.getAllByRole('button', { name: /^Quitar/ })[1])
    expect(screen.queryByRole('button', { name: 'Cada equipo en su celular' })).toBeNull()
  })

  it('volver a «Con jugadores» devuelve la lista de jugadores', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    fireEvent.click(conJugadores())
    expect(screen.getByDisplayValue('Pedro')).toBeTruthy()
    expect(handicaps()).toHaveLength(0)
  })
})

describe('SoloEquiposDeClub — mínimo de drives por jugador', () => {
  const abrirDrives = (holes = 18) => {
    render(<Paso holes={holes} />)
    fireEvent.click(soloEquipos())
    fireEvent.click(screen.getByRole('group', { name: '¿Anotar drives?' }).querySelectorAll('button')[1])
  }
  const minimo = () => screen.getByTestId('drives-minimo').textContent
  const bajar = () => screen.getByRole('button', { name: 'Bajar el mínimo de drives' }) as HTMLButtonElement
  const subir = () => screen.getByRole('button', { name: 'Subir el mínimo de drives' }) as HTMLButtonElement

  it('con drives en No no se muestra; con Sí arranca en el de siempre y el tope frena el +', () => {
    render(<Paso />)
    fireEvent.click(soloEquipos())
    expect(screen.queryByTestId('drives-minimo')).toBeNull()
    cleanup()
    abrirDrives()
    expect(minimo()).toBe('4')
    expect(subir().disabled).toBe(true)
    expect(screen.getByText('Mínimo por jugador')).toBeTruthy()
    expect(screen.queryByText(/Sin mínimo/)).toBeNull() // con mínimo no hay texto que repita el número
  })

  it('el − baja hasta 0 (sin mínimo) y ahí se frena', () => {
    abrirDrives(9)
    expect(minimo()).toBe('2')
    fireEvent.click(bajar())
    expect(minimo()).toBe('1')
    fireEvent.click(bajar())
    expect(minimo()).toBe('0')
    expect(bajar().disabled).toBe(true)
    expect(screen.getByText('Sin mínimo: solo se cuentan los drives de cada uno.')).toBeTruthy()
    fireEvent.click(subir())
    expect(minimo()).toBe('1')
  })
})
