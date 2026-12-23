// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useConfirmModal } from './useConfirmModal'

describe('useConfirmModal', () => {
  it('confirm: true al confirmar, false al cancelar, y nunca muestra campo', async () => {
    const { result } = renderHook(() => useConfirmModal())
    let p!: Promise<boolean>
    act(() => { p = result.current.confirm({ title: 't', description: 'd', campo: { etiqueta: 'x' } }) })
    expect(result.current.modalProps.isOpen).toBe(true)
    expect(result.current.modalProps.campo).toBeUndefined()
    act(() => result.current.modalProps.onConfirm())
    await expect(p).resolves.toBe(true)
    act(() => { p = result.current.confirm({ title: 't', description: 'd' }) })
    act(() => result.current.modalProps.onCancel())
    await expect(p).resolves.toBe(false)
  })

  it('pedirTexto: devuelve lo escrito, o null si cancela', async () => {
    const { result } = renderHook(() => useConfirmModal())
    let p!: Promise<string | null>
    act(() => { p = result.current.pedirTexto({ title: 't', description: 'd', campo: { etiqueta: 'Motivo' } }) })
    expect(result.current.modalProps.campo).toEqual({ etiqueta: 'Motivo' })
    act(() => result.current.modalProps.onConfirm('Conducta'))
    await expect(p).resolves.toBe('Conducta')
    act(() => { p = result.current.pedirTexto({ title: 't', description: 'd', campo: { etiqueta: 'Motivo' } }) })
    act(() => result.current.modalProps.onCancel())
    await expect(p).resolves.toBeNull()
  })
})
