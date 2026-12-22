import { describe, it, expect } from 'vitest'
import {
  enrichPlaying,
  proximoTorneo,
  enrichOrganizing,
  buildFinalizados,
} from './dashboard-derive'
import type { Tournament } from './types'

const NOW = new Date('2026-06-03T12:00:00Z').getTime()

function torneo(over: Partial<Tournament> = {}): Tournament {
  return { id: 't1', name: 'T', slug: 's', status: 'open', date_start: null, ...over }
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
