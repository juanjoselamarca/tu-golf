import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FedegolfVincularModal } from '../FedegolfVincularModal'
import type { FedegolfStatus } from '@/lib/data/perfil'

const SIN_VINCULO: FedegolfStatus = { vinculado: false, requiereReconexion: false, ultimoIndice: null, ultimoSync: null, sinIndiceDesde: null }

describe('FedegolfVincularModal — RUT con dígito verificador K', () => {
  it('el campo RUT abre el teclado de texto (el numérico no tiene K) y acepta la K', async () => {
    const vincular = vi.fn().mockResolvedValue(true)
    render(
      <FedegolfVincularModal open onClose={() => {}} status={SIN_VINCULO} vincular={vincular} desvincular={vi.fn()}
        submitting={false} unlinking={false} error={null} clearError={() => {}} />,
    )
    const rut = screen.getByLabelText('RUT') as HTMLInputElement
    expect(rut.getAttribute('inputmode')).not.toBe('numeric')
    expect(rut.getAttribute('autocapitalize')).toBe('characters')
    fireEvent.change(rut, { target: { value: '7.654.321-k' } })
    expect(rut.value).toBe('7.654.321-k')
    fireEvent.change(screen.getByLabelText('Clave de FedeGolf'), { target: { value: 'clave' } })
    fireEvent.keyDown(screen.getByLabelText('Clave de FedeGolf'), { key: 'Enter' })
    expect(vincular).toHaveBeenCalledWith('7.654.321-k', 'clave')
  })
})
