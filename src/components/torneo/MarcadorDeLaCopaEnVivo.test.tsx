import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

let respuesta: unknown = null
let soltar: (() => void) | null = null
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoEnVivo: () => new Promise((resolve) => { soltar = () => resolve(respuesta) }),
}))
vi.mock('./MarcadorDeLaPortada', () => ({
  ALTO_TIRA_DE_LA_PORTADA_PX: 52,
  ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX: 104,
  MarcadorDeLaPortada: () => <p>marcador</p>,
}))

import { MarcadorDeLaCopaEnVivo } from './MarcadorDeLaCopaEnVivo'
import { olvidarLoUltimoDelEnVivo } from '@/hooks/useEnVivoDeLaPortada'

const copa = { lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }, marcador: { oficial: { A: 1, B: 0 } } }
afterEach(() => { cleanup(); soltar = null; olvidarLoUltimoDelEnVivo() })

/** Responde la consulta en curso (el polling la lanza después del primer render). */
async function responder() {
  await vi.waitFor(() => expect(soltar).not.toBeNull())
  soltar?.()
}

describe('MarcadorDeLaCopaEnVivo (portada del evento)', () => {
  it('mientras carga reserva el alto completo del marcador (tiras + leyenda, sin salto) y después pinta el marcador', async () => {
    respuesta = { status: 'ok', data: { copa } }
    render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    const hueco = screen.getByTestId('portada-marcador-cargando')
    expect(hueco.style.height).toBe('104px')
    expect(((hueco.firstChild as HTMLElement).firstChild as HTMLElement).style.height).toBe('52px')
    await responder()
    expect((await screen.findByTestId('portada-marcador-copa')).textContent).toBe('marcador')
    expect(screen.queryByTestId('portada-marcador-cargando')).toBeNull()
  })

  it('si la primera respuesta falla, no deja el hueco para siempre', async () => {
    respuesta = { status: 'error' }
    const { container } = render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    await responder()
    await vi.waitFor(() => expect(container.innerHTML).toBe(''))
  })

  it('un fallo pasajero sin copa previa mantiene el hueco (mismo alto): reintenta en el próximo ciclo', async () => {
    respuesta = { status: 'transient' }
    render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    await responder()
    // Se deja correr la promesa resuelta: el hueco sigue, con su alto.
    await new Promise(r => setTimeout(r, 0))
    expect(screen.getByTestId('portada-marcador-cargando').style.height).toBe('104px')
    expect(screen.queryByTestId('portada-marcador-copa')).toBeNull()
  })

  it.each(['not_found', 'sin-sesion'])('una respuesta definitiva sin copa (%s) suelta el hueco', async (status) => {
    respuesta = { status }
    const { container } = render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    await responder()
    await vi.waitFor(() => expect(container.innerHTML).toBe(''))
  })

  it('al volver atrás a la portada pinta al tiro el último marcador conocido (sin hueco gris) y lo renueva', async () => {
    respuesta = { status: 'ok', data: { copa } }
    const primera = render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    await responder()
    await screen.findByTestId('portada-marcador-copa')
    primera.unmount()
    soltar = null
    // Vuelve: el marcador está antes de que responda la nueva consulta.
    render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    expect(screen.getByTestId('portada-marcador-copa').textContent).toBe('marcador')
    expect(screen.queryByTestId('portada-marcador-cargando')).toBeNull()
    // Y la consulta sale igual (el dato guardado puede ser viejo).
    await vi.waitFor(() => expect(soltar).not.toBeNull())
  })

  it('el hueco gris deja las tiras arriba, donde van a quedar (variante B: sin rótulo)', () => {
    respuesta = { status: 'ok', data: { copa } }
    render(<MarcadorDeLaCopaEnVivo slug="otro" />)
    expect(screen.getByTestId('portada-marcador-cargando').style.paddingTop).toBe('')
  })
})
