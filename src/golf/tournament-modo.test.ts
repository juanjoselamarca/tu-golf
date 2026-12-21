import { describe, expect, it } from 'vitest'
import { createInitialConfig } from '@/lib/draft/initial-config'
import { deepMergeConfig } from '@/lib/draft/deep-merge-config'
import { tournamentConfigSchema } from '@/lib/draft/schema'
import { conModoElegido, modoSinElegir } from './tournament-modo'
import { validateGolfRules } from './tournament-config-validator'

const faltaModo = (c: Parameters<typeof validateGolfRules>[0]) => validateGolfRules(c).errors.some((e) => e.code === 'modo_required')

describe('Gross o Neto: obligatorio y sin elegir al partir', () => {
  it('un borrador nuevo parte sin modo, es válido para guardarse y no se puede crear', () => {
    const c = createInitialConfig()
    expect(modoSinElegir(c)).toBe(true)
    expect(tournamentConfigSchema.safeParse(c).success).toBe(true)
    expect(faltaModo(c)).toBe(true)
    expect(validateGolfRules(c).isReadyToCreate).toBe(false)
  })

  it('elegir cualquiera de los dos lo resuelve, también Gross, que es el valor guardado', () => {
    for (const modo of ['gross', 'neto'] as const) {
      const c = deepMergeConfig(createInitialConfig(), { modo })
      expect(modoSinElegir(c)).toBe(false)
      expect(c.modo).toBe(modo)
      expect(faltaModo(c)).toBe(false)
    }
  })

  it('otro cambio no lo da por elegido, y elegirlo conserva lo demás que falta confirmar', () => {
    const c = deepMergeConfig(createInitialConfig(), { name: 'Copa', format: 'match_play' })
    expect(modoSinElegir(c)).toBe(true)
    expect(validateGolfRules(c).warnings.some((w) => w.code === 'match_play_typically_neto')).toBe(false)
    const conOtra = { ...c, pending_confirmations: [...c.pending_confirmations, 'format'] }
    expect(deepMergeConfig(conOtra, { modo: 'neto' }).pending_confirmations).toEqual(['format'])
  })

  it('un borrador de antes, sin la marca, conserva su modo', () => {
    const viejo = { ...createInitialConfig(), pending_confirmations: [] }
    expect(faltaModo(viejo)).toBe(false)
    expect(conModoElegido(viejo)).toBe(viejo)
  })
})
