/**
 * GET /api/en-vivo — scramble y foursome publican UNA fila por equipo.
 *
 * El puntaje de bola compartida vive en `ronda_equipos`; los jugadores quedan con
 * `scores` vacío toda la ronda. El feed los listaba a ellos: "Thru 0" y sin hoyos
 * en un scramble que iba en el 7, y el botón "Seguir" del feed no avisaba
 * (follow-up de la revisión del PR #634).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const hoyos9 = {
  parMap: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 4])) as Record<number, number>,
  holeDataMap: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, { numero: i + 1, par: 4, stroke_index: i + 1, yardaje: null }])),
  finalParTotal: 36,
}

type Ronda = Record<string, unknown>
function ronda(over: Ronda = {}): Ronda {
  return {
    id: 'r1', codigo: 'SCR1', course_name: 'Los Leones', course_id: 'c1', tees: 'azul', holes: 9,
    fecha: '2026-10-26', created_at: '2026-10-26T13:00:00+00:00', estado: 'en_curso', hoyo_inicio: 1,
    formato_juego: 'scramble', modo_juego: 'gross', recorridos: null,
    ronda_libre_jugadores: [
      { id: 'j1', nombre: 'Ana', user_id: 'u1', scores: {}, handicap: null, tees: 'azul' },
      { id: 'j2', nombre: 'Beto', user_id: null, scores: {}, handicap: 18, tees: 'azul' },
      { id: 'j3', nombre: 'Caro', user_id: null, scores: {}, handicap: 9, tees: 'azul' },
      { id: 'j4', nombre: 'Dani', user_id: null, scores: {}, handicap: 4, tees: 'azul' },
    ],
    ...over,
  }
}
const equipo = (id: string, ronda_id: string, nombre: string, scores: Record<string, number>) => ({
  id, ronda_id, nombre, handicap_equipo: 10, scores,
  ronda_equipo_jugadores: [{ jugador_id: 'j1', orden: 0 }, { jugador_id: 'j2', orden: 1 }],
})

let rondas: Ronda[] = []
let equipos: Array<ReturnType<typeof equipo>> = []
let errorEquipos: { message: string } | null = null
let torneosEnJuego: Array<{ id: string; status: string; date_start: string; date_end: null }> = []
let fallaConTorneos = false
let fallaLecturaDeTorneos = false
let gruposEnJuego: Array<{ ronda_libre_id: string }> = []
const consultas: Array<{ tabla: string; filtros: string[] }> = []

function query(tabla: string, data: unknown[]) {
  const registro = { tabla, filtros: [] as string[] }
  consultas.push(registro)
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit', 'ilike', 'gte']) {
    q[m] = (...args: unknown[]) => { registro.filtros.push(`${m}:${JSON.stringify(args)}`); return q }
  }
  q.then = (res: (v: unknown) => unknown) => {
    const conTorneos = tabla === 'rondas_libres' && registro.filtros.some((f) => f.startsWith('or:') && f.includes('id.in.('))
    const error = tabla === 'ronda_equipos' ? errorEquipos : fallaConTorneos && conTorneos ? { message: 'URI too long' } : fallaLecturaDeTorneos && tabla === 'tournaments' ? { message: 'timeout' } : null
    return Promise.resolve(error ? { data: null, error } : { data, error: null }).then(res)
  }
  return q
}

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    from: (t: string) => query(t, t === 'rondas_libres' ? rondas : t === 'ronda_equipos' ? equipos : t === 'tournaments' ? torneosEnJuego : t === 'tournament_groups' ? gruposEnJuego : []),
  }),
}))
vi.mock('@/lib/data/ronda-libre-scorer', () => ({
  cargarHoyosDelScorer: async (_sb: unknown, r: { course_id: string | null }) => {
    if (r.course_id === 'c-rota') throw new Error('catálogo roto')
    return hoyos9
  },
}))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { GET } from '@/app/api/en-vivo/route'
import { fechaHoyChile } from '@/golf/tournament-live-status'

async function feed() {
  const res = await GET(new Request('http://localhost/api/en-vivo'))
  const json = (await res.json()) as { rondas: Array<Record<string, unknown>>; omitidas: string[]; completo: boolean }
  return { ...json, cacheControl: res.headers.get('cache-control') }
}

beforeEach(() => {
  vi.clearAllMocks()
  consultas.length = 0
  errorEquipos = null
  rondas = [ronda()]
  equipos = [
    equipo('e1', 'r1', 'Los Tigres', { '1': 4, '2': 5, '3': 3 }),
    equipo('e2', 'r1', 'Las Águilas', { '1': 5 }),
  ]
})

describe('GET /api/en-vivo — scramble y foursome', () => {
  it('las rondas de un torneo en juego entran sin el corte de 6 h (nacen al «Iniciar», no al primer golpe)', async () => {
    torneosEnJuego = [{ id: 't1', status: 'in_progress', date_start: fechaHoyChile(new Date()), date_end: null }]
    gruposEnJuego = [{ ronda_libre_id: 'r-torneo-1' }, { ronda_libre_id: 'r-torneo-2' }]
    try {
      const { completo, cacheControl } = await feed()
      const or = consultas.find((c) => c.tabla === 'rondas_libres')?.filtros.find((f) => f.startsWith('or:'))
      expect(or).toContain('id.in.(r-torneo-1,r-torneo-2)')
      // Camino normal con torneo: completo y cacheable (no es un feed degradado).
      expect(completo).toBe(true)
      expect(cacheControl).toContain('s-maxage')
      // Solo las tarjetas que siguen en cancha cuentan para el tope.
      expect(consultas.find((c) => c.tabla === 'tournament_groups')?.filtros).toContain('eq:["rondas_libres.estado","en_curso"]')
      // `!inner`: sin él, el filtro solo vacía lo embebido y las tarjetas terminadas vuelven a contar para el tope.
      expect(consultas.find((c) => c.tabla === 'tournament_groups')?.filtros.find((f) => f.startsWith('select:'))).toContain('rondas_libres!inner(estado)')
    } finally {
      torneosEnJuego = []
      gruposEnJuego = []
    }
  })

  it('si la consulta con las rondas del torneo falla, el feed sale igual con el corte de siempre (nunca se cae)', async () => {
    torneosEnJuego = [{ id: 't1', status: 'in_progress', date_start: fechaHoyChile(new Date()), date_end: null }]
    gruposEnJuego = [{ ronda_libre_id: 'r-torneo-1' }]
    fallaConTorneos = true
    try {
      const { rondas, completo, cacheControl } = await feed()
      expect(rondas.length).toBeGreaterThan(0)
      // Falta alguna ronda del torneo: no es completo (la página no des-sigue) ni se cachea.
      expect(completo).toBe(false)
      expect(cacheControl).toBe('no-store')
      const ors = consultas.filter((c) => c.tabla === 'rondas_libres').map((c) => c.filtros.find((f) => f.startsWith('or:')) ?? '')
      expect(ors).toHaveLength(2)
      expect(ors[1]).not.toContain('id.in.(')
    } finally {
      torneosEnJuego = []
      gruposEnJuego = []
      fallaConTorneos = false
    }
  })

  it('más rondas de torneo que el tope: entra siempre el mismo recorte, y el feed sale incompleto y sin cache', async () => {
    torneosEnJuego = [{ id: 't1', status: 'in_progress', date_start: fechaHoyChile(new Date()), date_end: null }]
    const ids = Array.from({ length: 130 }, (_, i) => `r-${String(i).padStart(3, '0')}`)
    try {
      const filtroDe = () => consultas.filter((c) => c.tabla === 'rondas_libres').map((c) => (c.filtros.find((f) => f.startsWith('or:')) ?? '').split('id.in.(')[1] ?? '').pop()
      gruposEnJuego = [...ids].reverse().map((id) => ({ ronda_libre_id: id }))
      const primero = await feed()
      const or1 = filtroDe()
      gruposEnJuego = [...ids].sort(() => 0.5 - Math.random()).map((id) => ({ ronda_libre_id: id }))
      await feed()
      expect(filtroDe()).toBe(or1)
      expect(or1).toContain('r-000')
      expect(or1).not.toContain('r-129')
      expect(primero.completo).toBe(false)
      expect(primero.cacheControl).toBe('no-store')
    } finally {
      torneosEnJuego = []
      gruposEnJuego = []
    }
  })

  it('si falla la lectura de los torneos, el feed sale con el corte de siempre, incompleto y sin cache', async () => {
    fallaLecturaDeTorneos = true
    try {
      const { rondas, completo, cacheControl } = await feed()
      expect(rondas.length).toBeGreaterThan(0)
      expect(completo).toBe(false)
      expect(cacheControl).toBe('no-store')
    } finally {
      fallaLecturaDeTorneos = false
    }
  })

  it('sin torneos en juego el feed normal sigue completo y cacheable', async () => {
    const { completo, cacheControl } = await feed()
    expect(completo).toBe(true)
    expect(cacheControl).toContain('s-maxage')
  })

  it('scramble en el hoyo 3: una fila por equipo con el avance del equipo, no 4 jugadores en cero', async () => {
    const { rondas: [r], omitidas, cacheControl } = await feed()
    expect(r.jugadores).toEqual([
      { id: 'e1', nombre: 'Los Tigres', holesCompleted: 3, totalGross: 12, vsPar: 0, stablefordPts: null, totalHoles: 9 },
      { id: 'e2', nombre: 'Las Águilas', holesCompleted: 1, totalGross: 5, vsPar: 1, stablefordPts: null, totalHoles: 9 },
    ])
    expect(r.maxHolesCompleted).toBe(3)
    // El aviso al espectador cuenta los hoyos que cerró todo el grupo: Las Águilas solo cerraron el 1.
    expect(r.hoyosCerrados).toBe(1)
    // Personas en la ronda, no filas: la tarjeta sigue diciendo "4 jugadores".
    expect(r.totalJugadores).toBe(4)
    expect(omitidas).toEqual([])
    expect(cacheControl).toBe('public, s-maxage=10, stale-while-revalidate=20')
  })

  it('foursome usa el mismo camino (motor de foursome) y publica bruto vs par', async () => {
    rondas = [ronda({ formato_juego: 'foursome', modo_juego: 'neto' })]
    const { rondas: [r] } = await feed()
    expect(r.jugadores).toMatchObject([{ nombre: 'Los Tigres', holesCompleted: 3, vsPar: 0 }, { nombre: 'Las Águilas', holesCompleted: 1, vsPar: 1 }])
    expect(JSON.stringify(r)).not.toMatch(/"handicap|neto/)
  })

  it('9 hoyos desde el 10: cuenta los hoyos 10..18 del equipo', async () => {
    rondas = [ronda({ hoyo_inicio: 10 })]
    equipos = [equipo('e1', 'r1', 'Los Tigres', { '10': 4, '11': 4, '1': 9 })]
    const { rondas: [r] } = await feed()
    expect(r.jugadores).toMatchObject([{ nombre: 'Los Tigres', holesCompleted: 2, vsPar: 0 }])
    expect(r.maxHolesCompleted).toBe(2)
    expect(r.hoyosCerrados).toBe(2)
  })

  it('scramble recién creado (equipos sin scores): filas en cero, no se cae', async () => {
    equipos = [equipo('e1', 'r1', 'Los Tigres', {})]
    const { rondas: [r] } = await feed()
    expect(r.jugadores).toMatchObject([{ nombre: 'Los Tigres', holesCompleted: 0, vsPar: 0 }])
    expect(captureError).not.toHaveBeenCalled()
  })

  it('los equipos de TODAS las rondas de bola compartida salen en UNA query; stroke play no la hace', async () => {
    rondas = [
      ronda(),
      ronda({ id: 'r2', codigo: 'SCR2' }),
      ronda({ id: 'r3', codigo: 'IND1', formato_juego: 'stroke_play', ronda_libre_jugadores: [{ id: 'j9', nombre: 'Eva', user_id: null, scores: { '1': 4 }, handicap: null, tees: 'azul' }] }),
    ]
    equipos = [equipo('e1', 'r1', 'Los Tigres', { '1': 4 }), equipo('e2', 'r2', 'Los Pumas', { '1': 3, '2': 4 })]
    const { rondas: feedRondas } = await feed()
    const deEquipos = consultas.filter(c => c.tabla === 'ronda_equipos')
    expect(deEquipos).toHaveLength(1)
    expect(deEquipos[0].filtros).toContain('in:["ronda_id",["r1","r2"]]')
    // Desempate por id: equipos insertados en el mismo INSERT comparten created_at.
    expect(deEquipos[0].filtros).toContain('order:["created_at"]')
    expect(deEquipos[0].filtros).toContain('order:["id"]')
    expect(feedRondas.map(r => [r.codigo, (r.jugadores as Array<{ nombre: string }>).map(j => j.nombre)])).toEqual([
      ['SCR1', ['Los Tigres']], ['SCR2', ['Los Pumas']], ['IND1', ['Eva']],
    ])

    consultas.length = 0
    rondas = [ronda({ formato_juego: 'stroke_play' })]
    await feed()
    expect(consultas.map(c => c.tabla)).not.toContain('ronda_equipos')
  })

  it('si falla la lectura de equipos, los scramble SALEN del feed (no se publican vacíos), van en `omitidas` y la respuesta no se cachea; stroke play sigue', async () => {
    rondas = [
      ronda(),
      ronda({ id: 'r2', codigo: 'SCR2' }),
      ronda({ id: 'r3', codigo: 'IND1', formato_juego: 'stroke_play', ronda_libre_jugadores: [{ id: 'j9', nombre: 'Eva', user_id: null, scores: { '1': 4 }, handicap: null, tees: 'azul' }] }),
    ]
    errorEquipos = { message: 'canceling statement due to statement timeout' }
    const { rondas: feedRondas, omitidas, cacheControl } = await feed()
    expect(feedRondas.map(r => r.codigo)).toEqual(['IND1'])
    // La página des-sigue (también en el servidor) lo que no viene en el feed: las
    // omitidas siguen en juego y tienen que seguir seguidas.
    expect(omitidas).toEqual(['SCR1', 'SCR2'])
    expect(cacheControl).toBe('no-store')
    // Un solo registro del error, no uno por ronda, mientras la base ya está saturada.
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledWith(errorEquipos, expect.objectContaining({ context: 'api.en-vivo.equipos' }))
  })

  it('`completo`: true con menos rondas que el tope; false al llegar al tope (hay rondas en juego fuera del feed)', async () => {
    const lote = (n: number) => Array.from({ length: n }, (_, i) => ronda({ id: `r${i}`, codigo: `C${i}`, formato_juego: 'stroke_play' }))
    rondas = [ronda({ formato_juego: 'stroke_play' })]
    expect((await feed()).completo).toBe(true)
    // El tope que recibe la query es el mismo con el que se compara: si alguien
    // cambia `.limit()` sin tocar LIMITE_FEED, `completo` mentiría.
    expect(consultas.find(c => c.tabla === 'rondas_libres')?.filtros).toContain('limit:[50]')
    rondas = lote(49)
    expect((await feed()).completo).toBe(true)
    rondas = lote(50)
    const lleno = await feed()
    expect(lleno.rondas).toHaveLength(50)
    expect(lleno.completo).toBe(false)
  })

  it('una ronda que falla al armarse también va en `omitidas` (aislamiento por ronda)', async () => {
    rondas = [
      ronda({ course_id: 'c-rota' }),
      ronda({ id: 'r3', codigo: 'IND1', formato_juego: 'stroke_play', ronda_libre_jugadores: [{ id: 'j9', nombre: 'Eva', user_id: null, scores: { '1': 4 }, handicap: null, tees: 'azul' }] }),
    ]
    const { rondas: feedRondas, omitidas, cacheControl } = await feed()
    expect(feedRondas.map(r => r.codigo)).toEqual(['IND1'])
    expect(omitidas).toEqual(['SCR1'])
    expect(cacheControl).toBe('no-store')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'api.en-vivo.ronda', meta: { codigo: 'SCR1' } }))
  })
})
