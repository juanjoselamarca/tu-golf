import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { captureError } from '@/lib/error-tracking'
import { leerNombreDelDueñoDeTarjetaPublica, leerTablaStablefordDeTarjetaPublica, nombreDelDueñoDeTarjetaPublica } from './tarjeta-nombre-publico'

type Resp = { data: unknown; error: { code: string } | null }

let filtros: Array<{ tabla: string; col: string; val: unknown }> = []
let columnas: string[] = []

/** Cliente admin falso: `rondas` responde a historical_rounds, `perfil` a profiles. */
function admin(rondas: Resp, perfil: Resp = { data: { name: 'Juanjo Lamarca' }, error: null }) {
  return {
    from: (tabla: string) => {
      const b: Record<string, unknown> = {}
      b.select = (c: string) => { columnas.push(c); return b }
      b.eq = (col: string, val: unknown) => { filtros.push({ tabla, col, val }); return b }
      b.maybeSingle = () => Promise.resolve(tabla === 'profiles' ? perfil : rondas)
      return b
    },
  } as unknown as SupabaseClient
}

beforeEach(() => { filtros = []; columnas = []; vi.mocked(captureError).mockClear() })

describe('nombreDelDueñoDeTarjetaPublica', () => {
  it('ronda pública → el nombre del dueño', async () => {
    const r = await nombreDelDueñoDeTarjetaPublica(admin({ data: { user_id: 'u1' }, error: null }), 'r1')
    expect(r).toBe('Juanjo Lamarca')
    expect(filtros).toContainEqual({ tabla: 'profiles', col: 'id', val: 'u1' })
  })

  it('sólo mira rondas públicas (lo mismo que deja ver la policy public_rounds)', async () => {
    await nombreDelDueñoDeTarjetaPublica(admin({ data: { user_id: 'u1' }, error: null }), 'r1')
    expect(filtros).toContainEqual({ tabla: 'historical_rounds', col: 'privacy', val: 'public' })
    expect(filtros).toContainEqual({ tabla: 'historical_rounds', col: 'id', val: 'r1' })
  })

  it('ronda privada o inexistente → null, sin preguntar por el perfil', async () => {
    expect(await nombreDelDueñoDeTarjetaPublica(admin({ data: null, error: null }), 'r1')).toBeNull()
    expect(filtros.some(f => f.tabla === 'profiles')).toBe(false)
  })

  it('perfil sin nombre (o sólo espacios) → null, para que la pantalla no muestre un vacío', async () => {
    const r = await nombreDelDueñoDeTarjetaPublica(
      admin({ data: { user_id: 'u1' }, error: null }, { data: { name: '  ' }, error: null }), 'r1')
    expect(r).toBeNull()
  })

  it('id que no es uuid (22P02) → sin nombre, firme y sin reportar', async () => {
    expect(await leerNombreDelDueñoDeTarjetaPublica(admin({ data: null, error: { code: '22P02' } }), 'abc')).toEqual({ nombre: null })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('error de la base → { error } (no cacheable) y se reporta; la versión simple da null', async () => {
    const caida = admin({ data: null, error: { code: '57014' } })
    expect(await leerNombreDelDueñoDeTarjetaPublica(caida, 'r1')).toEqual({ error: true })
    expect(await nombreDelDueñoDeTarjetaPublica(caida, 'r1')).toBeNull()
    expect(captureError).toHaveBeenCalledTimes(2)
  })
})

describe('leerTablaStablefordDeTarjetaPublica — la tabla propia de una tarjeta pública, sin abrir `metadata`', () => {
  const PROPIA = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }

  it('ronda pública con tabla propia → la tabla; pide SOLO esa clave de metadata y solo de rondas públicas', async () => {
    const r = await leerTablaStablefordDeTarjetaPublica(admin({ data: { stableford_points: PROPIA }, error: null }), 'r1')
    expect(r).toEqual({ tabla: PROPIA })
    expect(columnas).toEqual(['stableford_points:metadata->stableford_points'])
    expect(filtros).toContainEqual({ tabla: 'historical_rounds', col: 'privacy', val: 'public' })
    expect(filtros).toContainEqual({ tabla: 'historical_rounds', col: 'id', val: 'r1' })
  })

  it('sin tabla, privada, inexistente o id que no es uuid → { tabla: null } (respuesta firme)', async () => {
    expect(await leerTablaStablefordDeTarjetaPublica(admin({ data: { stableford_points: null }, error: null }), 'r1')).toEqual({ tabla: null })
    expect(await leerTablaStablefordDeTarjetaPublica(admin({ data: null, error: null }), 'r1')).toEqual({ tabla: null })
    expect(await leerTablaStablefordDeTarjetaPublica(admin({ data: null, error: { code: '22P02' } }), 'x')).toEqual({ tabla: null })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('basura bajo la clave (no es una tabla válida) → null: la puerta pública no devuelve lo que el dueño escriba', async () => {
    for (const basura of ['hola', { secreto: 'x' }, [1, 2], { ...PROPIA, par: 'dos' }]) {
      expect(await leerTablaStablefordDeTarjetaPublica(admin({ data: { stableford_points: basura }, error: null }), 'r1')).toEqual({ tabla: null })
    }
  })

  it('error de la base → { error: true } y se reporta', async () => {
    expect(await leerTablaStablefordDeTarjetaPublica(admin({ data: null, error: { code: '57014' } }), 'r1')).toEqual({ error: true })
    expect(captureError).toHaveBeenCalled()
  })
})
