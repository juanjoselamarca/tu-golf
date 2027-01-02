import { expect, it } from 'vitest'
import { formulaDelHcp } from './formula-del-hcp'

const datos = { slope: 128, courseRating: 71.2, par: 72 }
it('escribe la cuenta con los números de la carta; un plus va restando', () => {
  expect(formulaDelHcp(12.4, datos)).toBe('12.4 × 128 ÷ 113 + (71.2 − 72)')
  expect(formulaDelHcp(-2, datos)).toBe('(−2.0) × 128 ÷ 113 + (71.2 − 72)')
})
