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

  it('agotada y todavía sin leer: rearmar (vuelve la señal o la pantalla) lee de inmediato', async () => {
    let falla = true
    const leer = vi.fn(async () => falla)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(45_000)
    expect(leer).toHaveBeenCalledTimes(2)
    r.rearmar()
    await vi.advanceTimersByTimeAsync(0)
    expect(leer).toHaveBeenCalledTimes(3)
    // Sigue fallando por señal: continúa con la espera del intento 1 (30 s), no la del 0.
    await vi.advanceTimersByTimeAsync(29_999)
    expect(leer).toHaveBeenCalledTimes(3)
    falla = false
    await vi.advanceTimersByTimeAsync(1)
    expect(leer).toHaveBeenCalledTimes(4)
    // Ya leyó bien: un rearme posterior no relee.
    r.rearmar()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(4)
  })

  // P2 de #1031: `visibilitychange` dispara seguido; si cada rearme reiniciaba la espera, la lectura no llegaba nunca.
  it('rearmar con una espera armada no la pospone ni suma timers', async () => {
    const leer = vi.fn(async () => true)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    await vi.advanceTimersByTimeAsync(10_000)
    r.rearmar()
    r.rearmar()
    await vi.advanceTimersByTimeAsync(4_999)
    expect(leer).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(leer).toHaveBeenCalledTimes(1)
    // Y la serie sigue igual: la segunda a los 30 s, sin lecturas extra de los rearmes.
    await vi.advanceTimersByTimeAsync(30_000)
    expect(leer).toHaveBeenCalledTimes(2)
  })

  // Fable #1043: en segundo plano el navegador congela los timers; al volver, la espera ya venció en el reloj pero el
  // timer no disparó. Rearmar lee al tiro (y sigue la serie desde ese intento), no espera a que el timer despierte.
  it('rearmar con la espera vencida en el reloj pero sin disparar: lee de inmediato', async () => {
    let falla = true
    const leer = vi.fn(async () => falla)
    const r = crearRelecturaConEspera({ espera, leer })
    r.iniciar()
    vi.setSystemTime(Date.now() + 20_000) // el reloj avanza 20 s; el timer de 15 s no dispara
    expect(leer).toHaveBeenCalledTimes(0)
    r.rearmar()
    await vi.advanceTimersByTimeAsync(0)
    expect(leer).toHaveBeenCalledTimes(1)
    // Siguió fallando: la próxima es la del intento 1 (30 s), sin una lectura extra del timer viejo.
    await vi.advanceTimersByTimeAsync(29_999)
    expect(leer).toHaveBeenCalledTimes(1)
    falla = false
    await vi.advanceTimersByTimeAsync(1)
    expect(leer).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(leer).toHaveBeenCalledTimes(2)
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
