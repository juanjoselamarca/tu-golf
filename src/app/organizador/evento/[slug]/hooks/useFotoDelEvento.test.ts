// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn() }
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
const resize = vi.fn(async (f: File) => f)
vi.mock('@/lib/images/resize-image', () => ({ resizeImage: (f: File) => resize(f) }))
const subir = vi.fn()
vi.mock('@/lib/images/subir-con-progreso', () => ({ subirConProgreso: (...a: unknown[]) => subir(...a) }))

import { useFotoDelEvento, AVISO_SIN_CONEXION } from './useFotoDelEvento'
import { GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'

function foto(bytes: number, type = 'image/jpeg'): File {
  const f = new File(['x'], 'foto.jpg', { type })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

describe('useFotoDelEvento', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>
  beforeEach(() => { vi.clearAllMocks(); fetchSpy = vi.spyOn(globalThis, 'fetch') })
  afterEach(() => fetchSpy.mockRestore())

  it('elegir una de la galería la marca y habilita guardar; guardar la manda y vuelve al panel', async () => {
    fetchSpy.mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    expect(result.current.cambiada).toBe(false)
    act(() => result.current.elegir(GALERIA_DE_PORTADA[0].src))
    expect(result.current.cambiada).toBe(true)
    await act(() => result.current.guardar())
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/eventos/lb-open/foto')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({ url: GALERIA_DE_PORTADA[0].src })
    expect(toast.showSuccess).toHaveBeenCalledWith('Foto guardada')
    expect(router.push).toHaveBeenCalledWith('/organizador/evento/lb-open')
  })

  it('quitar manda null (vuelve la de cancha)', async () => {
    fetchSpy.mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    const { result } = renderHook(() => useFotoDelEvento('lb-open', 'https://x/y.jpg'))
    await act(() => result.current.quitar())
    expect(JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string)).toEqual({ url: null })
    expect(toast.showSuccess).toHaveBeenCalledWith('Volvió la foto de cancha')
  })

  it('una foto de más de 25 MB se rechaza antes de abrirla ni subirla, con su peso', async () => {
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(31.2 * 1024 * 1024)))
    expect(result.current.error).toBe('Esa foto pesa 31,2 MB. Elige una de hasta 25 MB.')
    expect(resize).not.toHaveBeenCalled()
    expect(subir).not.toHaveBeenCalled()
  })

  it('una foto de cámara de 8 MB se achica y sube (el tope se mide ya achicada)', async () => {
    resize.mockImplementationOnce(async () => foto(220 * 1024))
    subir.mockReturnValue({ promesa: Promise.resolve({ status: 200, body: { url: 'https://sb/eventos/e1/2.jpg' } }), cancelar: vi.fn() })
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(8 * 1024 * 1024)))
    expect(result.current.error).toBeNull()
    expect(subir).toHaveBeenCalledTimes(1)
    expect(result.current.subida).toBe('https://sb/eventos/e1/2.jpg')
  })

  it('un PNG grande achicado viaja como JPEG (tipo que el bucket acepta), no como blob sin tipo', async () => {
    resize.mockImplementationOnce(async () => new Blob(['y'], { type: 'image/jpeg' }) as unknown as File)
    subir.mockReturnValue({ promesa: Promise.resolve({ status: 200, body: { url: 'https://sb/eventos/e1/3.jpg' } }), cancelar: vi.fn() })
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(3 * 1024 * 1024, 'image/png')))
    const enviado = (subir.mock.calls[0][1] as FormData).get('file') as File
    expect(enviado.type).toBe('image/jpeg')
    expect(enviado.name).toBe('portada.jpg')
  })

  it('si no la puede decodificar devuelve la original: un PNG de 3 MB viaja tal cual, con su tipo', async () => {
    subir.mockReturnValue({ promesa: Promise.resolve({ status: 200, body: { url: 'https://sb/eventos/e1/4.png' } }), cancelar: vi.fn() })
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(3 * 1024 * 1024, 'image/png')))
    expect(((subir.mock.calls[0][1] as FormData).get('file') as File).type).toBe('image/png')
    expect(result.current.error).toBeNull()
  })

  it('achicada sigue pasándose de lo que viaja (4 MB): no se manda, aviso claro', async () => {
    resize.mockImplementationOnce(async () => foto(4.5 * 1024 * 1024))
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(9 * 1024 * 1024)))
    expect(result.current.error).toBe('No se pudo achicar esa foto. Prueba con otra.')
    expect(subir).not.toHaveBeenCalled()
  })

  it('sube con progreso y, al terminar, la deja elegida', async () => {
    let responder: (r: { status: number; body: unknown }) => void = () => {}
    subir.mockImplementation((_u: string, _f: FormData, alAvanzar: (n: number) => void) => {
      alAvanzar(40)
      return { promesa: new Promise((r) => { responder = r }), cancelar: vi.fn() }
    })
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    let p: Promise<void> = Promise.resolve()
    act(() => { p = result.current.subir(foto(2 * 1024 * 1024)) })
    await waitFor(() => expect(result.current.progreso).toBe(40))
    await act(async () => { responder({ status: 200, body: { url: 'https://sb/eventos/e1/1.jpg' } }); await p })
    expect(result.current.progreso).toBeNull()
    expect(result.current.subida).toBe('https://sb/eventos/e1/1.jpg')
    expect(result.current.elegida).toBe('https://sb/eventos/e1/1.jpg')
  })

  it('cancelar la subida vuelve a como estaba, sin aviso de error', async () => {
    const cancelar = vi.fn()
    let rechazar: (e: unknown) => void = () => {}
    subir.mockImplementation(() => ({ promesa: new Promise((_r, j) => { rechazar = j }), cancelar }))
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    let p: Promise<void> = Promise.resolve()
    act(() => { p = result.current.subir(foto(1024 * 1024)) })
    await waitFor(() => expect(subir).toHaveBeenCalled())
    act(() => result.current.cancelarSubida())
    expect(cancelar).toHaveBeenCalled()
    await act(async () => { rechazar(new DOMException('x', 'AbortError')); await p })
    expect(result.current.error).toBeNull()
    expect(result.current.progreso).toBeNull()
    expect(result.current.elegida).toBeNull()
  })

  it('sin señal al subir o al guardar: lo dice', async () => {
    subir.mockReturnValue({ promesa: Promise.resolve({ status: 0, body: null }), cancelar: vi.fn() })
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    await act(() => result.current.subir(foto(1024)))
    expect(result.current.error).toBe(AVISO_SIN_CONEXION)
    fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'))
    act(() => result.current.elegir(GALERIA_DE_PORTADA[1].src))
    await act(() => result.current.guardar())
    expect(result.current.error).toBe(AVISO_SIN_CONEXION)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('el servidor rechaza: muestra su motivo', async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'Esa foto no se puede usar.' }), { status: 400 }))
    const { result } = renderHook(() => useFotoDelEvento('lb-open', null))
    act(() => result.current.elegir(GALERIA_DE_PORTADA[1].src))
    await act(() => result.current.guardar())
    expect(result.current.error).toBe('Esa foto no se puede usar.')
  })
})
