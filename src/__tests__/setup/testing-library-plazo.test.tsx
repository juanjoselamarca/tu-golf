import { describe, it, expect } from 'vitest'
import { getConfig } from '@testing-library/react'
import { PLAZO_TESTING_LIBRARY_MS } from './testing-library-plazo'

describe('plazo de testing-library en la suite', () => {
  it('waitFor/findBy esperan 5 s, no el segundo por defecto', () => {
    expect(PLAZO_TESTING_LIBRARY_MS).toBe(5000)
    expect(getConfig().asyncUtilTimeout).toBe(PLAZO_TESTING_LIBRARY_MS)
  })
})
