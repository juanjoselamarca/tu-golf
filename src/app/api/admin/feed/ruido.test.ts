import { describe, it, expect } from 'vitest'
import { EVENTOS_DEL_EMBUDO } from '@/app/ronda-libre/nueva/hooks/embudo-de-nueva-ronda'
import { RUIDO_DEL_FEED } from './ruido'

describe('RUIDO_DEL_FEED', () => {
  it('saca las visitas y los pasos intermedios de Nueva ronda', () => {
    expect([...RUIDO_DEL_FEED].sort()).toEqual(
      ['nueva_ronda_abierta', 'nueva_ronda_cancha_elegida', 'nueva_ronda_jugador_agregado', 'nueva_ronda_paso_2_abierto', 'page_view'],
    )
  })

  it('la ronda creada se sigue viendo', () => {
    expect(RUIDO_DEL_FEED).not.toContain(EVENTOS_DEL_EMBUDO.creada)
  })
})
