import { afterEach, describe, expect, it, vi } from 'vitest'
import { leerTopeDelEquipoAlVolver } from './tope-del-equipo-al-volver'

// Para forzar «formato de equipo sin política» (lo que colocar rechaza como `formato-desconocido`).
const sinPolitica = vi.hoisted(() => ({ activo: false }))
vi.mock('@/golf/torneo/gestion-en-juego', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/golf/torneo/gestion-en-juego')>()
  return { ...real, politicaDeColocar: (...a: Parameters<typeof real.politicaDeColocar>) => (sinPolitica.activo ? null : real.politicaDeColocar(...a)) }
})
afterEach(() => { sinPolitica.activo = false })

type Tablas = Record<string, Array<Record<string, unknown>>>

/** Supabase falso: select → eq / in (filtros) → await (filas) o maybeSingle (la primera). Registra qué tablas leyó. */
function svcFalso(tablas: Tablas, opciones: { fallaEn?: string } = {}) {
  const leidas: string[] = []
  const svc = {
    from: (tabla: string) => {
      leidas.push(tabla)
      const filtros: Array<(f: Record<string, unknown>) => boolean> = []
      const resultado = () => opciones.fallaEn === tabla
        ? { data: null, error: { message: 'timeout' } }
        : { data: (tablas[tabla] ?? []).filter((f) => filtros.every((p) => p(f))), error: null }
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { filtros.push((f) => f[c] === v); return q },
        in: (c: string, vs: unknown[]) => { filtros.push((f) => vs.includes(f[c])); return q },
        maybeSingle: async () => { const r = resultado(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (ok: (x: unknown) => unknown) => Promise.resolve(resultado()).then(ok),
      }
      return q
    },
  }
  return { svc: svc as never, leidas }
}

const T = 'T1'
const G = 'G1'
const torneo = (format: string, team_config: unknown = null) => ({ id: T, format, formato_juego: null, team_config })

describe('leerTopeDelEquipoAlVolver', () => {
  it('formato individual: sin tope, y no lee grupos', async () => {
    const { svc, leidas } = svcFalso({ tournaments: [torneo('stroke_play')] })
    expect(await leerTopeDelEquipoAlVolver(svc, T, ['p1'])).toBeNull()
    expect(leidas).toEqual(['tournaments'])
  })

  it('mejor bola de parejas con tarjeta: el tamaño que fijó el organizador', async () => {
    const { svc } = svcFalso({
      tournaments: [torneo('best_ball', { size: 2 })],
      tournament_group_players: [{ group_id: G, player_id: 'p1' }],
      tournament_groups: [{ id: G, ronda_libre_id: 'R1', handicap_comite: null }],
    })
    expect(await leerTopeDelEquipoAlVolver(svc, T, ['p1'])).toBe(2)
  })

  it('sin grupo, o grupo sin tarjeta (antes del inicio): sin tope', async () => {
    const sinGrupo = svcFalso({ tournaments: [torneo('best_ball', { size: 2 })] })
    expect(await leerTopeDelEquipoAlVolver(sinGrupo.svc, T, ['p1'])).toBeNull()
    const sinTarjeta = svcFalso({
      tournaments: [torneo('best_ball', { size: 2 })],
      tournament_group_players: [{ group_id: G, player_id: 'p1' }],
      tournament_groups: [{ id: G, ronda_libre_id: null, handicap_comite: null }],
    })
    expect(await leerTopeDelEquipoAlVolver(sinTarjeta.svc, T, ['p1'])).toBeNull()
  })

  it('scramble de parejas: el trío cuenta a todos los que vuelven (uno → impar → 3; la pareja → par → 2)', async () => {
    // 4 aprobados (dos parejas completas) + los retirados del grupo G.
    const tablas = (retirados: string[]): Tablas => ({
      tournaments: [torneo('scramble', { size: 2 })],
      players: [
        ...['a1', 'a2', 'a3', 'a4'].map((id) => ({ id, status: 'approved', tournament_id: T })),
        ...retirados.map((id) => ({ id, status: 'withdrawn', tournament_id: T })),
      ],
      tournament_group_players: [
        { group_id: 'G0', player_id: 'a1' }, { group_id: 'G0', player_id: 'a2' },
        { group_id: 'G2', player_id: 'a3' }, { group_id: 'G2', player_id: 'a4' },
        ...retirados.map((id) => ({ group_id: G, player_id: id })),
      ],
      tournament_groups: [
        { id: G, ronda_libre_id: 'R1', handicap_comite: null, tournament_id: T },
        { id: 'G0', ronda_libre_id: 'R0', handicap_comite: null, tournament_id: T },
        { id: 'G2', ronda_libre_id: 'R2', handicap_comite: null, tournament_id: T },
      ],
    })
    expect(await leerTopeDelEquipoAlVolver(svcFalso(tablas(['w1'])).svc, T, ['w1'])).toBe(3)
    expect(await leerTopeDelEquipoAlVolver(svcFalso(tablas(['w1', 'w2'])).svc, T, ['w1', 'w2'])).toBe(2)
  })

  it('formato de equipo con tarjeta y sin política: lanza (falla cerrado, la ruta responde 503), no «sin tope»', async () => {
    const { svc } = svcFalso({
      tournaments: [torneo('best_ball', { size: 2 })],
      tournament_group_players: [{ group_id: G, player_id: 'p1' }],
      tournament_groups: [{ id: G, ronda_libre_id: 'R1', handicap_comite: null }],
    })
    sinPolitica.activo = true
    await expect(leerTopeDelEquipoAlVolver(svc, T, ['p1'])).rejects.toThrow(/sin tope de equipo/)
  })

  it.each(['tournaments', 'tournament_group_players', 'tournament_groups'])('error al leer %s: lanza (la ruta responde 503)', async (tabla) => {
    const { svc } = svcFalso({
      tournaments: [torneo('best_ball', { size: 2 })],
      tournament_group_players: [{ group_id: G, player_id: 'p1' }],
      tournament_groups: [{ id: G, ronda_libre_id: 'R1', handicap_comite: null }],
    }, { fallaEn: tabla })
    await expect(leerTopeDelEquipoAlVolver(svc, T, ['p1'])).rejects.toBeTruthy()
  })
})
