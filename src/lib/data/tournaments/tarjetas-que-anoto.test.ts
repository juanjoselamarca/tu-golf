import { describe, it, expect, vi } from 'vitest'

const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
import { fetchAnotaLaTarjetaDelTorneo, fetchTarjetasDeMiSalida, fetchTarjetasQueAnoto, fetchTorneoParaNetoDeLaRonda, fetchTorneoDeLaTarjeta, ladoDelInscrito, rutaDeLaTarjeta } from './tarjetas-que-anoto'

type Llamada = { tabla: string; columnas?: string; filtros: Array<[string, string, unknown]> }
type Respuesta = { data: unknown; error: unknown }

/**
 * Cliente falso: cada `from(tabla)` responde lo de `respuestas[tabla]` y registra columnas y filtros. Con una lista,
 * cada llamada a la tabla responde la siguiente.
 */
function clienteFalso(respuestas: Record<string, Respuesta | Respuesta[]>) {
  const llamadas: Llamada[] = []
  const vueltas: Record<string, number> = {}
  const supabase = {
    from(tabla: string) {
      const llamada: Llamada = { tabla, filtros: [] }
      llamadas.push(llamada)
      const q = {
        select: (c: string) => { llamada.columnas = c; return q },
        eq: (c: string, v: unknown) => { llamada.filtros.push(['eq', c, v]); return q },
        match: (f: Record<string, unknown>) => { for (const [c, v] of Object.entries(f)) llamada.filtros.push(['eq', c, v]); return q },
        in: (c: string, v: unknown) => { llamada.filtros.push(['in', c, v]); return q },
        order: () => q,
        limit: () => q,
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => {
          const r = respuestas[tabla]
          const n = (vueltas[tabla] = (vueltas[tabla] ?? -1) + 1)
          return Promise.resolve(Array.isArray(r) ? r[n] : r).then(ok, ko)
        },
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
    expect(tarjetas[2].salida).toBeNull()
    // Solo las que anota (modo admin + admin_user_id) y en curso.
    expect(llamadas[0].filtros).toEqual(expect.arrayContaining([
      ['eq', 'admin_mode', true], ['eq', 'admin_user_id', 'u1'], ['eq', 'estado', 'en_curso'],
    ]))
  })

  it('trae la salida de cada tarjeta (hora, orden, hoyos, formatos): la portada la agrupa como el scorer', async () => {
    const { supabase, llamadas } = clienteFalso({
      rondas_libres: { data: [{ id: 'm3', codigo: 'M3', course_name: null, formato_juego: 'match_play', hoyo_inicio: 1, holes: 9 }], error: null },
      tournament_groups: { data: [
        { id: 'g3', ronda_libre_id: 'm3', name: 'Match 3', tee_time: '08:30', sort_order: 3, tournaments: { slug: 'ryder', name: 'Ryder', formato_juego: null, format: 'match_play' } },
      ], error: null },
    })
    const [t] = await fetchTarjetasQueAnoto(supabase, 'u1')
    expect(t.salida).toEqual({ grupoId: 'g3', teeTime: '08:30', orden: 3, hoyoInicio: 1, holes: 9, formatoDeLaRonda: 'match_play', formatoDelTorneo: 'match_play' })
    expect(llamadas[1].columnas).toContain('tee_time')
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
    expect(await fetchTorneoDeLaTarjeta(conTorneo.supabase, 'r1')).toEqual({ slug: 's', nombre: 'LB Open', grupo: null, inscritos: [], formato: 'stroke_play', lados: null })
    // Estado y hoyos del torneo: con ellos la tarjeta decide el neto en vivo de la copa (`netoEnVivoRestaElHcpCompleto`).
    const copa = clienteFalso({ tournament_groups: { data: [{ ronda_libre_id: 'r1', name: null, tournaments: { slug: 's', name: 'LB Open', formato_juego: 'scramble', status: 'in_progress', hole_count: 9 } }], error: null } })
    expect(await fetchTorneoDeLaTarjeta(copa.supabase, 'r1')).toMatchObject({ formato: 'scramble', estado: 'in_progress', hoyos: 9 })
    const error = clienteFalso({ tournament_groups: { data: null, error: { code: 'PGRST' } } })
    await expect(fetchTorneoDeLaTarjeta(error.supabase, 'r1')).rejects.toBeTruthy()
  })

  it('fetchTorneoParaNetoDeLaRonda (vista en vivo de la ronda): formato real, estado y hoyos; null sin torneo; el error se lanza', async () => {
    const vacio = clienteFalso({ tournament_groups: { data: [], error: null } })
    expect(await fetchTorneoParaNetoDeLaRonda(vacio.supabase, 'r1')).toBeNull()
    expect(vacio.llamadas[0].filtros).toContainEqual(['eq', 'ronda_libre_id', 'r1'])
    const copa = clienteFalso({ tournament_groups: { data: [{ tournaments: { formato_juego: 'scramble', format: 'scramble', status: 'in_progress', hole_count: 9 } }], error: null } })
    expect(await fetchTorneoParaNetoDeLaRonda(copa.supabase, 'r1')).toEqual({ formato: 'scramble', estado: 'in_progress', hoyos: 9 })
    // Solo columnas públicas del torneo (la ruta la lee con el cliente anónimo).
    expect(copa.llamadas[0].columnas).toBe('tournaments(formato_juego, format, status, hole_count)')
    const error = clienteFalso({ tournament_groups: { data: null, error: { code: 'PGRST' } } })
    await expect(fetchTorneoParaNetoDeLaRonda(error.supabase, 'r1')).rejects.toBeTruthy()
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
      { jugadorRondaId: 'j1', playerId: 'p1', fuera: null, lado: null },
      { jugadorRondaId: 'j2', playerId: 'p2', fuera: 'withdrawn', lado: null },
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

  it('fetchTorneoDeLaTarjeta: el lado de cada inscrito sale de su categoría (Junior = A, Senior = B)', async () => {
    const c = clienteFalso({ tournament_groups: { data: [{
      id: 'G1', ronda_libre_id: 'r1', name: 'Match 3',
      tournaments: { id: 'T1', slug: 's', name: 'LB Open', formato_juego: 'match_play', categories: [{ id: 'cs', name: 'Senior' }, { id: 'cj', name: 'Junior' }] },
      tournament_group_players: [
        { player_id: 'p1', jugador_ronda_id: 'j1', players: { status: 'approved', category_id: 'cj' } },
        { player_id: 'p2', jugador_ronda_id: 'j2', players: { status: 'approved', category_id: 'cs' } },
        { player_id: 'p3', jugador_ronda_id: 'j3', players: { status: 'approved', category_id: null } },
      ],
    }], error: null } })
    const t = await fetchTorneoDeLaTarjeta(c.supabase, 'r1')
    expect(t?.inscritos?.map(i => i.lado)).toEqual(['A', 'B', null])
    expect(c.llamadas[0].columnas).toContain('category_id')
  })

  it('fetchTorneoDeLaTarjeta: sin dos categorías no hay lados', async () => {
    const c = clienteFalso({ tournament_groups: { data: [{
      id: 'G1', ronda_libre_id: 'r1', name: 'Match 3',
      tournaments: { id: 'T1', slug: 's', name: 'LB Open', categories: [{ id: 'cj', name: 'Junior' }] },
      tournament_group_players: [{ player_id: 'p1', jugador_ronda_id: 'j1', players: { status: 'approved', category_id: 'cj' } }],
    }], error: null } })
    expect((await fetchTorneoDeLaTarjeta(c.supabase, 'r1'))?.inscritos?.[0].lado).toBeNull()
  })

  it('fetchTorneoDeLaTarjeta: si leer los lados falla, lee sin ellos (lado null) y la carga no cae', async () => {
    const c = clienteFalso({ tournament_groups: [
      { data: null, error: { code: '42501', message: 'permission denied for column category_id' } },
      { data: [{ id: 'G1', ronda_libre_id: 'r1', name: 'Match 3', tournaments: { id: 'T1', slug: 's', name: 'LB Open' },
        tournament_group_players: [{ player_id: 'p1', jugador_ronda_id: 'j1', players: { status: 'approved' } }] }], error: null },
    ] })
    const t = await fetchTorneoDeLaTarjeta(c.supabase, 'r-sin-lados')
    expect(t?.inscritos).toEqual([{ jugadorRondaId: 'j1', playerId: 'p1', fuera: null, lado: null }])
    expect(c.llamadas[1].columnas).not.toContain('category_id')
    // La lectura sin lados no es silenciosa: queda registrada (warning) para ver un permiso que cambió.
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'scorer.copa.lados', level: 'warning' }))
  })

  it('fetchTorneoDeLaTarjeta: sin lados, el aviso sale una vez por tarjeta aunque se relea en cada desbloqueo', async () => {
    const falla = { data: null, error: { code: '42501', message: 'permission denied for column category_id' } }
    const sinLados = { data: [], error: null }
    const antes = vi.mocked(captureError).mock.calls.length
    for (let i = 0; i < 3; i++) await fetchTorneoDeLaTarjeta(clienteFalso({ tournament_groups: [falla, sinLados] }).supabase, 'r-relee')
    expect(vi.mocked(captureError).mock.calls.length - antes).toBe(1)
  })

  it('fetchTorneoDeLaTarjeta: si también falla la lectura sin lados, el error se propaga', async () => {
    const c = clienteFalso({ tournament_groups: [{ data: null, error: { code: '42501' } }, { data: null, error: { code: 'PGRST301' } }] })
    await expect(fetchTorneoDeLaTarjeta(c.supabase, 'r1')).rejects.toEqual({ code: 'PGRST301' })
  })

  it('fetchTorneoDeLaTarjeta: un error de red (sin código de la base) no se reintenta sin lados: se propaga', async () => {
    const c = clienteFalso({ tournament_groups: [{ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }, { data: [], error: null }] })
    await expect(fetchTorneoDeLaTarjeta(c.supabase, 'r1')).rejects.toMatchObject({ message: 'TypeError: Failed to fetch' })
    expect(c.llamadas).toHaveLength(1)
  })

  it('ladoDelInscrito: copia local anterior sin lado → null', () => {
    const t = { slug: 's', nombre: 'x', grupo: null, inscritos: [{ jugadorRondaId: 'j1', playerId: 'p1', fuera: null }] }
    expect(ladoDelInscrito(t, 'j1')).toBeNull()
    expect(ladoDelInscrito({ ...t, inscritos: [{ ...t.inscritos[0], lado: 'B' as const }] }, 'j1')).toBe('B')
    expect(ladoDelInscrito(undefined, 'j1')).toBeNull()
  })

  describe('fetchAnotaLaTarjetaDelTorneo', () => {
    it('la tarjeta es de este torneo y la anota él: true, con el filtro de quién anota', async () => {
      const c = clienteFalso({ tournament_groups: { data: [{ id: 'g1', rondas_libres: { id: 'r1' } }], error: null } })
      expect(await fetchAnotaLaTarjetaDelTorneo(c.supabase, 'u1', 'RY4', 'T1')).toBe(true)
      expect(c.llamadas[0].filtros).toEqual(expect.arrayContaining([
        ['eq', 'tournament_id', 'T1'], ['eq', 'rondas_libres.codigo', 'RY4'],
        ['eq', 'rondas_libres.admin_user_id', 'u1'], ['eq', 'rondas_libres.admin_mode', true],
      ]))
    })
    it('de otro torneo o la anota otro: false (un enlace copiado no hace aparecer «Anotar»)', async () => {
      const c = clienteFalso({ tournament_groups: { data: [], error: null } })
      expect(await fetchAnotaLaTarjetaDelTorneo(c.supabase, 'u1', 'PH3', 'T1')).toBe(false)
    })
    it('un error de la base se propaga (no es «no anota»)', async () => {
      const c = clienteFalso({ tournament_groups: { data: null, error: { message: 'caída' } } })
      await expect(fetchAnotaLaTarjetaDelTorneo(c.supabase, 'u1', 'RY4', 'T1')).rejects.toEqual({ message: 'caída' })
    })
  })

  describe('fetchTarjetasDeMiSalida', () => {
    const T = '2026-12-10T12:00:00+00:00'
    const grupo = (id: string, ronda: string, extra: Record<string, unknown> = {}, rondaExtra: Record<string, unknown> = {}) => ({
      id, name: `Match ${id}`, tee_time: T, tournament_id: 'T1',
      rondas_libres: { id: ronda, codigo: `C${ronda}`, estado: 'en_curso', hoyo_inicio: 1, holes: 9, formato_juego: 'match_play', ...rondaExtra }, ...extra,
    })

    it('las tarjetas que anoto en mi salida, en orden de salida, filtradas por quién anota', async () => {
      const c = clienteFalso({ tournament_groups: [
        { data: [grupo('4', 'r4')], error: null },
        { data: [grupo('3', 'r3', {}, { estado: 'finalizada' }), grupo('4', 'r4')], error: null },
      ] })
      const t = await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r4')
      expect(t.map(x => [x.codigo, x.grupo, x.estado])).toEqual([['Cr3', 'Match 3', 'finalizada'], ['Cr4', 'Match 4', 'en_curso']])
      expect(c.llamadas[0].filtros).toEqual(expect.arrayContaining([['eq', 'ronda_libre_id', 'r4'], ['eq', 'rondas_libres.admin_user_id', 'u1'], ['eq', 'rondas_libres.admin_mode', true]]))
      expect(c.llamadas[1].filtros).toEqual(expect.arrayContaining([['eq', 'tournament_id', 'T1'], ['eq', 'tee_time', T], ['eq', 'rondas_libres.admin_user_id', 'u1']]))
    })

    it('un grupo de la salida con otros hoyos (inicio o cantidad) no se une', async () => {
      const c = clienteFalso({ tournament_groups: [
        { data: [grupo('3', 'r3')], error: null },
        { data: [grupo('3', 'r3'), grupo('4', 'r4', {}, { hoyo_inicio: 10 }), grupo('5', 'r5', {}, { holes: 18 })], error: null },
      ] })
      expect((await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).map(x => x.rondaId)).toEqual(['r3'])
    })

    it('copa con un grupo que no es par (tarjeta stroke play) en la misma salida: no entra a la pantalla de los matches', async () => {
      const c = clienteFalso({ tournament_groups: [
        { data: [grupo('3', 'r3')], error: null },
        { data: [grupo('3', 'r3'), grupo('4', 'r4'), grupo('5', 'r5', {}, { formato_juego: 'stroke_play' })], error: null },
      ] })
      expect((await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).map(x => x.rondaId)).toEqual(['r3', 'r4'])
    })

    it('abierta desde la tarjeta stroke play: queda sola (los matches no se suman a su scorer)', async () => {
      const c = clienteFalso({ tournament_groups: [
        { data: [grupo('5', 'r5', {}, { formato_juego: 'stroke_play' })], error: null },
        { data: [grupo('3', 'r3'), grupo('5', 'r5', {}, { formato_juego: 'stroke_play' })], error: null },
      ] })
      expect((await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r5')).map(x => x.rondaId)).toEqual(['r5'])
    })

    it('sin hora de salida: solo la propia, sin buscar otras', async () => {
      const c = clienteFalso({ tournament_groups: { data: [grupo('3', 'r3', { tee_time: null })], error: null } })
      expect((await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).map(x => x.rondaId)).toEqual(['r3'])
      expect(c.llamadas).toHaveLength(1)
    })

    it('una tarjeta que no anoto (o que no es de grupo): vacío', async () => {
      const c = clienteFalso({ tournament_groups: { data: [], error: null } })
      expect(await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).toEqual([])
    })

    it('si la segunda lectura no trae la propia, queda la propia sola', async () => {
      const c = clienteFalso({ tournament_groups: [{ data: [grupo('3', 'r3')], error: null }, { data: [grupo('4', 'r4')], error: null }] })
      expect((await fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).map(x => x.rondaId)).toEqual(['r3'])
    })

    it('un error de la base se propaga', async () => {
      const c = clienteFalso({ tournament_groups: [{ data: [grupo('3', 'r3')], error: null }, { data: null, error: { code: 'PGRST' } }] })
      await expect(fetchTarjetasDeMiSalida(c.supabase, 'u1', 'r3')).rejects.toEqual({ code: 'PGRST' })
    })
  })

  it('rutaDeLaTarjeta lleva al scorer de grupo', () => {
    expect(rutaDeLaTarjeta('AB12')).toBe('/ronda-libre/AB12/score-grupo')
  })
})
