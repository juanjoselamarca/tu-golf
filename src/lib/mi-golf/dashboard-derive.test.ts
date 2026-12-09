import { describe, it, expect } from 'vitest'
import {
  enrichPlaying,
  proximoTorneo,
  enrichOrganizing,
  buildFinalizados,
  buildFinishedRondas,
  emparejarConHistorial,
  injectUltimaRondaDetalle,
} from './dashboard-derive'
import type { Tournament, HistoricalRound, RondaLibre } from './types'
import type { RondaNormalizada, MotivoFueraDeNumeros } from '@/golf/stats/rondas-normalizadas'

const NOW = new Date('2026-06-03T12:00:00Z').getTime()

function torneo(over: Partial<Tournament> = {}): Tournament {
  return { id: 't1', name: 'T', slug: 's', status: 'open', date_start: null, ...over }
}
function ronda(over: Partial<RondaLibre> = {}): RondaLibre {
  return { id: 'r1', codigo: 'ABC', course_name: 'Los Leones', fecha: '2026-06-03', estado: 'finalizada', holes: 18, hoyo_inicio: 1, formato_juego: null, ...over }
}
function normalizada(id: string, vsPar: number | null, fueraDePromedios: MotivoFueraDeNumeros | null = null): RondaNormalizada {
  return {
    id, course_name: 'Los Leones', played_at: '2026-06-03', scores: [], total_gross: 85, holes_played: 18,
    import_source: null, parPerHole: null, vsPar, tarjeta: [], pares: [], hoyosEstimados: [],
    bucket: 18, fueraDePromedios, cuentaHoyoAHoyo: false,
  }
}
function hist(over: Partial<HistoricalRound> = {}): HistoricalRound {
  return { id: 'h1', total_gross: 85, course_name: 'Los Leones', played_at: '2026-06-03', diferencial: 12, holes_played: 18, ...over }
}

describe('enrichPlaying', () => {
  it('calcula diasRestantes desde date_start', () => {
    const t = torneo({ date_start: '2026-06-06T12:00:00Z' })
    const [r] = enrichPlaying([t], NOW)
    expect(r.diasRestantes).toBe(3)
    expect(r.horaSalida).toBeNull()
    expect(r.estado).toBe('por_jugar')
  })
  it('diasRestantes = 0 si no hay date_start', () => {
    expect(enrichPlaying([torneo()], NOW)[0].diasRestantes).toBe(0)
  })
  it('auditoría 16-nov: un in_progress de abril que nadie cerró NO aparece en "Jugando en"', () => {
    const res = enrichPlaying([
      torneo({ id: 'zombie', status: 'in_progress', date_start: '2026-04-20' }),
      torneo({ id: 'hoy', status: 'in_progress', date_start: '2026-06-03' }),
    ], NOW)
    expect(res.map((t) => t.id)).toEqual(['hoy'])
    expect(res[0].estado).toBe('en_curso')
  })
  it('diasRestantes en días de Chile: 23:00 del 2-jun en Chile (03:00 UTC del 3) ve el torneo del 3 como "mañana"', () => {
    const nocheChile = new Date('2026-06-03T03:00:00Z').getTime()
    const [r] = enrichPlaying([torneo({ date_start: '2026-06-03' })], nocheChile)
    expect(r.diasRestantes).toBe(1)
  })
})

describe('proximoTorneo', () => {
  it('con dos por jugar en la semana elige el más cercano por date_start, sin importar el orden de la lectura', () => {
    const lejos = torneo({ id: 'lejos', date_start: '2026-06-08' })
    const cerca = torneo({ id: 'cerca', date_start: '2026-06-05' })
    expect(proximoTorneo(enrichPlaying([lejos, cerca], NOW))?.id).toBe('cerca')
    expect(proximoTorneo(enrichPlaying([cerca, lejos], NOW))?.id).toBe('cerca')
  })
  it('encuentra torneo dentro de 7 días', () => {
    const enriched = enrichPlaying([torneo({ date_start: '2026-06-05T12:00:00Z' })], NOW)
    expect(proximoTorneo(enriched)?.id).toBe('t1')
  })
  it('ignora torneo a más de 7 días', () => {
    const enriched = enrichPlaying([torneo({ date_start: '2026-06-20T12:00:00Z' })], NOW)
    expect(proximoTorneo(enriched)).toBeNull()
  })
  it('vuelta 1 Fable: un in_progress que empezó AYER (sábado sin cerrar, visto el domingo) llega al hero como en curso', () => {
    const enriched = enrichPlaying([torneo({ status: 'in_progress', date_start: '2026-06-02' })], NOW)
    const hero = proximoTorneo(enriched)
    expect(hero?.estado).toBe('en_curso')
    expect(hero?.diasRestantes).toBe(-1)
  })
  it('día 2 de un torneo de varios días: en curso gana sobre uno por jugar en 3 días', () => {
    const enriched = enrichPlaying([
      torneo({ id: 'prox', status: 'open', date_start: '2026-06-06' }),
      torneo({ id: 'multi', status: 'in_progress', date_start: '2026-06-02', date_end: '2026-06-04' }),
    ], NOW)
    expect(proximoTorneo(enriched)?.id).toBe('multi')
  })
  it('open vencido no aparece ni en "Jugando en" ni en finalizados (nunca se jugó)', () => {
    const vencido = torneo({ id: 'v', status: 'open', date_start: '2026-05-01' })
    expect(enrichPlaying([vencido], NOW)).toEqual([])
    expect(buildFinalizados([vencido], [], NOW)).toEqual([])
  })
  it('ignora torneo ya pasado (diasRestantes < 0)', () => {
    const enriched = enrichPlaying([torneo({ date_start: '2026-06-01T12:00:00Z' })], NOW)
    expect(proximoTorneo(enriched)).toBeNull()
  })
})

describe('enrichOrganizing', () => {
  it('filtra por estadoDelTorneo: por jugar o en curso; nunca finalizados ni zombies', () => {
    const res = enrichOrganizing([
      torneo({ id: 'a', status: 'open', date_start: '2026-06-10' }),
      torneo({ id: 'b', status: 'finished' }),
      torneo({ id: 'c', status: 'active', date_start: '2026-06-03' }),
      torneo({ id: 'z', status: 'in_progress', date_start: '2026-04-20' }),
    ], NOW)
    expect(res.map((t) => t.id)).toEqual(['a', 'c'])
    expect(res.map((t) => t.estado)).toEqual(['por_jugar', 'en_curso'])
    expect(res[0].hoyoActual).toBeNull()
  })
  it('el organizador ve su open vencido con "Fecha vencida" (es quien lo inicia o lo borra); el jugador no', () => {
    const vencido = torneo({ id: 'v', status: 'open', date_start: '2026-05-01' })
    const [r] = enrichOrganizing([vencido], NOW)
    expect(r.estado).toBe('vencido')
    expect(r.etiqueta).toBe('Fecha vencida')
    expect(enrichPlaying([vencido], NOW)).toEqual([])
  })
  it('etiqueta del organizador en los vivos sale de badgeDelTorneo', () => {
    const [r] = enrichOrganizing([torneo({ status: 'open', date_start: '2026-06-10' })], NOW)
    expect(r.etiqueta).toBe('Inscripciones abiertas')
  })
  it('inscritos = contarInscritos (aprobados), no 0 fijo', () => {
    const [r] = enrichOrganizing([
      torneo({ status: 'open', date_start: '2026-06-10', players: [{ status: 'approved' }, { status: 'approved' }, { status: 'withdrawn' }] }),
    ], NOW)
    expect(r.inscritos).toBe(2)
  })
})

describe('buildFinalizados', () => {
  it('toma los finalizados (estadoDelTorneo) de jugados + organizados, máx 2, el más reciente primero', () => {
    const played = [
      torneo({ id: 'p1', status: 'finished', date_start: '2026-05-01' }),
      torneo({ id: 'p2', status: 'closed', date_start: '2026-05-20' }),
    ]
    const organized = [torneo({ id: 'o1', status: 'finished', date_start: '2026-03-01' }), torneo({ id: 'o2', status: 'open', date_start: '2026-06-10' })]
    const res = buildFinalizados(played, organized, NOW)
    expect(res.map((t) => t.id)).toEqual(['p2', 'p1'])
  })
  it('incluye el torneo que nadie cerró pasada la fecha, y uno jugado Y organizado aparece una vez', () => {
    const zombie = torneo({ id: 'z', status: 'in_progress', date_start: '2026-04-20' })
    const res = buildFinalizados([zombie], [zombie], NOW)
    expect(res.map((t) => t.id)).toEqual(['z'])
  })
  it('limite: null = todos (pestaña Torneos), n = los n más recientes', () => {
    const fin = ['2026-01-01', '2026-02-01', '2026-03-01'].map((d, i) => torneo({ id: `f${i}`, status: 'finished', date_start: d }))
    expect(buildFinalizados(fin, [], NOW, null).map((t) => t.id)).toEqual(['f2', 'f1', 'f0'])
    expect(buildFinalizados(fin, [], NOW, 1).map((t) => t.id)).toEqual(['f2'])
    expect(buildFinalizados(fin, [], NOW)).toHaveLength(2)
  })
})

describe('buildFinishedRondas', () => {
  it('matchea por course_name + fecha y deja scores/parPerHole en null (historico slim)', () => {
    const rondas = [ronda()]
    const historico = [hist()]
    // Par real 71 en la normalizada: 85 → +14 (el par 72 inventado daba +13).
    const [r] = buildFinishedRondas(rondas, historico, [normalizada('h1', 14)])
    expect(r.total_gross).toBe(85)
    expect(r.vsPar).toBe(14)
    expect(r.scores).toBeNull()
    expect(r.parPerHole).toBeNull()
  })
  // Dead-end hunter 18-oct (repro en prod): dos rondas el mismo día en la misma cancha
  // (48 y 36) — el dashboard mostraba "48" en las dos y el Hero, la tarjeta de la otra.
  it('dos rondas el mismo día en la misma cancha: cada una con SU score (vínculo exacto)', () => {
    const rondas = [ronda({ id: 'nueva', miJugadorId: 'j2' }), ronda({ id: 'vieja', codigo: 'XYZ', miJugadorId: 'j1' })]
    const historico = [
      hist({ id: 'h48', total_gross: 48, holes_played: 9, rondaLibreJugadorId: 'j1' }),
      hist({ id: 'h36', total_gross: 36, holes_played: 9, rondaLibreJugadorId: 'j2' }),
    ]
    const res = buildFinishedRondas(rondas, historico, [])
    expect(res.map((r) => [r.id, r.total_gross, r.historicoId])).toEqual([['nueva', 36, 'h36'], ['vieja', 48, 'h48']])
  })
  it('filas viejas sin vínculo: cancha + fecha, cada fila una sola vez y en orden', () => {
    const rondas = [ronda({ id: 'nueva' }), ronda({ id: 'vieja', codigo: 'XYZ' })]
    const historico = [hist({ id: 'h1', total_gross: 80 }), hist({ id: 'h2', total_gross: 90 })]
    const pares = emparejarConHistorial(rondas, historico)
    expect(pares.get('nueva')?.id).toBe('h1')
    expect(pares.get('vieja')?.id).toBe('h2')
  })
  it('nunca toma la fila vinculada a OTRA ronda (aunque coincidan cancha y fecha)', () => {
    const rondas = [ronda({ id: 'sin-tarjeta', miJugadorId: 'j9' })]
    const historico = [hist({ id: 'ajena', rondaLibreJugadorId: 'j1' })]
    const [r] = buildFinishedRondas(rondas, historico, [normalizada('ajena', 3)])
    expect(r.historicoId).toBeNull()
    expect(r.total_gross).toBeNull()
  })
  it('sin match deja total_gross/vsPar en null', () => {
    const [r] = buildFinishedRondas([ronda({ course_name: 'Otra' })], [hist()], [normalizada('h1', 3)])
    expect(r.total_gross).toBeNull()
    expect(r.vsPar).toBeNull()
  })
  it('ronda fuera de los números (scramble) o sin normalizar: sin vs par, nunca uno inventado', () => {
    const [scramble] = buildFinishedRondas([ronda()], [hist()], [normalizada('h1', -9, 'bola_compartida')])
    expect(scramble.total_gross).toBe(85)
    expect(scramble.vsPar).toBeNull()
    const [sinNormalizar] = buildFinishedRondas([ronda()], [hist()], [])
    expect(sinNormalizar.vsPar).toBeNull()
  })
})

describe('injectUltimaRondaDetalle', () => {
  const base = buildFinishedRondas([ronda({ id: 'r1' }), ronda({ id: 'r2', codigo: 'XYZ' })], [hist(), hist({ id: 'h2' })], [])
  it('inyecta scores/parPerHole solo en la ronda con id coincidente', () => {
    const detalle = { scores: [4, 5, 3], parPerHole: [4, 4, 3] }
    const res = injectUltimaRondaDetalle(base, 'r1', detalle)
    expect(res.find((r) => r.id === 'r1')?.scores).toEqual([4, 5, 3])
    expect(res.find((r) => r.id === 'r2')?.scores).toBeNull()
  })
  it('detalle null devuelve el array sin cambios', () => {
    expect(injectUltimaRondaDetalle(base, 'r1', null)).toBe(base)
  })
})
