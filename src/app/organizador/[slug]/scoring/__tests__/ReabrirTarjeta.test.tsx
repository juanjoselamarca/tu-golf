// @vitest-environment jsdom
// Reabrir UNA tarjeta finalizada con el torneo en juego (LB Open): el botón en «Tarjetas» y la hoja de confirmación.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { TarjetasDeGrupo } from '../components/TarjetasDeGrupo'
import { ReabrirTarjetaSheet, TEXTO_REABRIR } from '../components/ReabrirTarjetaSheet'
import type { UseReabrirTarjetaReturn } from '../hooks/useReabrirTarjeta'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const ORG = 'u-org'
const match: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Match 1', teeTime: null, rondaId: 'r1', codigo: 'ABC123', cerrada: true, esDemo: false,
  jugadores: ['Juan', 'Pedro'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }], cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }],
  formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' },
}
const reabrirBtn = () => screen.queryByRole('button', { name: 'Reabrir la tarjeta de Match 1' })

describe('TarjetasDeGrupo: «Reabrir» en una tarjeta finalizada', () => {
  it('aparece en la finalizada con el torneo en juego (onReabrir), ≥44 px, y abre la hoja de ESE grupo', () => {
    const onReabrir = vi.fn()
    render(<TarjetasDeGrupo tarjetas={[match]} slug="lb" userId={ORG} onCambiarAnotador={vi.fn()} onReabrir={onReabrir} />)
    const b = reabrirBtn() as HTMLButtonElement
    expect(b.textContent).toBe('Reabrir')
    expect(b.style.minHeight).toBe('44px')
    // Sigue el «Ver tarjeta»; cerrada no ofrece cambiar anotador.
    expect(screen.getByRole('link', { name: 'Ver tarjeta' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Cambiar anotador/ })).toBeNull()
    fireEvent.click(b)
    expect(onReabrir).toHaveBeenCalledWith('g1')
  })

  it('no aparece en una tarjeta en curso (ahí está «Cambiar anotador»)', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...match, cerrada: false }]} slug="lb" userId={ORG} onCambiarAnotador={vi.fn()} onReabrir={vi.fn()} />)
    expect(reabrirBtn()).toBeNull()
    expect(screen.getByRole('button', { name: 'Cambiar anotador de Match 1' })).toBeTruthy()
  })

  it('no aparece sin el torneo en juego (el panel no pasa onReabrir), en demo, sin tarjeta ni sin sesión', () => {
    const { rerender } = render(<TarjetasDeGrupo tarjetas={[match]} slug="lb" userId={ORG} />)
    expect(reabrirBtn()).toBeNull()
    rerender(<TarjetasDeGrupo tarjetas={[{ ...match, esDemo: true }]} slug="lb" userId={ORG} onReabrir={vi.fn()} />)
    expect(reabrirBtn()).toBeNull()
    rerender(<TarjetasDeGrupo tarjetas={[{ ...match, codigo: null, rondaId: null }]} slug="lb" userId={ORG} onReabrir={vi.fn()} />)
    expect(reabrirBtn()).toBeNull()
    rerender(<TarjetasDeGrupo tarjetas={[match]} slug="lb" userId={null} onReabrir={vi.fn()} />)
    expect(reabrirBtn()).toBeNull()
  })
})

function reabrir(p: Partial<UseReabrirTarjetaReturn> = {}): UseReabrirTarjetaReturn {
  return { tarjeta: match, envio: { estado: 'listo' }, abrir: vi.fn(), cerrar: vi.fn(), confirmar: vi.fn(async () => {}), ...p }
}

describe('ReabrirTarjetaSheet', () => {
  it('sin tarjeta elegida no muestra nada', () => {
    render(<ReabrirTarjetaSheet reabrir={reabrir({ tarjeta: null })} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('confirma con el nombre y explica que deja de ser oficial; Reabrir confirma, Cancelar cierra', () => {
    const r = reabrir()
    render(<ReabrirTarjetaSheet reabrir={r} />)
    expect(screen.getByRole('heading', { name: '¿Reabrir Match 1?' })).toBeTruthy()
    expect(screen.getByText(TEXTO_REABRIR)).toBeTruthy()
    expect(TEXTO_REABRIR).toBe('El resultado deja de ser oficial hasta que se vuelva a finalizar.')
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    expect(r.confirmar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(r.cerrar).toHaveBeenCalled()
  })

  it('guardando: el botón queda inactivo (un doble toque no manda dos)', () => {
    const r = reabrir({ envio: { estado: 'enviando' } })
    render(<ReabrirTarjetaSheet reabrir={r} />)
    const b = screen.getByRole('button', { name: /Reabrir/ }) as HTMLButtonElement
    expect(b.disabled).toBe(true)
  })

  it('error: el mensaje va en la hoja y «Reabrir» reintenta', () => {
    const r = reabrir({ envio: { estado: 'error', mensaje: 'Sin señal. Prueba de nuevo.' } })
    render(<ReabrirTarjetaSheet reabrir={r} />)
    expect(screen.getByRole('alert').textContent).toBe('Sin señal. Prueba de nuevo.')
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    expect(r.confirmar).toHaveBeenCalledTimes(1)
  })
})
