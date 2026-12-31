import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { useCompartirResultado } from './useCompartirResultado'

const m = vi.hoisted(() => ({
  generar: vi.fn(async (_i: unknown, _f: unknown, variante: string) => new Blob([variante], { type: 'image/jpeg' })),
  galeria: vi.fn(async () => ({ de: 'galeria' })), propia: vi.fn(async () => ({ de: 'jugador' })), error: vi.fn(),
}))
vi.mock('@/lib/share-card/generar', () => ({ generarImagen: m.generar, ARCHIVO_DE_IMAGEN: 'golfers-resultado.jpg' }))
vi.mock('@/lib/share-card/foto', () => ({ fotoDeLaRonda: () => ({}), cargarFotoDeLaGaleria: m.galeria, cargarFotoPropia: m.propia }))
vi.mock('@/lib/error-tracking', () => ({ captureError: m.error }))

const imagen = { filas: [] } as unknown as ImagenDelResultado
const payload = { title: 'T', text: 'Ana ganó', url: 'https://x/ronda-libre/A' }
const share = vi.fn(async (_: ShareData) => {})

function Prueba({ con }: { con: ImagenDelResultado | null }) {
  const { compartir, hoja } = useCompartirResultado('A')
  return <><button onClick={() => void compartir({ payload, imagen: con })}>abrir</button>{hoja}</>
}
const abrir = (con: ImagenDelResultado | null = imagen) => { render(<Prueba con={con} />); fireEvent.click(screen.getByText('abrir')) }
const listo = () => waitFor(() => expect(screen.getByRole('button', { name: /Compartir/ })).toHaveProperty('disabled', false))

beforeEach(() => {
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  Object.assign(navigator, { share, canShare: () => true })
})
afterEach(() => { vi.clearAllMocks(); delete (navigator as { share?: unknown }).share; delete (navigator as { canShare?: unknown }).canShare })

describe('useCompartirResultado', () => {
  it('sin imagen (en juego): manda el link directo, sin abrir la hoja', async () => {
    abrir(null)
    await waitFor(() => expect(share).toHaveBeenCalledWith(payload))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('parte con la tabla y manda la que se elige, con el link en el texto', async () => {
    abrir()
    await listo()
    expect(screen.getByRole('button', { name: 'Resultado' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Foto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compartir imagen' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    const d = share.mock.calls[0][0]
    expect(d.files![0]).toMatchObject({ name: 'golfers-resultado.jpg', size: 'foto'.length })
    expect(d.text).toBe('Ana ganó https://x/ronda-libre/A')
  })
  it('mi foto: rehace las dos con ella; quitarla vuelve a la nuestra', async () => {
    abrir()
    await listo()
    fireEvent.change(screen.getByLabelText('Elegir mi foto'), { target: { files: [new File(['x'], 'yo.jpg')] } })
    await waitFor(() => expect(m.generar.mock.calls.at(-1)![1]).toEqual({ de: 'jugador' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Quitarla' }))
    await waitFor(() => expect(m.generar.mock.calls.at(-1)![1]).toEqual({ de: 'galeria' }))
  })
  it('una foto que no abre: lo dice y se sigue pudiendo compartir', async () => {
    m.propia.mockRejectedValueOnce(new Error('heic'))
    abrir()
    await listo()
    fireEvent.change(screen.getByLabelText('Elegir mi foto'), { target: { files: [new File(['x'], 'yo.heic')] } })
    expect((await screen.findByRole('alert')).textContent).toContain('Prueba con otra')
    await listo()
  })
  it('mi foto abre pero la imagen falla: vuelven las nuestras y lo dice, no desaparecen', async () => {
    abrir()
    await listo()
    m.generar.mockRejectedValueOnce(new Error('memoria'))
    fireEvent.change(screen.getByLabelText('Elegir mi foto'), { target: { files: [new File(['x'], 'yo.jpg')] } })
    expect((await screen.findByRole('alert')).textContent).toContain('Prueba con otra')
    await listo()
    expect(screen.getByRole('button', { name: 'Resultado' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Quitarla' })).toBeNull()
  })
  it('sin señal para nuestra foto: la imagen sale igual, sin foto', async () => {
    m.galeria.mockRejectedValueOnce(new Error('offline'))
    abrir()
    await listo()
    expect(m.generar.mock.calls[0][1]).toBeNull()
    expect(screen.getByRole('button', { name: 'Compartir imagen' })).toBeTruthy()
  })
  it('si la imagen falla, queda el link', async () => {
    m.generar.mockRejectedValueOnce(new Error('canvas'))
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir' }))
    await waitFor(() => expect(share).toHaveBeenCalledWith(payload))
    expect(m.error).toHaveBeenCalled()
  })
})
