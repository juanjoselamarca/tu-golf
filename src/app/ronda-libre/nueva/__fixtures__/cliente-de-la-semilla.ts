// Las canchas de verdad de la base de pruebas, leídas por un cliente de Supabase falso: filtra los mismos JSON con que se siembra esa base.
import { readFileSync } from 'node:fs'
import type { SupabaseClient } from '@supabase/supabase-js'

export type Fila = Record<string, unknown>
/** `cae`: cuántas lecturas fallan desde ahora. */
export const semilla = { cae: 0, tablas: {} as Record<string, Fila[]>, consultas: 0 }
const sembrada = (tabla: string): Fila[] => JSON.parse(readFileSync(`scripts/test-db/seed-data/${tabla}.json`, 'utf8'))
for (const t of ['courses', 'course_tees', 'course_holes']) semilla.tablas[t] = sembrada(t)
const fichaPorId = new Map(semilla.tablas.courses.map(c => [c.id, c]))
for (const t of semilla.tablas.course_tees) t.courses = fichaPorId.get(t.course_id)
const campo = (f: Fila, c: string) => c.split('.').reduce<unknown>((v, k) => (v as Fila | null)?.[k], f)

/** Lo que usan estas lecturas de PostgREST: filtros, orden y una fila o muchas. */
export function clienteDeLaSemilla() {
  const desde = (tabla: string) => {
    let filas = semilla.tablas[tabla]
    const respuesta = () => {
      semilla.consultas++
      return semilla.cae-- > 0 ? { data: null, count: null, error: { message: 'Failed to fetch', code: '' } } : { data: filas, count: filas.length, error: null }
    }
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { filas = filas.filter(f => campo(f, c) === v); return q },
      neq: (c: string, v: unknown) => { filas = filas.filter(f => f[c] != null && f[c] !== v); return q },
      is: (c: string, v: unknown) => { filas = filas.filter(f => (f[c] ?? null) === v); return q },
      in: (c: string, vs: unknown[]) => { filas = filas.filter(f => vs.includes(f[c])); return q },
      ilike: (c: string, p: string) => { filas = filas.filter(f => String(f[c]).toLowerCase().startsWith(p.replace('%', ''))); return q },
      order: (c: string) => { filas = [...filas].sort((a, b) => (Number(a[c]) - Number(b[c])) || String(a[c]).localeCompare(String(b[c]))); return q },
      limit: () => q,
      maybeSingle: async () => { const r = respuesta(); return { ...r, data: r.data?.[0] ?? null } },
      then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta()).then(ok, mal),
    }
    return q
  }
  return { from: desde } as unknown as SupabaseClient
}
