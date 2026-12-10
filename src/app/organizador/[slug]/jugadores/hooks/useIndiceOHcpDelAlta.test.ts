// @vitest-environment jsdom
import { ESCALA_DE_18 } from '@/golf/torneo/hcp-visible-del-torneo'
import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useIndiceOHcpDelAlta, MENSAJE_HCP_ENTERO, MENSAJE_HCP_SIN_INDICE } from './useIndiceOHcpDelAlta'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

const TEES: CourseTeeRow[] = [
  { id: 'azul', nombre: 'Azul', rating: 72.4, slope: 131, yardaje_total: 6600, genero: 'M' },
  { id: 'blanco', nombre: 'Blanco', rating: 70.6, slope: 127, yardaje_total: 6200, genero: 'M' },
]
const TORNEO = { tees: 'Azul', courses: { par_total: 72, slope_rating: 125, course_rating: 71 }, escala: ESCALA_DE_18 }
const args = (over: Partial<Parameters<typeof useIndiceOHcpDelAlta>[0]> = {}) => ({
  whs: true, inscrito: { tee_id: 'azul', categories: null, genero: 'M' }, torneoHcp: TORNEO, courseTees: TEES, catalogo: [], teesCargados: true, ...over,
})

describe('useIndiceOHcpDelAlta', () => {
  it('enviar con el HCP a medio escribir («+») no envía y avisa; volver a escribir quita el aviso', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.campoHcp!.onTexto('+'))
    expect(result.current.campoHcp?.aviso).toBeNull()
    let enviado = true
    act(() => { enviado = result.current.campoHcp!.validarAlEnviar() })
    expect(enviado).toBe(false)
    expect(result.current.campoHcp?.aviso).toBe(MENSAJE_HCP_ENTERO)
    act(() => result.current.campoHcp!.onTexto('+2'))
    expect(result.current.campoHcp?.aviso).toBeNull()
    act(() => { enviado = result.current.campoHcp!.validarAlEnviar() })
    expect(enviado).toBe(true)
  })

  it('escribir el índice muestra el HCP con su tee (20,4 en azul → 24)', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.setIndice('20.4'))
    expect(result.current.indiceTexto).toBe('20.4')
    expect(result.current.campoHcp?.texto).toBe('24')
    expect(result.current.campoHcp?.derivado).toBe(false)
  })

  it('escribir el HCP envía el índice que lo da, marcado como aproximado', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.campoHcp!.onTexto('24'))
    expect(result.current.indiceTexto).toBe('20.4')
    expect(result.current.campoHcp).toMatchObject({ texto: '24', derivado: true, aviso: null, bloquea: false })
  })

  it('cambiar el tee mueve lo derivado', () => {
    const { result, rerender } = renderHook((p) => useIndiceOHcpDelAlta(p), { initialProps: args() })
    act(() => result.current.campoHcp!.onTexto('24'))
    rerender(args({ inscrito: { tee_id: 'blanco', categories: null, genero: 'M' } }))
    expect(result.current.indiceTexto).not.toBe('20.4')
  })

  it('un HCP con decimales avisa y bloquea; a medio escribir bloquea sin avisar', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.campoHcp!.onTexto('14.5'))
    expect(result.current.campoHcp).toMatchObject({ aviso: MENSAJE_HCP_ENTERO, bloquea: true })
    expect(result.current.indiceTexto).toBe('')
    act(() => result.current.campoHcp!.onTexto('+'))
    expect(result.current.campoHcp).toMatchObject({ aviso: null, bloquea: true })
  })

  it('un HCP que ningún índice da avisa', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.campoHcp!.onTexto('99'))
    expect(result.current.campoHcp).toMatchObject({ aviso: MENSAJE_HCP_SIN_INDICE, bloquea: true })
  })

  it('torneo raw, sin cancha o sin tees leídos: no hay casilla HCP y el índice pasa tal cual', () => {
    for (const over of [{ whs: false }, { teesCargados: false }, { torneoHcp: { tees: 'Azul', courses: null, escala: ESCALA_DE_18 } }]) {
      const { result } = renderHook(() => useIndiceOHcpDelAlta(args(over)))
      act(() => result.current.setIndice('18'))
      expect(result.current.campoHcp).toBeNull()
      expect(result.current.indiceTexto).toBe('18')
    }
  })

  it('limpiar deja ambos vacíos y vuelve al índice', () => {
    const { result } = renderHook(() => useIndiceOHcpDelAlta(args()))
    act(() => result.current.campoHcp!.onTexto('24'))
    act(() => result.current.limpiar())
    expect(result.current.indiceTexto).toBe('')
    expect(result.current.campoHcp?.texto).toBe('')
  })
})

describe('useIndiceOHcpDelAlta — escala del HCP que se escribe', () => {
  it('copa de 9: la casilla trae su nueve («Front 9» / «Back 9») para el rótulo; a 18, nada', () => {
    const copa = renderHook(() => useIndiceOHcpDelAlta(args({ torneoHcp: { ...TORNEO, escala: { hoyos: 9, hoyoInicio: 1 } } })))
    expect(copa.result.current.campoHcp?.escala).toBe('Front 9')
    const back = renderHook(() => useIndiceOHcpDelAlta(args({ torneoHcp: { ...TORNEO, escala: { hoyos: 9, hoyoInicio: 10 } } })))
    expect(back.result.current.campoHcp?.escala).toBe('Back 9')
    const de18 = renderHook(() => useIndiceOHcpDelAlta(args()))
    expect(de18.result.current.campoHcp?.escala).toBeNull()
  })
})
