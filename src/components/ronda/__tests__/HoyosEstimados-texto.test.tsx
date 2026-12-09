/**
 * El aviso de hoyos estimados de la ronda libre dice exactamente lo mismo que antes de mover
 * su texto a `@/golf/core/textos-hoyos-estimados` (que ahora comparte con Mi Golf).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HoyosEstimados } from '../HoyosEstimados'
import type { HoyoEstimado } from '@/golf/core/ajuste-whs'

const base = { scores: { 17: 4, 18: 5 }, parMap: { 17: 4, 18: 5 }, correcciones: {}, onCorregir: () => {} }
const parrafo = () => screen.getByRole('heading', { level: 3 }).nextElementSibling!.textContent

describe('HoyosEstimados · texto de la ronda libre', () => {
  it('varios, editable', () => {
    const estimados: HoyoEstimado[] = [{ hoyo: 17, motivo: 'concedido' } as HoyoEstimado, { hoyo: 18, motivo: 'ganado_sin_terminar' } as HoyoEstimado]
    render(<HoyosEstimados {...base} estimados={estimados} editable historialHref={null} />)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('2 hoyos estimados')
    expect(parrafo()).toBe('Hoyos que no terminaste o no jugaste. Para tu índice cuentan con la regla WHS. Si los jugaste igual, anota tu score real antes de guardar.')
  })

  it('uno, ya guardado (corrige en el historial)', () => {
    render(<HoyosEstimados {...base} estimados={[{ hoyo: 17, motivo: 'concedido' } as HoyoEstimado]} editable={false} historialHref="/perfil/historial" />)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Hoyo estimado')
    expect(parrafo()).toBe('Un hoyo que no terminaste o no jugaste. Para tu índice cuentan con la regla WHS. Si los jugaste igual, puedes corregirlos en tu historial.')
  })
})
