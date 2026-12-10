// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { UseTorreDeControlReturn } from '../hooks/useTorreDeControl'
import type { SalidaDeLaTorre } from '../hooks/salidas-de-la-torre'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('../../scoring/components/CambiarAnotadorSheet', () => ({ CambiarAnotadorSheet: () => null }))
vi.mock('./HoyosTardiosSheet', () => ({ HoyosTardiosSheet: () => <div data-testid="hoja-tardios" /> }))

let torre: UseTorreDeControlReturn
vi.mock('../hooks/useTorreDeControl', () => ({ useTorreDeControl: () => torre }))

import { TorreDeControl } from './TorreDeControl'

const tarjeta = (grupoId: string, extra: Partial<TarjetaDeGrupo> = {}): TarjetaDeGrupo => ({
  grupoId, nombre: `Match ${grupoId}`, teeTime: null, rondaId: 'r', codigo: `C${grupoId}`, cerrada: false, jugadores: [], esDemo: false,
  cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'diego', nombre: 'Diego' }, ...extra,
})
const salida = (numero: number, estado: SalidaDeLaTorre['estado'], extra: Partial<SalidaDeLaTorre> = {}): SalidaDeLaTorre => {
  const tarjetas = extra.tarjetas ?? [tarjeta(`${numero}`)]
  return {
    clave: `s${numero}`, numero, hora: null, tarjetas, estado,
    detalle: Object.fromEntries(tarjetas.map((t) => [t.grupoId, { jugadores: [], parejas: [], marcador: null }])),
    // Por defecto cada tarjeta con el estado de la salida.
    estadoDeTarjeta: Object.fromEntries(tarjetas.map((t) => [t.grupoId, estado])),
    tardios: { hoyos: 0, envio: null }, ...extra,
  }
}
const lista = (salidas: SalidaDeLaTorre[], extra: { desactualizado?: boolean; soloFaltanResultados?: boolean; horaDeLosDatos?: string | null } = {}): UseTorreDeControlReturn['lectura'] =>
  ({ estado: 'listo', copa: null, salidas, desactualizado: false, soloFaltanResultados: false, horaDeLosDatos: '09:00', ...extra })

const abrir = vi.fn()
const elegir = vi.fn()
const abrirTardios = vi.fn()
const reintentar = vi.fn()

function conLectura(lectura: UseTorreDeControlReturn['lectura'], reintentando = false): UseTorreDeControlReturn {
  return {
    lectura, reintentar, reintentando, userId: 'org',
    cambio: { tarjeta: null, elegido: null, envio: { estado: 'listo' }, abrir, cerrar: vi.fn(), elegir, otro: null, elegirOtro: vi.fn(), motivoParaNoElegir: () => null, confirmar: vi.fn() },
    tardios: { envios: [], cargando: false, error: null, resolviendo: null, recargar: vi.fn(), resolver: vi.fn() },
    envioAbierto: null, abrirTardios, cerrarTardios: vi.fn(),
  }
}

beforeEach(() => { abrir.mockReset(); elegir.mockReset(); abrirTardios.mockReset(); reintentar.mockReset() })

describe('TorreDeControl', () => {
  it('cargando: esqueleto; «Ver scoring» y «Hoja de salida» no se repiten (están en la barra fija del panel)', () => {
    torre = conLectura({ estado: 'cargando' })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByTestId('torre-cargando')).toBeTruthy()
    expect(screen.queryByText('Ver scoring')).toBeNull()
    expect(screen.queryByText('Hoja de salida')).toBeNull()
  })

  it('si lo único sin leer son los resultados de los matches, lo dice así (no «Sin conexión»)', () => {
    torre = conLectura(lista([salida(2, { tipo: 'en_curso', tras: 6 })], { desactualizado: true, soloFaltanResultados: true }))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const aviso = screen.getByTestId('torre-desactualizada')
    expect(aviso.textContent).toContain('Resultados de los matches sin actualizar')
    expect(aviso.textContent).not.toContain('Sin conexión')
  })

  it('lista desactualizada: «Sin conexión · datos de las HH:MM» con «Reintentar»; al día, nada', () => {
    torre = conLectura(lista([salida(2, { tipo: 'en_curso', tras: 6 })], { desactualizado: true, horaDeLosDatos: '09:42' }))
    const { unmount } = render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const aviso = screen.getByTestId('torre-desactualizada')
    expect(aviso.textContent).toContain('Sin conexión · datos de las 09:42')
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalled()
    expect(screen.getAllByTestId('torre-salida')).toHaveLength(1)
    unmount()
    torre = conLectura(lista([salida(2, { tipo: 'en_curso', tras: 6 })]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.queryByTestId('torre-desactualizada')).toBeNull()
  })

  it('«Reintentar» mientras relee: deshabilitado con «Actualizando…», sin perder el alto táctil (aviso y error)', () => {
    torre = conLectura(lista([salida(2, { tipo: 'en_curso', tras: 6 })], { desactualizado: true, horaDeLosDatos: '09:42' }), true)
    const { unmount } = render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const boton = within(screen.getByTestId('torre-desactualizada')).getByRole('button', { name: 'Actualizando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect(parseInt(boton.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    fireEvent.click(boton)
    expect(reintentar).not.toHaveBeenCalled()
    unmount()
    torre = conLectura({ estado: 'error' }, true)
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const enError = screen.getByRole('button', { name: 'Actualizando…' }) as HTMLButtonElement
    expect(enError.disabled).toBe(true)
    expect(parseInt(enError.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })

  it('error: «Reintentar»', () => {
    torre = conLectura({ estado: 'error' })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalled()
  })

  it('sin salidas: lo dice', () => {
    torre = conLectura(lista([]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByText(/no hay salidas/)).toBeTruthy()
  })

  it('cada salida con su estado; la terminada con su resultado y sin acciones', () => {
    torre = conLectura(lista([
      salida(1, { tipo: 'terminada' }, { detalle: { 1: { jugadores: [], parejas: [], marcador: 'Junior 2&1' } } }),
      salida(2, { tipo: 'en_curso', tras: 6 }),
      salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 }),
      salida(4, { tipo: 'sin_partir', minutos: null }),
      salida(5, { tipo: 'sin_partir', minutos: 40 }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const salidas = screen.getAllByTestId('torre-salida')
    expect(salidas.map((s) => within(s).getByTestId('torre-estado').textContent))
      .toEqual(['Terminada', 'tras 6', 'Sin anotar · 25 min', 'Sin partir', 'Sin partir · 40 min'])
    expect(salidas.map((s) => s.getAttribute('data-alerta'))).toEqual([null, null, 'true', null, 'true'])
    // «Sin partir» neutro: sin acciones urgentes; «Sin partir · 40 min»: urgente.
    expect(within(salidas[3]).queryByRole('button', { name: /^Anotar/ })).toBeNull()
    expect(within(salidas[4]).getByRole('button', { name: 'Anotar Match 5' })).toBeTruthy()
    expect(within(salidas[0]).getByTestId('torre-marcador').textContent).toBe('Junior 2&1')
    expect(within(salidas[0]).queryByRole('button')).toBeNull()
    // En curso: quién anota y un «Cambiar» discreto.
    expect(within(salidas[1]).getByText('Anota Diego')).toBeTruthy()
    fireEvent.click(within(salidas[1]).getByRole('button', { name: 'Cambiar anotador de Match 2' }))
    expect(abrir).toHaveBeenCalledWith('2')
  })

  it('«Sin anotar»: «Cambiar anotador» y «Anotar» (que abre la hoja con «Tomar la tarjeta» elegido)', () => {
    torre = conLectura(lista([salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 })]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByRole('button', { name: 'Cambiar anotador de Match 3' }).textContent).toBe('Cambiar anotador')
    fireEvent.click(screen.getByRole('button', { name: 'Anotar Match 3' }))
    expect(abrir).toHaveBeenCalledWith('3')
    expect(elegir).toHaveBeenCalledWith('org')
  })

  it('«Anotar» cuando el organizador ya anota esa tarjeta: va directo a anotarla', () => {
    torre = conLectura(lista([
      salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 }, { tarjetas: [tarjeta('3', { anotador: { userId: 'org', nombre: 'Yo' } })] }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByRole('link', { name: 'Anotar Match 3' }).getAttribute('href')).toBe('/ronda-libre/C3/score-grupo')
  })

  it('«Falta finalizar»: la fila sigue con acción (no se pierde como una terminada): «Finalizar» toma la tarjeta y «Cambiar»', () => {
    torre = conLectura(lista([salida(1, { tipo: 'falta_finalizar' })]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const fila = screen.getByTestId('torre-salida')
    expect(fila.getAttribute('data-estado')).toBe('falta_finalizar')
    expect(screen.getByTestId('torre-estado').textContent).toBe('Falta finalizar')
    expect(screen.getByTestId('torre-tarjeta').getAttribute('data-falta-finalizar')).toBe('true')
    expect(screen.getByRole('button', { name: 'Cambiar anotador de Match 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Match 1' }))
    expect(abrir).toHaveBeenCalledWith('1')
    expect(elegir).toHaveBeenCalledWith('org')
  })

  it('«Finalizar» cuando el organizador ya anota esa tarjeta: va a su anotador, donde se finaliza', () => {
    torre = conLectura(lista([
      salida(1, { tipo: 'falta_finalizar' }, { tarjetas: [tarjeta('1', { anotador: { userId: 'org', nombre: 'Yo' } })] }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByRole('link', { name: 'Finalizar Match 1' }).getAttribute('href')).toBe('/ronda-libre/C1/score-grupo')
  })

  it('dos matches en la salida: una fila por match con su nombre; urgente solo la del atrasado', () => {
    torre = conLectura(lista([
      salida(2, { tipo: 'sin_anotar', tras: 4, minutos: 25 }, {
        tarjetas: [tarjeta('a'), tarjeta('b', { anotador: { userId: 'x', nombre: 'Ximena' } })],
        estadoDeTarjeta: { a: { tipo: 'sin_anotar', tras: 4, minutos: 25 }, b: { tipo: 'en_curso', tras: 6 } },
      }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const filas = screen.getAllByTestId('torre-tarjeta')
    expect(filas.map((f) => [f.textContent?.startsWith('Match a') ? 'a' : 'b', f.getAttribute('data-alerta')])).toEqual([['a', 'true'], ['b', null]])
    expect(within(filas[0]).getByTestId('torre-nombre-tarjeta').textContent).toBe('Match a')
    expect(within(filas[0]).getByTestId('torre-anota').textContent).toBe('Anota Diego')
    expect(within(filas[0]).getByRole('button', { name: 'Anotar Match a' })).toBeTruthy()
    expect(within(filas[0]).getByRole('button', { name: 'Cambiar anotador de Match a' }).textContent).toBe('Cambiar anotador')
    // El que anota al día: su fila discreta, sin «Anotar».
    expect(within(filas[1]).getByTestId('torre-anota').textContent).toBe('Anota Ximena')
    expect(within(filas[1]).queryByRole('button', { name: /^Anotar/ })).toBeNull()
    expect(within(filas[1]).getByRole('button', { name: 'Cambiar anotador de Match b' }).textContent).toBe('Cambiar')
  })

  it('Padre-Hijo: la tarjeta de dos parejas se lee por pareja, «A / B» vs «C / D»', () => {
    torre = conLectura(lista([
      salida(1, { tipo: 'en_curso', tras: 3 }, {
        detalle: { 1: { jugadores: [], parejas: [['Juan Lamarca', 'Juan Lamarca Jr.'], ['Cristián Ross', 'Cristián Ross Jr.']], marcador: 'Ross −1' } },
      }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getAllByTestId('torre-pareja').map((e) => e.textContent)).toEqual(['Juan Lamarca / Juan Lamarca Jr.', 'Cristián Ross / Cristián Ross Jr.'])
    expect(screen.getByRole('list', { name: /Parejas/ }).textContent).toContain('vs')
    expect(screen.queryAllByTestId('torre-jugador')).toHaveLength(0)
  })

  it('cada match dice quién lo juega: nombres completos, equipo 1 arriba con su color y equipo en texto, y quién anota (inbox 22757191)', () => {
    torre = conLectura(lista([
      salida(1, { tipo: 'en_curso', tras: 3 }, {
        tarjetas: [tarjeta('1'), tarjeta('2', { anotador: { userId: 'org', nombre: 'Yo' } })],
        detalle: {
          1: { jugadores: [{ nombre: 'Pedro Correa', lado: 'A', equipo: 'Junior' }, { nombre: 'Cristián Ross Sr.', lado: 'B', equipo: 'Senior' }], parejas: [], marcador: 'Junior 1 UP' },
          2: { jugadores: [{ nombre: 'José Vergara', lado: 'A', equipo: 'Junior' }, { nombre: 'Ana Ureta', lado: 'B', equipo: 'Senior' }], parejas: [], marcador: null },
        },
      }),
    ]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const [m1, m2] = screen.getAllByTestId('torre-tarjeta')
    expect(within(m1).getAllByTestId('torre-jugador').map((j) => [j.getAttribute('data-lado'), j.textContent]))
      .toEqual([['A', 'Pedro CorreaJunior'], ['B', 'Cristián Ross Sr.Senior']])
    expect(within(m1).getAllByTestId('torre-barra-equipo')).toHaveLength(2)
    expect(within(m1).getByTestId('torre-marcador').textContent).toBe('Junior 1 UP')
    expect(within(m1).getByTestId('torre-anota').textContent).toBe('Anota Diego')
    // Sin empezar: sin marcador (los nombres ya dicen quién juega); el organizador lee «Anotas tú».
    expect(within(m2).queryByTestId('torre-marcador')).toBeNull()
    expect(within(m2).getByTestId('torre-anota').textContent).toBe('Anotas tú')
    expect(within(m2).getByRole('button', { name: 'Cambiar anotador de Match 2' })).toBeTruthy()
  })

  it('el encabezado se parte en dos líneas si no cabe (390 px con «Sin anotar · 1 h 5 min»)', () => {
    torre = conLectura(lista([salida(12, { tipo: 'sin_anotar', tras: 4, minutos: 65 }, { hora: '08:10' })]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const encabezado = screen.getByTestId('torre-estado').parentElement as HTMLElement
    expect(encabezado.style.flexWrap).toBe('wrap')
  })

  it('hoyos que llegaron tarde: la fila abre la hoja de esa salida', () => {
    const envio = { clave: 'k' } as never
    torre = conLectura(lista([salida(2, { tipo: 'en_curso', tras: 6 }, { tardios: { hoyos: 2, envio } })]))
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const fila = screen.getByTestId('torre-tardios')
    expect(fila.textContent).toContain('Hoyos que llegaron tarde')
    fireEvent.click(fila)
    expect(abrirTardios).toHaveBeenCalledWith(envio)
  })
})
