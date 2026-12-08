import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { DrivesDelEquipo } from './DrivesDelEquipo'

// Scorer del scramble en cancha (Padre-Hijo del LB Open): se lee al sol, con guante.
// DESIGN.md §4: piso absoluto de 13 px. «Drive de:» y el aviso de drives iban en 12 px (qa-design 8-dic).
describe('DrivesDelEquipo: legible al sol', () => {
  it('ni «Drive de:» ni el aviso ni el conteo bajan de 13 px', () => {
    const { container } = render(
      <DrivesDelEquipo
        jugadores={['Juan Pablo Soto', 'Juan Soto']}
        driveDelHoyo={0}
        conteo={[
          { posicion: 0, nombre: 'Juan Pablo Soto', drives: 3, faltan: 1, cumple: false },
          { posicion: 1, nombre: 'Juan Soto', drives: 4, faltan: 0, cumple: true },
        ]}
        minimo={4}
        aviso="Juan Pablo Soto necesita 1 drive más en los 3 hoyos que quedan"
        falta
        onElegir={() => {}}
        theme={SCORER_THEME}
      />,
    )
    expect(screen.getByText('Drive de:')).toBeTruthy()
    const malos: string[] = []
    container.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      const px = parseFloat(el.style.fontSize)
      if (!Number.isNaN(px) && px < 13) malos.push(`${px}px «${el.textContent?.slice(0, 30)}»`)
    })
    expect(malos).toEqual([])
  })
})
