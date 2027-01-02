import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PantallaDeNuevaRonda } from '@/lib/interruptores'

const base = vi.hoisted(() => ({
  lectura: { data: null as unknown, error: null as unknown }, escritura: { error: null as unknown },
  sinCliente: false, revienta: false, completa: true, pasos: [] as unknown[][],
}))
const captureError = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/error-tracking', () => ({ captureError }))
// La guarda es la de verdad; acá solo se pone si la pantalla de dos pasos está completa, valga lo que valga hoy la constante.
vi.mock('@/lib/interruptores', async original => {
  const real = await original<typeof import('@/lib/interruptores')>()
  return { ...real, pantallaHabilitada: (valor: PantallaDeNuevaRonda) => real.pantallaHabilitada(valor, base.completa) }
})
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => {
    if (base.sinCliente) throw new Error('falta la service role')
    return {
      from: (tabla: string) => ({
        select: (columnas: string) => ({
          eq: (columna: string, valor: string) => ({
            maybeSingle: async () => {
              base.pasos.push([tabla, columnas, columna, valor])
              if (base.revienta) throw new TypeError('fetch failed')
              return base.lectura
            },
          }),
        }),
        upsert: async (fila: unknown, opciones: unknown) => { base.pasos.push([tabla, fila, opciones]); return base.escritura },
      }),
    }
  },
}))

import { guardarInterruptor, leerInterruptor, pantallaDeNuevaRonda } from './interruptores'

beforeEach(() => {
  base.lectura = { data: null, error: null }
  base.escritura = { error: null }
  base.sinCliente = false
  base.revienta = false
  base.completa = true
  base.pasos = []
  captureError.mockClear()
})

describe('pantallaDeNuevaRonda — falla cerrado', () => {
  it.each(['apagado', 'a_pedido', 'todos'])('devuelve lo que dice la base: %s', async valor => {
    base.lectura = { data: { valor }, error: null }
    expect(await pantallaDeNuevaRonda()).toBe(valor)
    expect(base.pasos).toEqual([['interruptores', 'valor', 'clave', 'pantalla_nueva_ronda']])
  })

  it.each([['todos', 'a_pedido'], ['a_pedido', 'a_pedido'], ['apagado', 'apagado']])(
    'con la pantalla sin completar, «%s» se abre como «%s»', async (valor, abierta) => {
      base.completa = false
      base.lectura = { data: { valor }, error: null }
      expect(await pantallaDeNuevaRonda()).toBe(abierta)
    })

  it.each([
    ['la fila falta', { data: null, error: null }],
    ['el valor es desconocido', { data: { valor: 'encendido' }, error: null }],
    ['la tabla no existe (PostgREST)', { data: null, error: { code: 'PGRST205', message: 'not in schema cache' } }],
    ['la tabla no existe (Postgres)', { data: null, error: { code: '42P01', message: 'no existe' } }],
  ])('apagado, sin reportar, si %s', async (_, lectura) => {
    base.lectura = lectura
    expect(await pantallaDeNuevaRonda()).toBe('apagado')
    expect(captureError).not.toHaveBeenCalled()
  })

  it.each([
    ['la base responde con error', () => { base.lectura = { data: null, error: { code: '57014', message: 'timeout' } } }],
    ['la red se cae', () => { base.revienta = true }],
    ['falta la configuración', () => { base.sinCliente = true }],
  ])('apagado y reportado si %s', async (_, romper) => {
    romper()
    expect(await pantallaDeNuevaRonda()).toBe('apagado')
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})

describe('leerInterruptor y guardarInterruptor — para el panel', () => {
  it('leer lanza si falla: el panel no puede mostrar «Apagada» sin saberlo', async () => {
    base.lectura = { data: null, error: { code: '57014' } }
    await expect(leerInterruptor('pantalla_nueva_ronda')).rejects.toEqual({ code: '57014' })
  })

  it('guardar escribe la clave, el valor y la hora', async () => {
    await guardarInterruptor('pantalla_nueva_ronda', 'a_pedido')
    expect(base.pasos).toEqual([['interruptores',
      { clave: 'pantalla_nueva_ronda', valor: 'a_pedido', actualizado_en: expect.stringMatching(/^\d{4}-.*Z$/) }, { onConflict: 'clave' }]])
  })

  it('guardar lanza si la base no lo acepta', async () => {
    base.escritura = { error: { code: '23514' } }
    await expect(guardarInterruptor('pantalla_nueva_ronda', 'todos')).rejects.toEqual({ code: '23514' })
  })
})
