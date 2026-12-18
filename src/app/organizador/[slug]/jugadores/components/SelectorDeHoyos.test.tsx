import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SelectorDeHoyos } from './SelectorDeHoyos'
import { opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'

const opciones = opcionesDeHoyosDelTorneo('scramble')
const montar = (o: { bloqueado?: boolean; motivo?: string | null; error?: string | null } = {}) => {
  const onElegir = vi.fn()
  render(<SelectorDeHoyos opciones={opciones} actual={opciones[0]} bloqueado={!!o.bloqueado} motivo={o.motivo ?? null} guardando={false} error={o.error ?? null} onElegir={onElegir} />)
  return onElegir
}

describe('SelectorDeHoyos', () => {
  it('marca la opción actual y elegir otra avisa', () => {
    const onElegir = montar()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(opciones.length)
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Hoyos 10-18' }))
    expect(onElegir).toHaveBeenCalledWith(expect.objectContaining({ label: 'Hoyos 10-18' }))
  })

  it('bloqueado: no se puede tocar y dice cómo cambiarlo', () => {
    montar({ bloqueado: true, motivo: 'Para cambiar los hoyos, vuelve el torneo a borrador.' })
    expect((screen.getAllByRole('radio')[1] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Para cambiar los hoyos, vuelve el torneo a borrador.')).toBeTruthy()
  })

  it('bloqueado sin motivo (leyendo los grupos): no inventa uno', () => {
    montar({ bloqueado: true })
    expect(screen.queryByText(/borrador/)).toBeNull()
  })

  it('el error se anuncia', () => {
    montar({ error: 'No pudimos cambiar los hoyos. Intenta nuevamente.' })
    expect(screen.getByRole('alert').textContent).toMatch(/No pudimos/)
  })
})
