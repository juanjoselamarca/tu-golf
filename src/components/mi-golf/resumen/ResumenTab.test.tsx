import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { ResumenTab } from './ResumenTab'
import { conDatos, conHoyosEstimados, enJuego, requiereReconexion, sinIndiceVigente, sinVinculo, todoConError, usuarioNuevo } from './__fixtures__/resumen-vm'
import { RUTA_VINCULAR_FEDEGOLF } from '@/lib/rutas'

// El modal de todas las tarjetas consulta la API al abrirse: aquí basta saber si se abrió.
vi.mock('@/components/FedegolfIndiceModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">TODAS_LAS_TARJETAS</div> : null),
}))

const refrescar = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))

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
    expect(screen.queryByRole('link', { name: 'Seguir' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('en juego: la franja dice qué se juega y lleva a la tarjeta donde anota', () => {
    render(<ResumenTab vm={enJuego} />)
    expect(screen.getByText('Scramble en juego')).toBeTruthy()
    expect(screen.getByText('C.G. Los Leones, 9 hoyos')).toBeTruthy()
    expect(enlace('Seguir')).toBe('/ronda-libre/ABC123/score-grupo')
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
    expect(enlace('Vincular FedeGolf')).toBe(RUTA_VINCULAR_FEDEGOLF)
  })

  it('requiere reconexión: abre en FedeGolf, lo dice y ofrece reconectar en el hero y en el panel, sin «Ver todas»', () => {
    render(<ResumenTab vm={requiereReconexion} />)
    expect(screen.getByRole('tab', { name: /FedeGolf/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/reconecta tu cuenta/)).toBeTruthy()
    const hero = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(hero.getByRole('link', { name: 'Reconectar' }).getAttribute('href')).toBe(RUTA_VINCULAR_FEDEGOLF)
    const reconectar = screen.getAllByRole('link', { name: 'Reconectar' })
    expect(reconectar).toHaveLength(2)
    for (const r of reconectar) expect(r.getAttribute('href')).toBe(RUTA_VINCULAR_FEDEGOLF)
    expect(screen.queryByRole('button', { name: /Ver todas tus tarjetas/ })).toBeNull()
  })

  it('sin índice vigente: FedeGolf sin número y la categoría según Golfers+', () => {
    render(<ResumenTab vm={sinIndiceVigente} />)
    const indices = within(screen.getByRole('region', { name: 'Tus índices' }))
    expect(indices.getByText('Sin índice vigente')).toBeTruthy()
    expect(indices.queryByText('8.5')).toBeNull()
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

  it('con todo caído, cada bloque lo dice y la página sigue en pie', () => {
    render(<ResumenTab vm={todoConError} />)
    expect(screen.getAllByText('No pudimos cargar tu índice').length).toBe(2)
    expect(screen.getByText(/No pudimos revisar si tienes una ronda en juego/)).toBeTruthy()
    expect(screen.getByText(/No pudimos cargar tus rondas/)).toBeTruthy()
    expect(screen.getByText(/No pudimos cargar tu última ronda/)).toBeTruthy()
    expect(screen.getByText(/No pudimos cargar tus torneos/)).toBeTruthy()
    // Un solo «Reintentar» que vuelve a pedir los datos; ningún bloque manda a «volver a intentarlo».
    const reintentar = screen.getAllByRole('button', { name: 'Reintentar' })
    expect(reintentar).toHaveLength(1)
    expect(screen.queryByText(/intentarlo/)).toBeNull()
    fireEvent.click(reintentar[0])
    expect(refrescar).toHaveBeenCalled()
    expect(enlace('Estadísticas')).toBe('/perfil/stats')
  })

  it('hoyos estimados: la tarjeta dice cuáles son y que no entran en el conteo (cuadra con la franja)', () => {
    render(<ResumenTab vm={conHoyosEstimados} />)
    expect(screen.getByText('2 hoyos estimados: Hoyos 17–18')).toBeTruthy()
    expect(screen.getByText(/Para tu índice cuentan con la regla WHS\. No entran en el conteo\./)).toBeTruthy()
    // 18 hoyos con par, 2 estimados: la franja suma 16.
    const ronda = conHoyosEstimados.ultimaRonda as Extract<typeof conHoyosEstimados.ultimaRonda, { estado: 'ok' }>
    const c = ronda.conteo!
    expect(c.eagles + c.birdies + c.pars + c.bogeys + c.doubles).toBe(16)
  })

  it('sin hoyos estimados no hay aviso', () => {
    render(<ResumenTab vm={conDatos} />)
    expect(screen.queryByText(/hoyos? estimados?/i)).toBeNull()
  })

  it('próximo torneo: club oficial, fecha y cuánto falta', () => {
    render(<ResumenTab vm={conDatos} />)
    expect(enlace(/PRUEBA Ryder/)).toBe('/torneo/prueba-ryder')
    expect(screen.getByText('Mañana')).toBeTruthy()
  })
})
