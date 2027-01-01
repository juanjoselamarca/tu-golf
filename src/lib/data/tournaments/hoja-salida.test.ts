import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { armarLlave, filasDeLaLlave } from '@/golf/torneo/llave'
import { cargarHojaSalida, lineaCanchaHojaSalida, textoHojaSalida, type TorneoHojaSalida } from './hoja-salida'

const base: TorneoHojaSalida = { name: 'Copa', course_name: 'Prince of Wales', date_start: null, tees: 'azul', hole_count: 9, hoyo_inicio: 1, format: 'stroke_play', formato_juego: null }

describe('lineaCanchaHojaSalida', () => {
  it('cancha · hoyos · tees', () => {
    expect(lineaCanchaHojaSalida(base)).toBe('Prince of Wales · Hoyos 1-9 · Tees Azul')
  })

  it('sin cancha no empieza con un "·" suelto (regresión: "· 9H · Tees Azul")', () => {
    expect(lineaCanchaHojaSalida({ ...base, course_name: null })).toBe('Hoyos 1-9 · Tees Azul')
    expect(lineaCanchaHojaSalida({ ...base, course_name: '  ' })).toBe('Hoyos 1-9 · Tees Azul')
  })

  it('traduce los tees especiales', () => {
    expect(lineaCanchaHojaSalida({ ...base, tees: 'per_player' })).toBe('Prince of Wales · Hoyos 1-9 · Tees por jugador')
  })
})

describe('lineaCanchaHojaSalida: los hoyos que se juegan', () => {
  // `copa-padre-e-hijo-2026` (scramble por el 10): la hoja decía «9H» y nadie sabía a qué tee ir.
  it('9 hoyos por el 10 dice que son los hoyos 10-18', () => {
    expect(lineaCanchaHojaSalida({ ...base, hoyo_inicio: 10, format: 'scramble' })).toBe('Prince of Wales · Hoyos 10-18 · Tees Azul')
  })

  it('9 por el 1 y 18 hoyos se leen igual que en la ficha del torneo', () => {
    expect(lineaCanchaHojaSalida({ ...base, hoyo_inicio: 1, format: 'scramble' })).toBe('Prince of Wales · Hoyos 1-9 · Tees Azul')
    expect(lineaCanchaHojaSalida({ ...base, hole_count: 18 })).toBe('Prince of Wales · 18 hoyos · Tees Azul')
  })

  it('un 10 guardado en un formato que no sale por el 10 se muestra como lo que se juega: por el 1', () => {
    expect(lineaCanchaHojaSalida({ ...base, hoyo_inicio: 10, format: 'match_play' })).toBe('Prince of Wales · Hoyos 1-9 · Tees Azul')
  })
})

describe('textoHojaSalida', () => {
  it('el texto compartido tampoco arrastra el "·" suelto', () => {
    const texto = textoHojaSalida({ ...base, course_name: null }, [{ name: 'Grupo 1', tee_time: null, players: [{ name: 'Ana', handicap: 12.4 }] }], 'golfers.cl')
    expect(texto.split('\n')).toEqual(['COPA', 'Hoyos 1-9 · Tees Azul', '', 'Grupo 1', '  Ana (12.4)', '', 'Golfers+ · golfers.cl'])
  })

  it('el índice sale con un decimal y el plus con "+", igual que en pantalla ("12.0", "+1.2")', () => {
    const texto = textoHojaSalida(base, [{ name: 'G', tee_time: null, players: [{ name: 'Ana', handicap: 12 }, { name: 'Bea', handicap: -1.2 }] }], 'golfers.cl')
    expect(texto).toContain('  Ana (12.0)')
    // Un plus se guarda negativo y se muestra con "+" (la notación del golf), también en WhatsApp.
    expect(texto).toContain('  Bea (+1.2)')
    expect(texto).not.toContain('-1.2')
  })
})

/**
 * Mock mínimo del query builder de supabase-js: cada tabla devuelve su `data`;
 * las tablas en `errores` devuelven `{ data: null, error }` (supabase-js no lanza).
 */
function mockSupabase(tablas: Record<string, unknown>, errores: Record<string, { code: string; message: string }> = {}): SupabaseClient {
  const builder = (t: string) => {
    const r = errores[t] ? { data: null, error: errores[t] } : { data: tablas[t], error: null }
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order']) q[m] = () => q
    q.single = () => Promise.resolve(r)
    q.then = (res: (v: unknown) => unknown) => Promise.resolve(r).then(res)
    return q
  }
  return { from: (t: string) => builder(t) } as unknown as SupabaseClient
}

const torneoOk = { id: 't1', name: 'a', course_name: 'Club', date_start: null, tees: 'azul', hole_count: 18, courses: null }

describe('cargarHojaSalida', () => {
  it('toma el nombre de la cancha del catálogo cuando tournaments.course_name es NULL', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: { id: 't1', name: 'a', course_name: null, date_start: '2026-05-12', tees: 'azul', hole_count: 9, courses: { nombre: 'Prince of Wales' } },
      tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [{ player_id: 'p', players: { profiles: { name: 'Ana', indice: 5 } } }] }],
      players: [{ id: 'p' }],
    }), 'a')
    expect(hoja?.tournament.course_name).toBe('Prince of Wales')
    expect(hoja?.groups).toEqual([{ name: 'Grupo 1', tee_time: null, players: [{ name: 'Ana', handicap: 5 }] }])
  })

  // Hunter 10-nov-2026: `demo-copa-chile-2026` tiene 40 invitados sin cuenta en grupos y la hoja
  // los listaba a todos como "Jugador" con hándicap "—" (leía solo `profiles`).
  it('invitado sin cuenta: su nombre de inscripción y su hándicap inscrito, no "Jugador" / "—"', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: torneoOk,
      tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [
        { player_id: 'g', players: { player_name: 'Antonia Reyes', handicap_at_registration: 13, profiles: null } },
        { player_id: 'r', players: { player_name: null, handicap_at_registration: 8.4, profiles: { name: 'Ana', indice: 9.1 } } },
      ] }],
      players: [{ id: 'g' }, { id: 'r' }],
    }), 'a')
    expect(hoja?.groups[0].players).toEqual([{ name: 'Antonia Reyes', handicap: 13 }, { name: 'Ana', handicap: 8.4 }])
  })

  it('el hándicap inscrito manda sobre el índice del perfil (el mismo que la columna HCP del board)', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: torneoOk,
      tournament_groups: [],
      players: [
        { player_name: null, handicap_at_registration: '12.5', profiles: { name: 'Bea', indice: 14 } },
        { player_name: 'Invitado', handicap_at_registration: null, profiles: null },
      ],
    }), 'a')
    expect(hoja?.groups[0].players).toEqual([{ name: 'Bea', handicap: 12.5 }, { name: 'Invitado', handicap: null }])
  })

  // Hunter 25-dic-2026: un torneo abierto con 17 inscritos y 16 en grupos (uno se inscribió después de armarlos).
  // La hoja solo recorría los grupos: ese jugador no salía en la pantalla, ni impreso, ni en el WhatsApp.
  const enGrupo = (id: string, name: string) => ({ player_id: id, players: { id, player_name: name, handicap_at_registration: 10, profiles: null } })
  const inscrito = (id: string, name: string) => ({ id, player_name: name, handicap_at_registration: 10, profiles: null })

  it('el inscrito que quedó sin grupo sale al final, en «Sin grupo», también en el texto compartido', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: torneoOk,
      tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [enGrupo('a', 'Ana')] }],
      players: [inscrito('a', 'Ana'), inscrito('b', 'Beto')],
    }), 'a')
    expect(hoja?.groups.map((g) => [g.name, g.players.map((p) => p.name)])).toEqual([['Grupo 1', ['Ana']], ['Sin grupo', ['Beto']]])
    expect(textoHojaSalida(hoja!.tournament, hoja!.groups, 'x')).toContain('Sin grupo\n  Beto (10.0)')
  })

  it('con todos en un grupo no aparece «Sin grupo»', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: torneoOk,
      tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [enGrupo('a', 'Ana')] }],
      players: [inscrito('a', 'Ana')],
    }), 'a')
    expect(hoja?.groups.map((g) => g.name)).toEqual(['Grupo 1'])
  })

  // Con el torneo iniciado el WD solo cambia `players.status`: la fila del grupo se queda (desinscribir.ts).
  it('quien sigue en su grupo sin estar aprobado (retirado, pendiente) no sale a jugar en la hoja', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: torneoOk,
      tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [enGrupo('a', 'Ana'), enGrupo('w', 'Wanda'), enGrupo('d', 'Dani')] }],
      players: [inscrito('a', 'Ana')],
    }), 'a')
    expect(hoja?.groups).toEqual([{ name: 'Grupo 1', tee_time: null, players: [{ name: 'Ana', handicap: 10 }] }])
  })

  it('un grupo que quedó sin nadie no sale; con todos vacíos se listan todos los inscritos', async () => {
    const vacio = { name: 'Grupo 2', tee_time: '2026-11-14T11:20:00Z', tournament_group_players: [enGrupo('w', 'Wanda')] }
    const conUno = { name: 'Grupo 1', tee_time: null, tournament_group_players: [enGrupo('a', 'Ana')] }
    const nombres = async (grupos: unknown[], players: unknown[]) =>
      (await cargarHojaSalida(mockSupabase({ tournaments: torneoOk, tournament_groups: grupos, players }), 'a'))?.groups.map((g) => g.name)
    expect(await nombres([conUno, vacio], [inscrito('a', 'Ana')])).toEqual(['Grupo 1'])
    expect(await nombres([vacio], [inscrito('a', 'Ana')])).toEqual(['Todos los jugadores'])
    // Grupos creados antes de inscribir a nadie: hoja vacía (la pantalla no ofrece compartirla).
    expect(await nombres([vacio], [])).toEqual([])
  })

  describe('con llave de match play', () => {
    const conLlave = {
      tournaments: { ...torneoOk, format: 'match_play', bracket_mode: 'single_elimination' },
      tournament_groups: [{ name: 'Match 1', tee_time: null, tournament_group_players: [enGrupo('d', 'Dani'), enGrupo('e', 'Eva')] }],
      players: [inscrito('a', 'Ana'), inscrito('b', 'Beto'), inscrito('c', 'Coni'), inscrito('d', 'Dani'), inscrito('e', 'Eva'), inscrito('f', 'Fede')],
    }
    const filas = filasDeLaLlave(armarLlave(['a', 'b', 'c', 'd', 'e'])).map((f) => ({ ...f, groupId: null }))

    it('los que pasan con bye van aparte; solo el que no está en la llave queda «Sin grupo»', async () => {
      const hoja = await cargarHojaSalida(mockSupabase(conLlave), 'a', async () => filas)
      expect(hoja?.groups.map((g) => [g.name, g.players.map((p) => p.name)])).toEqual([
        ['Match 1', ['Dani', 'Eva']], ['Sin grupo', ['Fede']], ['Pasan con bye', ['Ana', 'Beto', 'Coni']],
      ])
    })

    it('quien pasó con bye y ya tiene grupo en la ronda 2 sale una sola vez, en su grupo', async () => {
      const ronda2 = { name: 'Semifinal 1', tee_time: null, tournament_group_players: [enGrupo('b', 'Beto'), enGrupo('c', 'Coni')] }
      const hoja = await cargarHojaSalida(mockSupabase({ ...conLlave, tournament_groups: [...conLlave.tournament_groups, ronda2] }), 'a', async () => filas)
      expect(hoja?.groups.map((g) => [g.name, g.players.map((p) => p.name)])).toEqual([
        ['Match 1', ['Dani', 'Eva']], ['Semifinal 1', ['Beto', 'Coni']], ['Sin grupo', ['Fede']], ['Pasan con bye', ['Ana']],
      ])
    })

    it('si no se puede leer la llave lanza: no se dice «Sin grupo» de quien tiene bye', async () => {
      await expect(cargarHojaSalida(mockSupabase(conLlave), 'a', async () => { throw new Error('503') })).rejects.toThrow('503')
    })

    it('por omisión lee los cruces de la ruta de la llave, y un 503 lanza', async () => {
      const pedir = vi.fn().mockResolvedValueOnce(Response.json({ filas })).mockResolvedValueOnce(Response.json({}, { status: 503 }))
      vi.stubGlobal('fetch', pedir)
      try {
        const hoja = await cargarHojaSalida(mockSupabase(conLlave), 'copa-x')
        expect(hoja?.groups.map((g) => g.name)).toEqual(['Match 1', 'Sin grupo', 'Pasan con bye'])
        expect(pedir.mock.calls[0][0]).toBe('/api/torneos/copa-x/llave')
        await expect(cargarHojaSalida(mockSupabase(conLlave), 'copa-x')).rejects.toThrow('503')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    // Al promover, el código llega antes que la migración que crea `bracket_mode`.
    it('si la base todavía no tiene la columna de la llave, la hoja carga igual y no la consulta', async () => {
      const resto = mockSupabase({ tournament_groups: conLlave.tournament_groups, players: conLlave.players })
      const pedidas: string[] = []
      const torneos = {
        select(columnas: string) {
          pedidas.push(columnas)
          const r = columnas.includes('bracket_mode')
            ? { data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } }
            : { data: torneoOk, error: null }
          return { eq: () => ({ single: () => Promise.resolve(r) }) }
        },
      }
      const supabase = { from: (t: string) => (t === 'tournaments' ? torneos : resto.from(t)) } as unknown as SupabaseClient
      const leer = vi.fn()
      const hoja = await cargarHojaSalida(supabase, 'a', leer)
      expect(pedidas).toHaveLength(2)
      expect(hoja?.groups.map((g) => g.name)).toEqual(['Match 1', 'Sin grupo'])
      expect(leer).not.toHaveBeenCalled()
    })

    it('un torneo sin llave no la consulta', async () => {
      const leer = vi.fn()
      await cargarHojaSalida(mockSupabase({ tournaments: torneoOk, tournament_groups: [], players: [] }), 'a', leer)
      expect(leer).not.toHaveBeenCalled()
    })
  })

  it('con grupos, un error al leer los inscritos lanza: no se comparte una hoja a la que le puede faltar alguien', async () => {
    await expect(cargarHojaSalida(
      mockSupabase({ tournaments: torneoOk, tournament_groups: [{ name: 'Grupo 1', tee_time: null, tournament_group_players: [enGrupo('a', 'Ana')] }] }, { players: { code: '57014', message: 'timeout' } }),
      'a',
    )).rejects.toMatchObject({ code: '57014' })
  })

  it('torneo inexistente → null', async () => {
    expect(await cargarHojaSalida(mockSupabase({ tournaments: null }), 'x')).toBeNull()
  })

  it('sin grupos → todos los aprobados', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: { id: 't1', name: 'a', course_name: 'Club', date_start: null, tees: 'azul', hole_count: 18, courses: null },
      tournament_groups: [],
      players: [{ profiles: { name: null, indice: null } }],
    }), 'a')
    expect(hoja?.tournament.course_name).toBe('Club')
    expect(hoja?.groups).toEqual([{ name: 'Todos los jugadores', tee_time: null, players: [{ name: 'Jugador', handicap: null }] }])
  })

  it('cancha de 27 hoyos: muestra el recorrido además del club', async () => {
    const hoja = await cargarHojaSalida(mockSupabase({
      tournaments: { ...torneoOk, course_name: null, courses: { nombre: 'Club X', loop_nombre: 'Norte' } },
      tournament_groups: [],
      players: [],
    }), 'a')
    expect(hoja?.tournament.course_name).toBe('Club X — Norte')
  })

  // Regresión (revisión 26-oct): supabase-js no lanza, devuelve `error`. Antes un error se leía como
  // "torneo no encontrado" o "sin grupos" y el organizador compartía una hoja vacía o equivocada.
  it('error al leer el torneo → lanza (no es "no encontrado")', async () => {
    await expect(cargarHojaSalida(mockSupabase({}, { tournaments: { code: '08006', message: 'red' } }), 'a')).rejects.toMatchObject({ code: '08006' })
  })

  it('error al leer los grupos → lanza (no cae a "Todos los jugadores")', async () => {
    await expect(cargarHojaSalida(
      mockSupabase({ tournaments: torneoOk, players: [{ profiles: { name: 'Ana', indice: 1 } }] }, { tournament_groups: { code: '57014', message: 'timeout' } }),
      'a',
    )).rejects.toMatchObject({ code: '57014' })
  })

  it('error al leer los jugadores → lanza (no "No hay grupos armados")', async () => {
    await expect(cargarHojaSalida(
      mockSupabase({ tournaments: torneoOk, tournament_groups: [] }, { players: { code: '42501', message: 'rls' } }),
      'a',
    )).rejects.toMatchObject({ code: '42501' })
  })

  it('PGRST116 (single sin filas) sigue siendo "no existe" → null', async () => {
    expect(await cargarHojaSalida(mockSupabase({}, { tournaments: { code: 'PGRST116', message: '0 rows' } }), 'x')).toBeNull()
  })
})
