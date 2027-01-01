import { describe, expect, it } from 'vitest'
import { inicialesDelDuelo } from './match-play'

describe('inicialesDelDuelo: la letra de la tira distingue a los dos', () => {
  it.each([
    ['Max Undurraga', 'Juan Lamarca', ['M', 'J']],
    ['Pedro Fuentes', 'Pablo Fuentes', ['Pe', 'Pa']],
    ['Juan Lamarca', 'Juan Undurraga', ['JL', 'JU']],
    ['Juan Pablo Soto', 'Juan Pedro Ruiz', ['JS', 'JR']],
    ['ángel', 'Ana', ['Á', 'A']],
    ['J', 'Juan', ['J', 'Ju']],
    ['Juan', 'Juan', ['J', 'J']],
    ['', ' ', ['A', 'B']],
  ])('%s vs %s', (a, b, esperado) => {
    expect(inicialesDelDuelo(a, b)).toEqual(esperado)
  })
})
