import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useEnviarAlReconectar } from './useEnviarAlReconectar'
import type { ConexionScorer } from './useRondaGrupoData'

type P = { loading: boolean; conexion: ConexionScorer; hasUnsaved: boolean; golpesSinSubir: boolean }

describe('useEnviarAlReconectar', () => {
  it('cargando o sin servidor no envía; al volver el servidor con pendientes de antes de la recarga, envía', () => {
    const enviar = vi.fn(async () => {})
    const { rerender } = renderHook((p: P) => useEnviarAlReconectar({ ...p, enviar }), {
      initialProps: { loading: true, conexion: 'sin_conexion', hasUnsaved: false, golpesSinSubir: true },
    })
    rerender({ loading: false, conexion: 'sin_conexion', hasUnsaved: false, golpesSinSubir: true })
    expect(enviar).not.toHaveBeenCalled()
    rerender({ loading: false, conexion: 'ok', hasUnsaved: false, golpesSinSubir: true })
    expect(enviar).toHaveBeenCalledTimes(1)
  })
  it('sin nada pendiente no envía; un golpe nuevo con la conexión igual no re-dispara (lo envía el debounce)', () => {
    const enviar = vi.fn(async () => {})
    const { rerender } = renderHook((p: P) => useEnviarAlReconectar({ ...p, enviar }), {
      initialProps: { loading: false, conexion: 'ok', hasUnsaved: false, golpesSinSubir: false },
    })
    rerender({ loading: false, conexion: 'ok', hasUnsaved: true, golpesSinSubir: false })
    expect(enviar).not.toHaveBeenCalled()
  })
})
