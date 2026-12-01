import { describe, it, expect } from 'vitest'
import { fetchTarjetasQueAnoto, fetchTorneoDeLaTarjeta, rutaDeLaTarjeta } from './tarjetas-que-anoto'

type Llamada = { tabla: string; filtros: Array<[string, string, unknown]> }

/** Cliente falso: cada `from(tabla)` responde lo de `respuestas[tabla]` y registra los filtros. */
function clienteFalso(respuestas: Record<string, { data: unknown; error: unknown }>) {
  const llamadas: Llamada[] = []
  const supabase = {
    from(tabla: string) {
      const llamada: Llamada = { tabla, filtros: [] }
      llamadas.push(llamada)
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { llamada.filtros.push(['eq', c, v]); return q },
        match: (f: Record<string, unknown>) => { for (const [c, v] of Object.entries(f)) llamada.filtros.push(['eq', c, v]); return q },
        in: (c: string, v: unknown) => { llamada.filtros.push(['in', c, v]); return q },
        order: () => q,
        limit: () => q,
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(respuestas[tabla]).then(ok, ko),
      }
      return q
    },
  }
  return { supabase: supabase as never, llamadas }
}

describe('tarjetas que anoto (frente D, LB Open)', () => {
  it('cruza torneos: el anotador del Ryder ve también su tarjeta del Padre-Hijo, las de torneo primero', async () => {
    const { supabase, llamadas } = clienteFalso({
      rondas_libres: { data: [
        { id: 'libre', codigo: 'LIB1', course_name: 'Los Leones' },
        { id: 'ph', codigo: 'PH01', course_name: 'Los Leones' },
        { id: 'ryder', codigo: 'RY01', course_name: 'Los Leones' },
      ], error: null },
      tournament_groups: { data: [
        { ronda_libre_id: 'ryder', name: 'Match 2', tournaments: { slug: 'ryder', name: 'Ryder LB' } },
        { ronda_libre_id: 'ph', name: 'Salida 4', tournaments: [{ slug: 'padre-hijo', name: 'Padre-Hijo' }] },
      ], error: null },
    })
    const tarjetas = await fetchTarjetasQueAnoto(supabase, 'u1')
    expect(tarjetas.map(t => t.codigo)).toEqual(['PH01', 'RY01', 'LIB1'])
    expect(tarjetas[0].torneo).toEqual({ slug: 'padre-hijo', nombre: 'Padre-Hijo', grupo: 'Salida 4' })
    expect(tarjetas[2].torneo).toBeNull()
    // Solo las que anota (modo admin + admin_user_id) y en curso.
    expect(llamadas[0].filtros).toEqual(expect.arrayContaining([
      ['eq', 'admin_mode', true], ['eq', 'admin_user_id', 'u1'], ['eq', 'estado', 'en_curso'],
    ]))
  })

  it('sin rondas no pregunta por los grupos', async () => {
    const { supabase, llamadas } = clienteFalso({ rondas_libres: { data: [], error: null } })
    expect(await fetchTarjetasQueAnoto(supabase, 'u1')).toEqual([])
    expect(llamadas.map(l => l.tabla)).toEqual(['rondas_libres'])
  })

  it('con torneoIds filtra en la consulta (antes del tope), y Mi Golf sin torneoIds no filtra', async () => {
    const respuestas = { rondas_libres: { data: [], error: null } }
    const conFiltro = clienteFalso(respuestas)
    await fetchTarjetasQueAnoto(conFiltro.supabase, 'u1', { torneoIds: ['t1', 't2'] })
    expect(conFiltro.llamadas[0].filtros).toContainEqual(['in', 'tournament_groups.tournament_id', ['t1', 't2']])
    const sinFiltro = clienteFalso(respuestas)
    await fetchTarjetasQueAnoto(sinFiltro.supabase, 'u1')
    expect(sinFiltro.llamadas[0].filtros.some(f => f[0] === 'in')).toBe(false)
  })

  it('con torneoIds vacío no consulta nada', async () => {
    const { supabase, llamadas } = clienteFalso({})
    expect(await fetchTarjetasQueAnoto(supabase, 'u1', { torneoIds: [] })).toEqual([])
    expect(llamadas).toEqual([])
  })

  it('un error de la base se propaga (no es «no tienes tarjetas»)', async () => {
    const { supabase } = clienteFalso({ rondas_libres: { data: null, error: { code: '57014' } } })
    await expect(fetchTarjetasQueAnoto(supabase, 'u1')).rejects.toEqual({ code: '57014' })
  })

  it('fetchTorneoDeLaTarjeta: null para una ronda libre suelta y el torneo para una tarjeta de grupo', async () => {
    const vacio = clienteFalso({ tournament_groups: { data: [], error: null } })
    expect(await fetchTorneoDeLaTarjeta(vacio.supabase, 'r1')).toBeNull()
    const conTorneo = clienteFalso({ tournament_groups: { data: [{ ronda_libre_id: 'r1', name: null, tournaments: { slug: 's', name: 'LB Open' } }], error: null } })
    expect(await fetchTorneoDeLaTarjeta(conTorneo.supabase, 'r1')).toEqual({ slug: 's', nombre: 'LB Open', grupo: null, inscritos: [], formato: 'stroke_play' })
    const error = clienteFalso({ tournament_groups: { data: null, error: { code: 'PGRST' } } })
    await expect(fetchTorneoDeLaTarjeta(error.supabase, 'r1')).rejects.toBeTruthy()
  })

  it('fetchTorneoDeLaTarjeta trae los inscritos del grupo con su tarjeta y quién está fuera (WD/DQ)', async () => {
    const c = clienteFalso({ tournament_groups: { data: [{
      ronda_libre_id: 'r1', name: 'Salida 2', tournaments: { id: 'T1', slug: 's', name: 'LB Open' },
      tournament_group_players: [
        { player_id: 'p1', jugador_ronda_id: 'j1', players: { status: 'approved' } },
        { player_id: 'p2', jugador_ronda_id: 'j2', players: { status: 'withdrawn' } },
        { player_id: 'p3', jugador_ronda_id: null, players: { status: 'withdrawn' } },
      ],
    }], error: null } })
    const t = await fetchTorneoDeLaTarjeta(c.supabase, 'r1')
    expect(t?.torneoId).toBe('T1')
    expect(t?.inscritos).toEqual([
      { jugadorRondaId: 'j1', playerId: 'p1', fuera: null },
      { jugadorRondaId: 'j2', playerId: 'p2', fuera: 'withdrawn' },
    ])
  })

  it('fetchTorneoDeLaTarjeta trae el grupo (el match en la copa) y el formato del torneo, legacy incluido (LB-I)', async () => {
    const fila = (tournaments: Record<string, unknown>) => clienteFalso({ tournament_groups: { data: [{
      id: 'G1', ronda_libre_id: 'r1', name: 'Match 3', tournaments: { id: 'T1', slug: 's', name: 'LB Open', ...tournaments }, tournament_group_players: [],
    }], error: null } })
    const nuevo = await fetchTorneoDeLaTarjeta(fila({ formato_juego: 'match_play', format: 'stroke_play' }).supabase, 'r1')
    expect(nuevo).toMatchObject({ grupoId: 'G1', formato: 'match_play' })
    const legacy = await fetchTorneoDeLaTarjeta(fila({ formato_juego: null, format: 'match_play' }).supabase, 'r1')
    expect(legacy?.formato).toBe('match_play')
    const sinFormato = await fetchTorneoDeLaTarjeta(fila({ formato_juego: null, format: null }).supabase, 'r1')
    // Formato real (`formatoRealDelTorneo`, el mismo del en vivo): sin columnas, o una clave desconocida, es stroke play.
    expect(sinFormato?.formato).toBe('stroke_play')
    const raro = await fetchTorneoDeLaTarjeta(fila({ formato_juego: 'Match Play', format: 'match_play' }).supabase, 'r1')
    expect(raro?.formato).toBe('stroke_play')
  })

  it('rutaDeLaTarjeta lleva al scorer de grupo', () => {
    expect(rutaDeLaTarjeta('AB12')).toBe('/ronda-libre/AB12/score-grupo')
  })
})
