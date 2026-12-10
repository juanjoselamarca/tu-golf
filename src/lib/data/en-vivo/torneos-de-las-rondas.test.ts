import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { rondasDeTorneosEnJuego, torneosDeLasRondas } from './torneos-de-las-rondas'

function cliente(tablas: Record<string, { data?: unknown; error?: { message: string } | null }>) {
  const llamadas: string[] = []
  const client = {
    from: (tabla: string) => {
      llamadas.push(tabla)
      const r = tablas[tabla] ?? { data: [] }
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.in = () => Promise.resolve({ data: r.data ?? null, error: r.error ?? null })
      b.eq = () => b
      b.gte = () => Promise.resolve({ data: r.data ?? null, error: r.error ?? null })
      return b
    },
  } as unknown as SupabaseClient
  return { client, llamadas }
}

describe('torneosDeLasRondas', () => {
  it('junta cada ronda con su torneo; las rondas libres no aparecen', async () => {
    const { client } = cliente({
      tournament_groups: { data: [
        { ronda_libre_id: 'r1', tournament_id: 't1' },
        { ronda_libre_id: 'r2', tournament_id: 't1' },
      ] },
      tournaments: { data: [{ id: 't1', slug: 'lb-ryder', name: ' LB Ryder Cup ' }] },
    })
    const mapa = await torneosDeLasRondas(client, ['r1', 'r2', 'r3'])
    expect(mapa.get('r1')).toEqual({ slug: 'lb-ryder', nombre: 'LB Ryder Cup', formato: null })
    expect(mapa.get('r2')).toEqual({ slug: 'lb-ryder', nombre: 'LB Ryder Cup', formato: null })
    expect(mapa.has('r3')).toBe(false)
  })

  it('sin rondas no consulta; sin grupos no lee torneos', async () => {
    const vacio = cliente({})
    expect((await torneosDeLasRondas(vacio.client, [])).size).toBe(0)
    expect(vacio.llamadas).toEqual([])
    const sinGrupos = cliente({ tournament_groups: { data: [] } })
    expect((await torneosDeLasRondas(sinGrupos.client, ['r1'])).size).toBe(0)
    expect(sinGrupos.llamadas).toEqual(['tournament_groups'])
  })

  it('un torneo que no se ve (borrador, RLS) deja su ronda como libre', async () => {
    const { client } = cliente({
      tournament_groups: { data: [{ ronda_libre_id: 'r1', tournament_id: 't1' }] },
      tournaments: { data: [] },
    })
    expect((await torneosDeLasRondas(client, ['r1'])).size).toBe(0)
  })

  it('lanza si falla la lectura', async () => {
    const { client } = cliente({ tournament_groups: { error: { message: 'timeout' } } })
    await expect(torneosDeLasRondas(client, ['r1'])).rejects.toThrow('timeout')
  })
})

describe('rondasDeTorneosEnJuego', () => {
  // Sábado 12-dic a las 10:00 de Chile (13:00 UTC).
  const SABADO = new Date('2026-12-12T13:00:00Z')
  const torneo = (id: string, date_start: string, date_end: string | null = null, status = 'in_progress') => ({ id, status, date_start, date_end })

  it('trae las rondas de los torneos que se juegan hoy, sin repetir', async () => {
    const { client } = cliente({
      tournaments: { data: [torneo('t1', '2026-12-12')] },
      tournament_groups: { data: [{ ronda_libre_id: 'r2' }, { ronda_libre_id: 'r1' }, { ronda_libre_id: null }, { ronda_libre_id: 'r1' }] },
    })
    // Sin repetir y ordenadas (el tope recorta siempre las mismas).
    expect(await rondasDeTorneosEnJuego(client, SABADO)).toEqual(['r1', 'r2'])
  })

  it('un torneo de otro día que nadie cerró NO entra (la prueba del jueves no sale el sábado)', async () => {
    const { client, llamadas } = cliente({ tournaments: { data: [torneo('t-jueves', '2026-12-10'), torneo('t-viernes', '2026-12-11')] } })
    expect(await rondasDeTorneosEnJuego(client, SABADO)).toEqual([])
    expect(llamadas).toEqual(['tournaments'])
  })

  it('un torneo de sábado a domingo entra el domingo; uno de mañana, no', async () => {
    const domingo = new Date('2026-12-13T13:00:00Z')
    const finde = cliente({ tournaments: { data: [torneo('t1', '2026-12-12', '2026-12-13')] }, tournament_groups: { data: [{ ronda_libre_id: 'r1' }] } })
    expect(await rondasDeTorneosEnJuego(finde.client, domingo)).toEqual(['r1'])
    const manana = cliente({ tournaments: { data: [torneo('t1', '2026-12-13')] } })
    expect(await rondasDeTorneosEnJuego(manana.client, SABADO)).toEqual([])
  })

  it('a las 23:30 de Chile sigue siendo el día del torneo (no la fecha UTC)', async () => {
    const tarde = new Date('2026-12-13T02:30:00Z') // 12-dic 23:30 en Chile
    const { client } = cliente({ tournaments: { data: [torneo('t1', '2026-12-12')] }, tournament_groups: { data: [{ ronda_libre_id: 'r1' }] } })
    expect(await rondasDeTorneosEnJuego(client, tarde)).toEqual(['r1'])
  })

  it('lanza si falla la lectura (la ruta sigue con el corte de siempre)', async () => {
    const { client } = cliente({ tournaments: { error: { message: 'timeout' } } })
    await expect(rondasDeTorneosEnJuego(client, SABADO)).rejects.toThrow('timeout')
  })
})
