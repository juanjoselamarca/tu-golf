import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import { useTeesCoherentes } from './useTeesCoherentes'
import { problemaPorTeesQueFaltan, type RivalDelCreador } from './useFormularioDeRonda'

const tee = (nombre: string, genero: string | null = null): CourseTee =>
  ({ nombre, genero, rating: 70, slope: 120, yardaje_total: 5000 }) as CourseTee
/** Ficha DAMAS de FedeGolf que publica un solo tee (Nueva Frontera, Patagonia Virgin). */
const SOLO_ROJO = [tee('rojo', 'F')]
const rival = (tees: string | null, genero: string | null): RivalDelCreador =>
  ({ id: 'r1', tipo: 'cuenta', nombre: 'Nico', telefono: '', handicap: 10, tees, profileId: 'p1', genero })

function correr(args: { rojoSinLeer?: boolean; tees: CourseTee[]; teeGlobal: string; generoDelCreador: string | null; rivales?: RivalDelCreador[] }) {
  const onTeeGlobal = vi.fn()
  const onTeeDeRival = vi.fn()
  renderHook(() => useTeesCoherentes({ recorridos: [], rivales: [], ...args, onTeeGlobal, onTeeDeRival }))
  return { onTeeGlobal, onTeeDeRival }
}

describe('useTeesCoherentes: sin un tee para quien juega, es una cancha sin tees para él', () => {
  it('creador varón en una ficha que solo publica rojo: queda como en una cancha sin tees, sin nada que elegir', () => {
    expect(correr({ tees: SOLO_ROJO, teeGlobal: 'blanco', generoDelCreador: 'M' }).onTeeGlobal).not.toHaveBeenCalled()
    expect(correr({ tees: SOLO_ROJO, teeGlobal: 'azul', generoDelCreador: 'M' }).onTeeGlobal).toHaveBeenCalledWith('blanco')
  })
  it('si él elige el rojo, se respeta; una creadora (o sin género) pasa al rojo', () => {
    expect(correr({ tees: SOLO_ROJO, teeGlobal: 'rojo', generoDelCreador: 'M' }).onTeeGlobal).not.toHaveBeenCalled()
    expect(correr({ tees: SOLO_ROJO, teeGlobal: 'blanco', generoDelCreador: 'F' }).onTeeGlobal).toHaveBeenCalledWith('rojo')
    expect(correr({ tees: SOLO_ROJO, teeGlobal: 'blanco', generoDelCreador: null }).onTeeGlobal).toHaveBeenCalledWith('rojo')
  })
  it('sin tees cargados (o ficha sin tees) no toca nada', () => {
    const r = correr({ tees: [], teeGlobal: 'blanco', generoDelCreador: 'M', rivales: [rival('azul', 'M')] })
    expect(r.onTeeGlobal).not.toHaveBeenCalled()
    expect(r.onTeeDeRival).not.toHaveBeenCalled()
  })
  it('con el rojo de damas sin leer, a quien juega desde el rojo no se le cambia el tee; a los demás sí se les corrige', () => {
    const args = { tees: [tee('azul'), tee('blanco')], teeGlobal: 'rojo', generoDelCreador: 'F' }
    const sinLeer = correr({ ...args, rojoSinLeer: true, rivales: [rival('rojo', 'F'), rival('dorado', 'M')] })
    expect(sinLeer.onTeeGlobal).not.toHaveBeenCalled()
    expect(sinLeer.onTeeDeRival.mock.calls).toEqual([[1, 'blanco']])
    // Leído y sin rojo: ahí sí no existe.
    expect(correr(args).onTeeGlobal).toHaveBeenCalledWith('blanco')
  })
  it('a un rival varón con un tee que la ficha no publica no se le pasa al rojo ni se le pide uno que no hay', () => {
    const r = correr({ tees: SOLO_ROJO, teeGlobal: 'rojo', generoDelCreador: 'F', rivales: [rival('azul', 'M')] })
    expect(r.onTeeDeRival).toHaveBeenCalledWith(0, 'blanco')
    const heredaba = correr({ tees: SOLO_ROJO, teeGlobal: 'rojo', generoDelCreador: 'F', rivales: [rival(null, 'M')] })
    expect(heredaba.onTeeDeRival.mock.calls).toEqual([[0, 'blanco']])
    const yaEsta = correr({ tees: SOLO_ROJO, teeGlobal: 'rojo', generoDelCreador: 'F', rivales: [rival('blanco', 'M')] })
    expect(yaEsta.onTeeDeRival).not.toHaveBeenCalled()
    const dama = correr({ tees: SOLO_ROJO, teeGlobal: 'rojo', generoDelCreador: 'F', rivales: [rival('azul', 'F')] })
    expect(dama.onTeeDeRival).toHaveBeenCalledWith(0, 'rojo')
  })
  it('la dama que juega con un creador sin tees sale de Rojo, no hereda el «blanco» que la ficha no publica', () => {
    const r = correr({ tees: SOLO_ROJO, teeGlobal: 'blanco', generoDelCreador: 'M', rivales: [rival(null, 'F'), rival(null, 'M')] })
    expect(r.onTeeDeRival.mock.calls).toEqual([[0, 'rojo']])
  })
  it('con otros tees para él, un varón que no hereda el rojo sigue teniendo que elegir', () => {
    const r = correr({ tees: [tee('azul'), tee('rojo', 'F')], teeGlobal: 'rojo', generoDelCreador: 'F', rivales: [rival(null, 'M')] })
    expect(r.onTeeDeRival).not.toHaveBeenCalled()
  })
  it('el formulario no deja crear sin el tee del creador', () => {
    expect(problemaPorTeesQueFaltan([], true)?.detalle).toBe('Elige tu tee.')
    expect(problemaPorTeesQueFaltan([{ nombre: 'Nico' }], true)?.detalle).toBe('Elige tu tee y el de Nico.')
    expect(problemaPorTeesQueFaltan([{ nombre: 'Nico' }])?.detalle).toBe('Elige el tee de Nico.')
  })
})

describe('useTeesCoherentes: un rojo ELEGIDO a mano sigue su color al cambiar de combinación', () => {
  const COMBINACION = [tee('azul_roja_azul'), tee('blanco_roja_azul'), tee('rojo_roja_azul')]

  it('rival varón que eligió rojo en otra combinación: queda en el rojo de la nueva, no en blanco', () => {
    const onTeeGlobal = vi.fn()
    const onTeeDeRival = vi.fn()
    renderHook(() => useTeesCoherentes({
      tees: COMBINACION, recorridos: ['Roja', 'Azul'], teeGlobal: 'blanco_roja_azul', generoDelCreador: 'M',
      rivales: [rival('rojo_roja_blanca', 'M')], onTeeGlobal, onTeeDeRival,
    }))
    expect(onTeeDeRival).toHaveBeenCalledWith(0, 'rojo_roja_azul')
  })

  it('un varón que hereda (sin tee propio) nunca recibe el rojo: el filtro de género es solo para heredar', () => {
    const r = correr({ tees: [tee('rojo', 'F'), tee('azul')], teeGlobal: 'azul', generoDelCreador: 'M', rivales: [rival(null, 'M')] })
    expect(r.onTeeDeRival).not.toHaveBeenCalled()
  })
})
