import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackPageView: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('@/components/ronda/FollowRoundButton', () => ({ FollowRoundButton: () => null }))

import EnVivoPage from './page'

const ronda = (n: number, course_name: string) => ({
  id: `r${n}`, codigo: `COD${n}`, course_name, tees: 'azul', holes: 18, fecha: '2026-12-26',
  inicio: new Date().toISOString(), hoyo_inicio: 1, formato_juego: 'stroke_play', maxHolesCompleted: 3, hoyosCerrados: 3,
  totalJugadores: 1, torneo: null,
  jugadores: [{ id: `j${n}`, nombre: `Jugador ${n}`, holesCompleted: 3, totalGross: 12, vsPar: 0, stablefordPts: null, totalHoles: 18 }],
})
const TODAS = [ronda(1, 'Los Leones'), ronda(2, 'La Dehesa'), ronda(3, 'Prince of Wales')]
const respuesta = (rondas: unknown[]) => ({ ok: true, json: async () => ({ rondas, omitidas: [], completo: true }) })
const filtradas = (url: string) => {
  const q = (new URL(url, 'http://x').searchParams.get('cancha') ?? '').toLowerCase()
  return TODAS.filter(r => r.course_name.toLowerCase().includes(q))
}
const avanzar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const buscador = () => screen.queryByPlaceholderText('Buscar cancha...') as HTMLInputElement | null
const enPantalla = () => TODAS.filter(r => screen.queryByText(r.jugadores[0].nombre)).map(r => r.codigo)

const pedir = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  pedir.mockReset().mockImplementation(async (url: string) => respuesta(filtradas(url)))
  vi.stubGlobal('fetch', pedir)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('/en-vivo — buscador y refresco', () => {
  it('una búsqueda con un resultado no esconde el buscador, y borrarla (sin desmontarlo) trae todas', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    const caja = buscador()!
    fireEvent.change(caja, { target: { value: 'leones' } })
    await avanzar(500)
    expect(enPantalla()).toEqual(['COD1'])
    expect(buscador()).toBe(caja)
    fireEvent.change(caja, { target: { value: '' } })
    // Antes de que llegue el feed entero, la caja sigue: desmontarla le quitaba el foco a quien está escribiendo.
    expect(buscador()).toBe(caja)
    await avanzar(500)
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  it('sin resultados no dice «Nadie jugando ahora» y «Ver todas» vuelve al feed entero', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    fireEvent.change(buscador()!, { target: { value: 'zzz' } })
    await avanzar(500)
    expect(screen.queryByText('Nadie jugando ahora')).toBeNull()
    expect(screen.getByText('Sin rondas en «zzz»')).toBeTruthy()
    fireEvent.click(screen.getByText('Ver todas'))
    await avanzar(500)
    expect(buscador()!.value).toBe('')
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  it('si falla un refresco, conserva las rondas y avisa; al volver la señal se quita el aviso', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    pedir.mockRejectedValueOnce(new Error('sin señal'))
    await avanzar(30_000)
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
    expect(screen.getByRole('status').textContent).toContain('Sin conexión')
    await avanzar(30_000)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('si falla la primera carga, muestra «Sin conexión» con Reintentar', async () => {
    pedir.mockRejectedValueOnce(new Error('sin señal'))
    render(<EnVivoPage />)
    await avanzar(0)
    fireEvent.click(screen.getByText('Reintentar'))
    await avanzar(0)
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  it('una respuesta atrasada del feed entero no pisa la búsqueda', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    let soltar: (v: unknown) => void = () => {}
    pedir.mockImplementationOnce(() => new Promise(r => { soltar = r }))
    await avanzar(30_000)
    fireEvent.change(buscador()!, { target: { value: 'leones' } })
    await avanzar(500)
    await act(async () => { soltar(respuesta(TODAS)) })
    expect(enPantalla()).toEqual(['COD1'])
  })

  it('«Ver todas» sin señal: tocarlo de nuevo vuelve a pedir, no queda muerto', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    fireEvent.change(buscador()!, { target: { value: 'zzz' } })
    await avanzar(500)
    pedir.mockRejectedValue(new Error('sin señal'))
    fireEvent.click(screen.getByText('Ver todas'))
    await avanzar(500)
    pedir.mockImplementation(async (url: string) => respuesta(filtradas(url)))
    fireEvent.click(screen.getByText('Ver todas'))
    await avanzar(0)
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  it('primera carga que tarda más que el refresco: se muestra aunque ya haya salido otro pedido', async () => {
    pedir.mockImplementation(() => new Promise(r => setTimeout(() => r(respuesta(TODAS)), 35_000)))
    render(<EnVivoPage />)
    await avanzar(36_000)
    expect(pedir).toHaveBeenCalledTimes(2)
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  const fallaA35s = () => new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('sin señal')), 35_000))

  it('primera carga que tarda más que el refresco en fallar: ofrece Reintentar, no carga para siempre', async () => {
    pedir.mockImplementation(fallaA35s)
    render(<EnVivoPage />)
    await avanzar(36_000)
    expect(screen.getByText('Reintentar')).toBeTruthy()
  })

  it('refrescos que tardan más de 30 s en fallar: avisa y conserva las rondas', async () => {
    render(<EnVivoPage />)
    await avanzar(0)
    pedir.mockImplementation(fallaA35s)
    await avanzar(66_000)
    expect(screen.getByRole('status').textContent).toContain('Sin conexión')
    expect(enPantalla()).toEqual(['COD1', 'COD2', 'COD3'])
  })

  it('sin rondas y sin búsqueda sigue diciendo «Nadie jugando ahora», sin buscador', async () => {
    pedir.mockResolvedValue(respuesta([]))
    render(<EnVivoPage />)
    await avanzar(0)
    expect(screen.getByText('Nadie jugando ahora')).toBeTruthy()
    expect(buscador()).toBeNull()
  })
})
