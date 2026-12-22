import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }))

import { useNavegarDelMotor } from './navegar-del-motor'

describe('useNavegarDelMotor (la única salida de los motores del scorer de grupo)', () => {
  it('sin inyectar: el router de siempre (push, o replace si se pide)', () => {
    const { result } = renderHook(() => useNavegarDelMotor())
    result.current('/a', { motivo: 'cierre' })
    result.current('/b', { motivo: 'redirigir', reemplazar: true })
    expect(push).toHaveBeenCalledWith('/a')
    expect(replace).toHaveBeenCalledWith('/b')
  })

  it('sin inyectar: estable entre renders aunque el router cambie de identidad (la carga no se repite)', () => {
    const { result, rerender } = renderHook(() => useNavegarDelMotor())
    const primero = result.current
    rerender()
    expect(result.current).toBe(primero)
  })

  it('inyectado: decide quien monta el motor; el router no se toca', () => {
    push.mockClear()
    const navegar = vi.fn()
    const { result } = renderHook(() => useNavegarDelMotor(navegar))
    result.current('/x', { motivo: 'cierre' })
    expect(navegar).toHaveBeenCalledWith('/x', { motivo: 'cierre' })
    expect(push).not.toHaveBeenCalled()
  })

  it('ningún otro hook de score-grupo/hooks usa el router directo (un motor nunca navega por encima del otro)', () => {
    const dir = __dirname
    const conRouter = readdirSync(dir)
      .filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'navegar-del-motor.ts')
      .filter(f => /useRouter|router\.(push|replace)|window\.location/.test(readFileSync(join(dir, f), 'utf8')))
    expect(conRouter).toEqual([])
  })
})
