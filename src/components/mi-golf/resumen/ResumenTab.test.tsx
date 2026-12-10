import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { ResumenTab } from './ResumenTab'
import { conDatos, enJuego, requiereReconexion, sinIndiceVigente, sinVinculo, todoConError, usuarioNuevo } from './__fixtures__/resumen-vm'

// El modal de todas las tarjetas consulta la API al abrirse: aquí basta saber si se abrió.
vi.mock('@/components/FedegolfIndiceModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">TODAS_LAS_TARJETAS</div> : null),
}))

const refrescar = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))

afterEach(() => { vi.unstubAllGlobals(); refrescar.mockClear() })

const enlace = (nombre: string | RegExp) => screen.getByRole('link', { name: nombre }).getAttribute('href')

describe('ResumenTab', () => {
  it('con datos: los dos índices con su fecha, la categoría según FedeGolf, el gráfico y la última ronda', () => {
    render(<ResumenTab vm={conDatos} />)
    const indices = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(indices.getByText('10.4')).toBeTruthy()
    expect(indices.getByText('8.5')).toBeTruthy()
    expect(indices.getByText('Actualizado el 7 dic')).toBeTruthy()
    expect(indices.getByText('Actualizado hoy')).toBeTruthy()
    expect(indices.getByText(/según tu índice FedeGolf/)).toBeTruthy()
    expect(screen.getByRole('img', { name: /Diferenciales de tus últimas 12 rondas/ })).toBeTruthy()
    expect(screen.getByText('Tu diferencial promedio subió 2.5 frente a los 30 días anteriores.')).toBeTruthy()
    expect(screen.getByText('C.G. Las Brisas De Santo Domingo')).toBeTruthy()
    expect(screen.getByText('+17')).toBeTruthy()
    expect(screen.getAllByText('14.2')).toHaveLength(2) // pie de la tarjeta y último punto del gráfico
    // Sin nada en juego no hay franja.
    expect(screen.queryByRole('link', { name: 'Ir' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('en juego: la franja dice qué se juega y lleva a la tarjeta donde anota', () => {
    render(<ResumenTab vm={enJuego} />)
    expect(screen.getByText('Scramble en juego')).toBeTruthy()
    expect(screen.getByText('C.G. Los Leones, 9 hoyos')).toBeTruthy()
    expect(enlace('Ir')).toBe('/ronda-libre/ABC123/score-grupo')
  })

  it('el hoyo a hoyo se abre y se cierra con la tarjeta real', () => {
    render(<ResumenTab vm={conDatos} />)
    const boton = screen.getByRole('button', { name: /Ver hoyo a hoyo/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(boton)
    expect(screen.getByRole('button', { name: /Ocultar hoyos/ }).getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById('mg-hoyos-r-11')).toBeTruthy()
  })

  it('vinculado: el panel FedeGolf muestra las tarjetas oficiales y abre todas', () => {
    render(<ResumenTab vm={conDatos} />)
    fireEvent.click(screen.getByRole('tab', { name: /FedeGolf/ }))
    expect(screen.getByText('Tus tarjetas oficiales')).toBeTruthy()
    expect(screen.getAllByText('C.G. Los Leones').length).toBeGreaterThanOrEqual(5)
    expect(screen.getByText('20.5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ver todas tus tarjetas/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('sin vínculo: solo el índice Golfers+ y el panel invita a vincular', () => {
    render(<ResumenTab vm={sinVinculo} />)
    const indices = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(indices.queryByText('FedeGolf')).toBeNull()
    expect(indices.queryByText(/según tu índice/)).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: /FedeGolf/ }))
    expect(screen.getByText('Vincula tu cuenta FedeGolf')).toBeTruthy()
    // Vincula ahí mismo: abre el formulario, no lleva al Perfil.
    expect(screen.queryByRole('link', { name: 'Vincular FedeGolf' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Vincular FedeGolf' }))
    expect(screen.getByRole('dialog', { name: 'Vincular con FedeGolf' })).toBeTruthy()
  })

  it('al vincular desde Mi Golf: trae las tarjetas, cierra el formulario y recarga la pantalla con ellas', async () => {
    const llamadas: string[] = []
    let soltarTarjetas = () => {}
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      llamadas.push(url)
      if (url === '/api/fedegolf/vincular') return Promise.resolve(new Response(JSON.stringify({ ok: true, indice: 12.3 })))
      return new Promise<Response>((r) => { soltarTarjetas = () => r(new Response(JSON.stringify({ ok: true, capturadas: 7 }))) })
    }))
    render(<ResumenTab vm={sinVinculo} />)
    fireEvent.click(screen.getByRole('tab', { name: /FedeGolf/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Vincular FedeGolf' }))
    fireEvent.change(screen.getByLabelText(/RUT/), { target: { value: '7.654.321-k' } })
    fireEvent.change(screen.getByLabelText('Clave de FedeGolf'), { target: { value: 'clave' } })
    fireEvent.click(screen.getByRole('button', { name: 'Vincular cuenta' }))
    // Vinculó, pero no recarga hasta tener las tarjetas guardadas (si no, diría «Aún no hay tarjetas»).
    await screen.findByRole('button', { name: /Trayendo tus tarjetas/ })
    expect(refrescar).not.toHaveBeenCalled()
    soltarTarjetas()
    await waitFor(() => expect(refrescar).toHaveBeenCalledTimes(1))
    expect(llamadas).toEqual(['/api/fedegolf/vincular', '/api/fedegolf/sync-tarjetas'])
    // Se cierra junto con la recarga (misma transición), no antes.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Vincular con FedeGolf' })).toBeNull())
  })

  it('requiere reconexión: abre en FedeGolf y ofrece «Reconectar» (sin frase) en el hero y en el panel, sin «Ver todas»', () => {
    render(<ResumenTab vm={requiereReconexion} />)
    expect(screen.getByRole('tab', { name: /FedeGolf/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByText(/clave guardada|reconecta tu cuenta/)).toBeNull()
    const hero = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(hero.getByRole('button', { name: 'Reconectar' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Reconectar' })).toBeNull()
    const reconectar = screen.getAllByRole('button', { name: 'Reconectar' })
    expect(reconectar).toHaveLength(2)
    // Reconecta ahí mismo: el formulario se abre en modo reconexión.
    fireEvent.click(reconectar[1])
    expect(screen.getByRole('dialog', { name: 'Reconectar FedeGolf' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Ver todas tus tarjetas/ })).toBeNull()
  })

  it('sin índice vigente: FedeGolf sin número y la categoría según Golfers+', () => {
    render(<ResumenTab vm={sinIndiceVigente} />)
    const indices = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(indices.getByText('Sin índice vigente')).toBeTruthy()
    expect(indices.queryByText('8.5')).toBeNull()
    // El panel lo dice igual de corto (sin «FedeGolf no informa…»).
    fireEvent.click(screen.getByRole('tab', { name: /FedeGolf/ }))
    expect(screen.getAllByText('Sin índice vigente')).toHaveLength(2)
    expect(screen.queryByText(/no informa/)).toBeNull()
    expect(indices.getByText(/según tu índice Golfers\+/)).toBeTruthy()
  })

  it('usuario nuevo: sin índice, sin gráfico ni categoría, invita a anotar; sin próximo torneo', () => {
    render(<ResumenTab vm={usuarioNuevo} />)
    expect(screen.getByText('Aún sin índice: se calcula con tus rondas')).toBeTruthy()
    expect(screen.queryByRole('img', { name: /Diferenciales/ })).toBeNull()
    expect(screen.getByText(/Cuando tengas 3 rondas/)).toBeTruthy()
    expect(enlace('Anotar una ronda')).toBe('/ronda-libre/nueva')
    expect(screen.queryByText('Tu próximo torneo')).toBeNull()
  })

  it('con la última ronda vacía y FedeGolf vinculado, abre en el panel FedeGolf', () => {
    render(<ResumenTab vm={{ ...conDatos, ultimaRonda: { estado: 'vacio' } }} />)
    expect(screen.getByRole('tab', { name: /FedeGolf/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('con todo caído, cada bloque lo marca con ícono y «No cargó» (sin párrafos) y la página sigue en pie', () => {
    render(<ResumenTab vm={todoConError} />)
    // Hero (2), diferenciales, última ronda y próximo torneo: la sección dice qué es; el bloque, solo «No cargó».
    expect(screen.getAllByText('No cargó')).toHaveLength(5)
    expect(screen.getByText('En juego: no cargó')).toBeTruthy()
    expect(screen.queryByText(/No pudimos/)).toBeNull()
    // Un solo «Reintentar» (ícono + acción, sin frase) que vuelve a pedir los datos.
    const reintentar = screen.getAllByRole('button', { name: 'Reintentar' })
    expect(reintentar).toHaveLength(1)
    expect(screen.queryByText(/intentarlo/)).toBeNull()
    // Los avisos llegan con la página: ninguno es región viva; la única es la de «Reintentar».
    expect(screen.queryAllByRole('status')).toHaveLength(0)
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1)
    fireEvent.click(reintentar[0])
    expect(refrescar).toHaveBeenCalled()
    expect(enlace('Estadísticas')).toBe('/perfil/stats')
  })

  it('próximo torneo: club oficial, fecha y cuánto falta', () => {
    render(<ResumenTab vm={conDatos} />)
    expect(enlace(/PRUEBA Ryder/)).toBe('/torneo/prueba-ryder')
    expect(screen.getByText('Mañana')).toBeTruthy()
  })
})
