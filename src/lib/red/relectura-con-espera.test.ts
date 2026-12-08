import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { crearRelecturaConEspera } from './relectura-con-espera'

const ESPERAS = [15_000, 30_000]
const espera = (n: number) => ESPERAS[n] ?? null

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('crearRelecturaConEspera', () => {
  it('relee con las esperas dadas mientras falle por señal y se detiene al agotarlas', async () => {
    const leer = vi.fn(async () => true)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(14_999)
    expect(leer).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(leer).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(leer).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(2) // tope
  })

  it('agotada y todavía sin leer: rearmar (vuelve la señal o la pantalla) empieza otra vez desde el intento 0', async () => {
    let falla = true
    const leer = vi.fn(async () => falla)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(45_000)
    expect(leer).toHaveBeenCalledTimes(2)
    falla = false
    r.rearmar()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(leer).toHaveBeenCalledTimes(3)
    // Ya leyó bien: un rearme posterior no relee.
    r.rearmar()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(3)
  })

  it('rearmar a mitad de las esperas reinicia desde el intento 0 (no suma timers)', async () => {
    const leer = vi.fn(async () => true)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(10_000)
    r.rearmar()
    r.rearmar()
    await vi.advanceTimersByTimeAsync(14_999)
    expect(leer).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(leer).toHaveBeenCalledTimes(1)
  })

  it('sin iniciar, o terminada por falla permanente, rearmar no hace nada; cancelar corta la espera', async () => {
    const leer = vi.fn(async () => false)
    const r = crearRelecturaConEspera({ espera, leer })
    r.rearmar()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(0)
    r.iniciar()
    r.cancelar()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(0)
  })

  it('no pisa una lectura en vuelo', async () => {
    let soltar: (v: boolean) => void = () => {}
    const leer = vi.fn(() => new Promise<boolean>((res) => { soltar = res }))
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(leer).toHaveBeenCalledTimes(1)
    r.rearmar() // en vuelo: se ignora
    soltar(false)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(1)
  })
})
