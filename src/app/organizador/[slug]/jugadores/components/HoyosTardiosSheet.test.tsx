// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, cleanup, within } from '@testing-library/react'
import { HoyosTardiosSheet } from './HoyosTardiosSheet'
import { MS_ANTES_DE_ARMAR } from '@/components/ronda/HojaDelScorer'
import type { EnvioTardio } from '@/lib/data/tournaments/golpes-tardios'

afterEach(cleanup)

const ENVIO: EnvioTardio = {
  clave: 'r1:u-diego', vistos: [{ id: 'gt1', actual: 5 }, { id: 'gt2', actual: null }, { id: 'gt3', actual: null }], rondaId: 'r1', codigo: 'TARD01', grupoId: 'g2', grupoNombre: 'Salida 2', deUserId: 'u-diego', deNombre: 'Diego',
  tarjetaEnCurso: true, llegoAt: '2026-12-10T14:05:00Z',
  hoyos: [
    {
      hoyo: 5,
      ahora: [{ nombre: 'Pérez', golpes: 4, cambia: false }, { nombre: 'Ross', golpes: 5, cambia: false }],
      llego: [{ nombre: 'Pérez', golpes: 4, cambia: false }, { nombre: 'Ross', golpes: 4, cambia: true }],
    },
    {
      hoyo: 6,
      ahora: [{ nombre: 'Pérez', golpes: null, cambia: false }, { nombre: 'Ross', golpes: null, cambia: false }],
      llego: [{ nombre: 'Pérez', golpes: 4, cambia: true }, { nombre: 'Ross', golpes: 3, cambia: true }],
    },
  ],
}

const armar = () => act(() => new Promise(r => setTimeout(r, MS_ANTES_DE_ARMAR + 20)))
const filaDe = (hoyo: string) => screen.getByRole('rowheader', { name: hoyo }).closest('tr') as HTMLElement
const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

describe('HoyosTardiosSheet', () => {
  it('dice de qué salida y de qué teléfono, y muestra Ahora contra Llegó por hoyo', () => {
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false} onResolver={vi.fn()} onCerrar={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Hoyos que llegaron tarde' })).toBeTruthy()
    expect(screen.getByText('Salida 2 · del teléfono de Diego')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Ahora' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Llegó' })).toBeTruthy()
    const [ahora5, llego5] = within(filaDe('Hoyo 5')).getAllByRole('cell')
    expect(texto(ahora5)).toBe('Pérez 4 · Ross 5')
    expect(texto(llego5)).toBe('Pérez 4 · Ross 4')
    const [ahora6, llego6] = within(filaDe('Hoyo 6')).getAllByRole('cell')
    expect(texto(ahora6)).toBe('–')
    expect(texto(llego6)).toBe('Pérez 4 · Ross 3')
  })

  it('botones de al menos 44 px', () => {
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false} onResolver={vi.fn()} onCerrar={vi.fn()} />)
    for (const nombre of ['Descartar', 'Usar lo que llegó']) {
      expect(parseInt(screen.getByRole('button', { name: nombre }).style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    }
    const x = screen.getByRole('button', { name: 'Cerrar' })
    expect(parseInt(x.style.width, 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(x.style.height, 10)).toBeGreaterThanOrEqual(44)
  })

  it('Usar: resuelve con usar=true y cierra', async () => {
    const onResolver = vi.fn(async () => ({ estado: 'ok' as const, accion: 'usado' as const, omitidos: [], cambiados: [], aviso: null }))
    const onCerrar = vi.fn()
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false} onResolver={onResolver} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Usar lo que llegó' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalledTimes(1))
    expect(onResolver).toHaveBeenCalledWith(ENVIO, true)
  })

  it('Descartar: resuelve con usar=false', async () => {
    const onResolver = vi.fn(async () => ({ estado: 'ok' as const, accion: 'descartado' as const, omitidos: [], cambiados: [], aviso: null }))
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false} onResolver={onResolver} onCerrar={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(onResolver).toHaveBeenCalledWith(ENVIO, false))
  })

  it('hoyos dados sin usar: dice cuáles y la hoja queda abierta para descartarlos', async () => {
    const aviso = 'El hoyo 6 ya se dio por ganado: no se usó. Descártalo o corrige el hoyo en la tarjeta.'
    const onCerrar = vi.fn()
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false}
      onResolver={vi.fn(async () => ({ estado: 'ok' as const, accion: 'usado' as const, omitidos: [6], cambiados: [], aviso }))} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Usar lo que llegó' }))
    expect((await screen.findByRole('status')).textContent).toBe(aviso)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('un rechazo deja el aviso y la hoja abierta', async () => {
    const mensaje = 'Ese equipo ya terminó su tarjeta. Descarta lo que llegó o reabre el equipo.'
    const onCerrar = vi.fn()
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false}
      onResolver={vi.fn(async () => ({ estado: 'error' as const, motivo: 'equipo_terminado' as const, mensaje }))} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Usar lo que llegó' }))
    expect((await screen.findByRole('alert')).textContent).toBe(mensaje)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('mientras se guarda los botones no responden', () => {
    const onResolver = vi.fn()
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo onResolver={onResolver} onCerrar={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Usar lo que llegó' }))
    expect(onResolver).not.toHaveBeenCalled()
  })

  it('tarjeta cerrada: solo Descartar, y lo explica', () => {
    render(<HoyosTardiosSheet envio={{ ...ENVIO, tarjetaEnCurso: false }} resolviendo={false} onResolver={vi.fn()} onCerrar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Usar lo que llegó' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeTruthy()
    expect(screen.getByText('Esta tarjeta ya se cerró: solo puedes descartar lo que llegó.')).toBeTruthy()
  })

  it('sin nombre de quien anotó, no deja el hueco', () => {
    render(<HoyosTardiosSheet envio={{ ...ENVIO, deNombre: null }} resolviendo={false} onResolver={vi.fn()} onCerrar={vi.fn()} />)
    expect(screen.getByText('Salida 2 · del teléfono del anotador anterior')).toBeTruthy()
  })

  it('la X cierra (una vez armada la hoja)', async () => {
    const onCerrar = vi.fn()
    render(<HoyosTardiosSheet envio={ENVIO} resolviendo={false} onResolver={vi.fn()} onCerrar={onCerrar} />)
    await armar()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})
