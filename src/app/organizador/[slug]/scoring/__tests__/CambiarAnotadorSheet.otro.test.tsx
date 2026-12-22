// @vitest-environment jsdom
// «Otro usuario de Golfers+…» en la hoja «¿Quién anota?» en cancha: abre el buscador (fuera de las opciones), lo que
// se elige llega a `elegirOtro` y el motivo para no elegir sale del hook (misma regla que antes de iniciar).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'

vi.mock('../../jugadores/components/BuscadorDeAnotador', () => ({
  BuscadorDeAnotador: (p: { grupo: string; motivoParaNoElegir: (x: { id: string; name: string }) => string | null; onElegir: (x: { id: string; name: string }) => void; onCancelar: () => void }) => (
    <div data-testid="buscador-de-anotador">
      <span>Busca quién anota {p.grupo}</span>
      <span>{p.motivoParaNoElegir({ id: 'u-ana', name: 'Ana' }) ?? 'sin motivo'}</span>
      <button type="button" onClick={() => p.onElegir({ id: 'u-padre', name: 'Rodrigo' })}>Elegir Rodrigo</button>
      <button type="button" onClick={p.onCancelar}>Cancelar</button>
    </div>
  ),
}))

import { CambiarAnotadorSheet } from '../components/CambiarAnotadorSheet'
import type { UseCambiarAnotadorReturn } from '../hooks/useCambiarAnotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const tarjeta: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: null, rondaId: 'r1', codigo: 'ABC', cerrada: false, esDemo: false,
  jugadores: ['Juan'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }], cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }],
  formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' },
}

function cambio(p: Partial<UseCambiarAnotadorReturn> = {}): UseCambiarAnotadorReturn {
  return {
    tarjeta, elegido: null, envio: { estado: 'listo' }, abrir: vi.fn(), cerrar: vi.fn(), elegir: vi.fn(), otro: null,
    elegirOtro: vi.fn(), motivoParaNoElegir: (x) => (x.id === 'u-ana' ? 'Juega en otra salida' : null), confirmar: vi.fn(async () => {}), ...p,
  }
}

describe('CambiarAnotadorSheet · otro usuario de Golfers+', () => {
  it('abre el buscador; elegir llama a elegirOtro y lo cierra; el motivo es el del hook', () => {
    const c = cambio()
    render(<CambiarAnotadorSheet cambio={c} userId="u-org" />)
    fireEvent.click(screen.getByRole('button', { name: 'Otro usuario de Golfers+…' }))
    expect(screen.getByText('Busca quién anota Grupo 1')).toBeTruthy()
    expect(screen.getByText('Juega en otra salida')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Elegir Rodrigo' }))
    expect(c.elegirOtro).toHaveBeenCalledWith({ id: 'u-padre', name: 'Rodrigo' })
    expect(screen.queryByTestId('buscador-de-anotador')).toBeNull()
  })

  it('la cuenta elegida queda como opción marcada y el botón dice a quién se le pasa', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ otro: { id: 'u-padre', name: 'Rodrigo' }, elegido: 'u-padre' })} userId="u-org" />)
    const grupo = screen.getByRole('group', { name: 'Quién anota' })
    expect(within(grupo).getByRole('button', { name: /Rodrigo/, pressed: true })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pasarle la tarjeta a Rodrigo' })).toBeTruthy()
  })

  it('el anotador vigente que no juega aparece con su nombre y no se puede elegir', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, anotador: { userId: 'u-padre', nombre: 'Rodrigo' } } })} userId="u-org" />)
    expect(screen.getByText('Anota Rodrigo')).toBeTruthy()
    const opcion = within(screen.getByRole('group', { name: 'Quién anota' })).getByRole('button', { name: /Rodrigo/ }) as HTMLButtonElement
    expect(opcion.disabled).toBe(true)
  })
})
