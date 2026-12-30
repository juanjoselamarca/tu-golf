// @vitest-environment jsdom
/** Regresión: con la señal cortada, guardar el cupo no avisaba nada y dejaba una promesa rechazada suelta. */
import { it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useCupo } from './useCupo'

it('sin conexión: avisa, devuelve false y conserva el cupo', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  const { result } = renderHook(() => useCupo({ slug: 's', initialMax: 12 }))
  let guardado: boolean | undefined
  await act(async () => { guardado = await result.current.save(20) })
  expect(guardado).toBe(false)
  expect(toast.showError).toHaveBeenCalledWith('No se pudo actualizar el cupo', 'Revisa tu conexión e intenta de nuevo.')
  expect(result.current.maxPlayers).toBe(12)
  expect(result.current.saving).toBe(false)
})
