import { describe, it, expect, vi } from 'vitest'
import { cerrarSinFrenos } from './tarjeta-congelada'

describe('cerrarSinFrenos: el cierre (botón y hoja de confirmación) re-chequea los frenos al tocar', () => {
  it('sin frenos: cierra', () => {
    const cerrar = vi.fn(); const alFrenar = vi.fn()
    cerrarSinFrenos([() => false, () => false], cerrar, alFrenar)
    expect(cerrar).toHaveBeenCalledTimes(1)
    expect(alFrenar).not.toHaveBeenCalled()
  })
  it('un freno salta (p. ej. un hoyo quedó vacío con la hoja abierta): no cierra y cierra la hoja', () => {
    const cerrar = vi.fn(); const alFrenar = vi.fn(); const segundo = vi.fn(() => false)
    cerrarSinFrenos([() => true, segundo], cerrar, alFrenar)
    expect(cerrar).not.toHaveBeenCalled()
    expect(alFrenar).toHaveBeenCalledTimes(1)
    // El primero que frena ya avisó y llevó al hoyo: el resto no se evalúa (un aviso a la vez).
    expect(segundo).not.toHaveBeenCalled()
  })
})
