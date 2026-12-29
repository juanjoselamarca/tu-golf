// #1236: una jugadora en un tee cuyo rating es solo de varones. El suyo, si existe, está en la carta de DAMAS hermana
// (12 fichas en prod, 25-dic); si no existe en ninguna, la ronda no tiene rating y no aporta diferencial (86 fichas).
import { describe, expect, it, vi } from 'vitest'
import { resolverRatingsDeLaFicha, type CartaHermana } from './course-tees'
import type { TeeRow } from '@/golf/courses/tee-resolver'

const tee = (nombre: string, genero: 'M' | 'F', rating: number, slope: number): TeeRow => ({
  nombre, genero, rating, slope,
  front_course_rating: null, front_slope_rating: null, back_course_rating: null, back_slope_rating: null,
})

const VARONES = [tee('azul', 'M', 73.3, 136), tee('blanco', 'M', 71.6, 129)]
const hermana = (tees: TeeRow[]): CartaHermana => ({ tees: tees as CartaHermana['tees'], fichaId: 'ficha-damas', tieneHoyos: true })

describe('resolverRatingsDeLaFicha: rating del género del jugador (#1236)', () => {
  it('jugadora en azul de una ficha VARONES: usa el azul de damas de la carta hermana', async () => {
    const leer = vi.fn(async () => hermana([tee('azul', 'F', 78.1, 140)]))
    const r = await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'azul', 18, 'F', leer)
    expect(r).toMatchObject({ cr: 78.1, slope: 140, fichaDeLosHoyos: 'ficha-damas' })
  })

  it('jugadora en azul sin rating de damas en ninguna carta: sin rating (no el de varones)', async () => {
    const leer = vi.fn(async () => hermana([tee('rojo', 'F', 72.3, 124)]))
    expect(await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'azul', 18, 'F', leer)).toBeNull()
  })

  it('jugadora sin carta hermana: sin rating', async () => {
    const leer = vi.fn(async (): Promise<CartaHermana> => ({ tees: [], fichaId: null, tieneHoyos: false }))
    expect(await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'blanco', 18, 'F', leer)).toBeNull()
  })

  it('varón en azul de su ficha: el suyo, sin leer la hermana', async () => {
    const leer = vi.fn(async () => hermana([]))
    expect(await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'azul', 18, 'M', leer)).toMatchObject({ cr: 73.3 })
    expect(leer).not.toHaveBeenCalled()
  })

  it('sin género: como siempre, el rating de la ficha y sin leer la hermana', async () => {
    const leer = vi.fn(async () => hermana([tee('azul', 'F', 78.1, 140)]))
    expect(await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'azul', 18, null, leer)).toMatchObject({ cr: 73.3 })
    expect(leer).not.toHaveBeenCalled()
  })

  it('una lectura fallida de la hermana no inventa un rating', async () => {
    const leer = vi.fn(async (): Promise<CartaHermana> => { throw new Error('red') })
    expect(await resolverRatingsDeLaFicha(VARONES, 'ficha-varones', 'azul', 18, 'F', leer)).toBeNull()
  })
})
