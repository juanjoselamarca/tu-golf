// «Editar torneo»: la fila que se guarda. El hoyo de salida pasa por la regla del motor y el formato va a las dos
// columnas (formato_juego manda en el motor).
import { describe, it, expect } from 'vitest'
import { filaDeLaEdicion, type EdicionDelTorneo } from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', holeCount: 9, hoyoInicio: 10, tees: 'blanco',
  useHandicap: true, coverImageUrl: null, dateStart: '2026-12-10',
}

describe('filaDeLaEdicion', () => {
  it('scramble de 9 por el 10 → hoyo_inicio 10, formato en format y formato_juego', () => {
    expect(filaDeLaEdicion(base)).toMatchObject({ hole_count: 9, hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble' })
  })

  it('un 10 que el motor no juega se guarda como 1', () => {
    expect(filaDeLaEdicion({ ...base, holeCount: 18 }).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, format: 'match_play' }).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, hoyoInicio: null }).hoyo_inicio).toBe(1)
  })
})
