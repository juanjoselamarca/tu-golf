import { describe, it, expect, vi } from 'vitest'
import {
  sincronizarIndice,
  esCambioDeIndice,
  type DepsSyncIndice,
  type CredencialesFedegolf,
} from './sincronizar-indice'
import { FedegolfError } from './http'

const AHORA = new Date('2026-10-19T12:00:00Z').getTime()
const credsBase: CredencialesFedegolf = {
  rut_encrypted: 'r',
  password_encrypted: 'p',
  activo: true,
  ultimo_sync: '2026-10-17T12:00:00Z',
  ultimo_indice: 8.3,
  sin_indice_desde: null,
}

function deps(over: Partial<DepsSyncIndice> = {}) {
  const base = {
    leerCredenciales: vi.fn().mockResolvedValue(credsBase),
    puedeConsultarFedegolf: vi.fn(async () => true),
    decrypt: vi.fn((v: string) => v),
    getIndice: vi.fn().mockResolvedValue({ rut: 'r', indice: 8.1 }),
    verificarClave: vi.fn().mockResolvedValue({ cookie: 'j' }),
    marcarClaveRechazada: vi.fn().mockResolvedValue(undefined),
    guardarSync: vi.fn().mockResolvedValue(true),
    registrarIndice: vi.fn().mockResolvedValue(undefined),
    sellarSinIndice: vi.fn().mockResolvedValue(undefined),
    reportar: vi.fn(),
    ahora: () => AHORA,
  }
  return { ...base, ...over } as typeof base
}

describe('sincronizarIndice', () => {
  it('sin fila → no_vinculado', async () => {
    const d = deps({ leerCredenciales: vi.fn().mockResolvedValue(null) })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'no_vinculado' })
  })

  it('cambio de índice → guarda (compare-and-set contra el anterior) y registra historial', async () => {
    const d = deps()
    expect(await sincronizarIndice(d)).toEqual({
      estado: 'sincronizado', indice: 8.1, indiceAnterior: 8.3, cambio: true, reconectar: false,
    })
    expect(d.guardarSync).toHaveBeenCalledWith(8.1, 8.3)
    expect(d.registrarIndice).toHaveBeenCalledWith(8.1)
  })

  it('consulta con el RUT y la clave del socio; si responde, no gasta otro login', async () => {
    const d = deps()
    await sincronizarIndice(d)
    expect(d.getIndice).toHaveBeenCalledWith('r', 'p')
    expect(d.verificarClave).not.toHaveBeenCalled()
  })

  it.each([false, true])('clave ya rechazada (forzar=%s) → requiere_reconexion sin tocar FedeGolf', async (forzar) => {
    const d = deps({ leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, activo: false }) })
    expect(await sincronizarIndice(d, { forzar })).toEqual({ estado: 'requiere_reconexion', indice: 8.3, reconectar: true })
    expect(d.getIndice).not.toHaveBeenCalled()
    expect(d.verificarClave).not.toHaveBeenCalled()
  })

  it('falla la consulta y FedeGolf rechaza la clave → la marca y pide reconectar', async () => {
    const d = deps({
      getIndice: vi.fn().mockRejectedValue(new FedegolfError('respuesta_inesperada', 'pide iniciar sesión')),
      verificarClave: vi.fn().mockRejectedValue(new FedegolfError('credenciales', 'incorrectos')),
    })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'degradado', indice: 8.3, motivo: 'credenciales', reconectar: true })
    expect(d.marcarClaveRechazada).toHaveBeenCalledWith('p')
    expect(d.guardarSync).not.toHaveBeenCalled()
  })

  it.each([
    ['la clave sirve', vi.fn().mockResolvedValue({ cookie: 'j' })],
    ['FedeGolf no pudo confirmarla', vi.fn().mockRejectedValue(new FedegolfError('no_disponible', 'timeout'))],
  ])('falla la consulta pero %s → degradado, sin marcar la clave', async (_caso, verificarClave) => {
    const d = deps({ getIndice: vi.fn().mockRejectedValue(new FedegolfError('respuesta_inesperada', 'x')), verificarClave })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'degradado', indice: 8.3, motivo: 'respuesta_inesperada', reconectar: false })
    expect(d.marcarClaveRechazada).not.toHaveBeenCalled()
    expect(d.reportar).toHaveBeenCalledWith(expect.any(FedegolfError), 'get_indice')
  })

  it('índice igual → guarda sync pero no registra historial', async () => {
    const d = deps({ getIndice: vi.fn().mockResolvedValue({ rut: 'r', indice: 8.3 }) })
    expect(await sincronizarIndice(d)).toMatchObject({ estado: 'sincronizado', cambio: false })
    expect(d.guardarSync).toHaveBeenCalledWith(8.3, 8.3)
    expect(d.registrarIndice).not.toHaveBeenCalled()
  })

  it('carrera: otro proceso ya escribió (compare-and-set falla) → sin historial duplicado', async () => {
    const d = deps({ guardarSync: vi.fn().mockResolvedValue(false) })
    expect(await sincronizarIndice(d)).toMatchObject({ estado: 'sincronizado', indice: 8.1, cambio: false })
    expect(d.registrarIndice).not.toHaveBeenCalled()
  })

  it('dentro del cooldown → cacheado sin tocar FedeGolf ni consumir el freno', async () => {
    const d = deps({ leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, ultimo_sync: '2026-10-19T11:00:00Z' }) })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'cacheado', indice: 8.3, sinIndice: false, reconectar: false })
    expect(d.getIndice).not.toHaveBeenCalled()
    expect(d.puedeConsultarFedegolf).not.toHaveBeenCalled()
  })

  it('cacheado tras un "sin índice" → lo dice (no es "ya está actualizado")', async () => {
    const d = deps({ leerCredenciales: vi.fn().mockResolvedValue({
      ...credsBase, ultimo_sync: '2026-10-19T11:00:00Z', sin_indice_desde: '2026-10-10T09:00:00Z',
    }) })
    expect(await sincronizarIndice(d)).toMatchObject({ estado: 'cacheado', indice: 8.3, sinIndice: true })
  })

  it('freno de reintentos activo → degradado (no "ya está actualizado") sin tocar FedeGolf', async () => {
    const d = deps({ puedeConsultarFedegolf: vi.fn(async () => false) })
    expect(await sincronizarIndice(d)).toEqual({
      estado: 'degradado', indice: 8.3, motivo: 'no_disponible', reconectar: false,
    })
    expect(d.decrypt).not.toHaveBeenCalled()
    expect(d.getIndice).not.toHaveBeenCalled()
  })

  it('forzar (cron) ignora cooldown y freno', async () => {
    const d = deps({
      leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, ultimo_sync: '2026-10-19T11:00:00Z' }),
      puedeConsultarFedegolf: vi.fn(async () => false),
    })
    expect(await sincronizarIndice(d, { forzar: true })).toMatchObject({ estado: 'sincronizado', indice: 8.1 })
    expect(d.puedeConsultarFedegolf).not.toHaveBeenCalled()
  })

  it('regresión B1: FedeGolf caído → degradado con el último índice, sin persistir', async () => {
    const d = deps({ getIndice: vi.fn().mockRejectedValue(new FedegolfError('no_disponible', 'timeout')) })
    expect(await sincronizarIndice(d)).toEqual({
      estado: 'degradado', indice: 8.3, motivo: 'no_disponible', reconectar: false,
    })
    expect(d.guardarSync).not.toHaveBeenCalled()
    expect(d.verificarClave).not.toHaveBeenCalled()
    expect(d.reportar).toHaveBeenCalledWith(expect.any(FedegolfError), 'get_indice')
  })

  it('error no tipado al leer el índice → degradado respuesta_inesperada', async () => {
    const d = deps({ getIndice: vi.fn().mockRejectedValue(new Error('boom')) })
    expect(await sincronizarIndice(d)).toMatchObject({ estado: 'degradado', motivo: 'respuesta_inesperada' })
  })

  it('no se puede descifrar (clave de cifrado mal configurada) → degradado, sin desvincular', async () => {
    const d = deps({ decrypt: vi.fn(() => { throw new Error('bad decrypt') }) })
    expect(await sincronizarIndice(d)).toEqual({
      estado: 'degradado', indice: 8.3, motivo: 'credenciales_almacenadas', reconectar: false,
    })
    expect(d.reportar).toHaveBeenCalledWith(expect.any(Error), 'decrypt_credenciales')
    expect(d.getIndice).not.toHaveBeenCalled()
  })

  it('FedeGolf dice "sin índice" con caché → sin_indice, conserva el último índice y sella el cooldown', async () => {
    const d = deps({ getIndice: vi.fn().mockResolvedValue({ rut: 'r', indice: null }) })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'sin_indice', indice: 8.3, reconectar: false })
    expect(d.guardarSync).not.toHaveBeenCalled()
    expect(d.registrarIndice).not.toHaveBeenCalled()
    expect(d.sellarSinIndice).toHaveBeenCalledWith(null)
    // Respuesta sana de FedeGolf: no es una falla que ensucie error_logs.
    expect(d.reportar).not.toHaveBeenCalled()
  })

  it('"sin índice" sin caché previo → sin_indice con índice null', async () => {
    const d = deps({
      leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, ultimo_indice: null }),
      getIndice: vi.fn().mockResolvedValue({ rut: 'r', indice: null }),
    })
    expect(await sincronizarIndice(d)).toEqual({ estado: 'sin_indice', indice: null, reconectar: false })
    expect(d.guardarSync).not.toHaveBeenCalled()
  })

  it('primer índice (sin caché) → cambio y registra', async () => {
    const d = deps({ leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, ultimo_indice: null, ultimo_sync: null }) })
    expect(await sincronizarIndice(d)).toMatchObject({ estado: 'sincronizado', indice: 8.1, indiceAnterior: null, cambio: true })
    expect(d.registrarIndice).toHaveBeenCalledWith(8.1)
  })
})

describe('esCambioDeIndice', () => {
  it.each([
    [8.1, 8.3, true],
    [8.3, 8.3, false],
    [null, 8.3, false],
    [8.1, null, true],
    [null, null, false],
  ])('%s vs %s → %s', (nuevo, anterior, esperado) => {
    expect(esCambioDeIndice(nuevo, anterior)).toBe(esperado)
  })
})

describe('sincronizarIndice — período "sin índice"', () => {
  it('ya marcado → conserva la fecha de inicio del período', async () => {
    const d = deps({
      leerCredenciales: vi.fn().mockResolvedValue({ ...credsBase, sin_indice_desde: '2026-10-10T09:00:00Z' }),
      getIndice: vi.fn().mockResolvedValue({ rut: 'r', indice: null }),
    })
    await sincronizarIndice(d)
    expect(d.sellarSinIndice).toHaveBeenCalledWith('2026-10-10T09:00:00Z')
  })
})
