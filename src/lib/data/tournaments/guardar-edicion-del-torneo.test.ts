// Guardado de «Editar torneo» (revisión Fable #1085, P1): lo fijo no viaja, el UPDATE lleva el estado y 0 filas es
// «cambió de estado», nunca un éxito mudo. Con la cancha nueva, los tees de los inscritos se remapean.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))
const mockRemapear = vi.fn(async (..._a: unknown[]) => 0)
vi.mock('./remapear-tees-por-cancha', () => ({ remapearTeesPorCambioDeCancha: (...a: unknown[]) => mockRemapear(...a) }))

import { errorDelHcpPct, guardarEdicionDelTorneo } from './guardar-edicion-del-torneo'
import { MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES } from '@/golf/tournament-config-validator'
import { MOTIVO_FORMATO_FIJO_POR_LLAVE } from '@/golf/torneo/edicion-del-torneo'
import type { CandadosDeLaEdicion, EdicionDelTorneo } from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', modo: 'neto', holeCount: 9, hoyoInicio: 10,
  coverImageUrl: null, dateStart: '2026-12-10', totalRounds: 1,
}
const libre: CandadosDeLaEdicion = { estructuraBloqueada: false, canchaBloqueada: false }
const enJuego: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: true }
const abierto: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: false }

beforeEach(() => { mockCapture.mockClear(); mockRemapear.mockClear() })

describe('guardarEdicionDelTorneo — guard de estado en el UPDATE', () => {
  type Resp = { data: unknown; error: unknown }
  const cliente = (resp: Resp, golpes = 0, opts: { errorEquipos?: boolean; fechaRonda2?: string; grupos?: Array<{ ronda_libre_id: string | null }>; errorGrupos?: boolean } = {}) => {
    const llamadas: unknown[][] = []
    const q: Record<string, unknown> = {}
    for (const m of ['update', 'eq', 'in']) q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return q }
    q.select = (...a: unknown[]) => { llamadas.push(['select', ...a]); return Promise.resolve(resp) }
    const cats: Record<string, unknown> = {}
    cats.update = (...a: unknown[]) => { llamadas.push(['categories.update', ...a]); return cats }
    let eqs = 0
    cats.eq = () => (++eqs % 2 === 0 ? Promise.resolve({ error: opts.errorEquipos ? { message: 'x' } : null }) : cats)
    const conteo = { select: () => ({ eq: () => Promise.resolve({ count: golpes, error: null }) }) }
    const r2: Record<string, unknown> = {}
    r2.select = () => r2
    r2.eq = () => r2
    r2.maybeSingle = () => Promise.resolve({ data: opts.fechaRonda2 ? { date: opts.fechaRonda2 } : null, error: null })
    const grupos = {
      select: (...a: unknown[]) => {
        llamadas.push(['tournament_groups.select', ...a])
        return { eq: () => Promise.resolve(opts.errorGrupos ? { data: null, error: { message: 'x' } } : { data: opts.grupos ?? [], error: null }) }
      },
    }
    const tablas: Record<string, unknown> = { hole_scores: conteo, categories: cats, tournament_rounds: r2, tournament_groups: grupos }
    const sb = { from: (t: string) => tablas[t] ?? q } as never
    return { sb, llamadas }
  }
  const antes = { format: 'scramble', course_id: 'c1', total_rounds: 1, date_end: '2026-12-10', status: 'draft', modo_juego: 'neto' }

  it('con la estructura: solo en borrador, con select para saber si tocó la fila', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
    expect(llamadas).toContainEqual(['in', 'status', ['draft']])
    expect(llamadas).toContainEqual(['select', 'id'])
  })

  it('solo la cancha: borrador o abierto', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, abierto, antes)
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open']])
  })

  it('todo fijo: sin guard de estado (nombre, fecha y portada se editan siempre)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, enJuego, antes)
    expect(llamadas.some((l) => l[0] === 'in')).toBe(false)
  })

  it('primera salida con todo lo demás fijo: se escribe y el UPDATE exige el torneo sin empezar (PR 11b)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', { ...base, firstTeeTime: '09:30' }, enJuego, { ...antes, status: 'open' })
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open']])
    expect(llamadas.find((l) => l[0] === 'update')![1]).toMatchObject({ first_tee_time: '09:30' })
  })
  it('«Si hay empate» se cambia en juego y con golpes; el UPDATE exige el torneo sin cerrar', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 12)
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, desempate: 'empate' }, enJuego, { ...antes, status: 'in_progress' }))
      .toMatchObject({ estado: 'ok' })
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open', 'active', 'in_progress']])
    expect(llamadas.find((l) => l[0] === 'update')![1]).toMatchObject({ desempate: null })
  })
  it.each(['closed', 'published'])('«Si hay empate» con el torneo %s: se rechaza sin escribir', async (status) => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, desempate: 'empate' }, enJuego, { ...antes, status }))
      .toEqual({ estado: 'desempate-fijo' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })
  it('con la estructura abierta manda el estado más estricto', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', { ...base, desempate: 'ultimos_hoyos' }, libre, antes)
    expect(llamadas).toContainEqual(['in', 'status', ['draft']])
  })
  it('match play no tiene la opción: se rechaza', async () => {
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'match_play', desempate: 'empate' }, enJuego, { ...antes, format: 'match_play' }))
      .toMatchObject({ estado: 'dato-invalido' })
  })

  it('primera salida con salidas armadas: se rechaza sin escribir (P1 Fable 11b)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { grupos: [{ ronda_libre_id: null }] })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, firstTeeTime: '09:30' }, enJuego, { ...antes, status: 'open' }))
      .toEqual({ estado: 'salidas-armadas' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('primera salida sin poder leer los grupos: 500 reintentable, sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { errorGrupos: true })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, firstTeeTime: '09:30' }, enJuego, { ...antes, status: 'open' }))
      .toEqual({ estado: 'tarjetas-sin-leer' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('primera salida con golpes: no se escribe', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 3)
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, firstTeeTime: '09:30' }, enJuego, antes)).toEqual({ estado: 'con-golpes' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('sin primera salida y todo fijo: no lee los grupos', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { grupos: [{ ronda_libre_id: null }] })
    expect(await guardarEdicionDelTorneo(sb, 't', base, enJuego, antes)).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
    expect(llamadas.some((l) => l[0] === 'tournament_groups.select')).toBe(false)
  })

  it('0 filas = el torneo cambió de estado (antes era un éxito mudo)', async () => {
    const { sb } = cliente({ data: [], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'cambio-de-estado' })
  })

  it('tabla propia y la base sin stableford_points: dice por qué (no «revisa tu señal», que nunca se arregla reintentando)', async () => {
    const { sb } = cliente({ data: null, error: { code: 'PGRST204', message: "Could not find the 'stableford_points' column of 'tournaments' in the schema cache" } })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'dato-invalido', mensaje: MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES })
    expect(mockCapture).toHaveBeenCalled()
  })

  it('error de la base: rechazado y se reporta', async () => {
    const { sb } = cliente({ data: null, error: { message: 'x' } })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'rechazado' })
    expect(mockCapture).toHaveBeenCalled()
  })

  it('borrador con golpes: no escribe la estructura', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 4)
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'con-golpes' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('un formato de otra estructura se rechaza (scramble → stroke play)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'stroke_play' }, libre, antes)).toEqual({ estado: 'formato-invalido' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('con llave (bracket_mode) el formato no deja match play: dato-invalido con el motivo, sin escribir', async () => {
    const antesLlave = { ...antes, format: 'match_play', bracket_mode: 'single_elimination' }
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'stroke_play' }, libre, antesLlave))
      .toEqual({ estado: 'dato-invalido', mensaje: MOTIVO_FORMATO_FIJO_POR_LLAVE })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('con llave y un formato guardado que no es match play (inalcanzable hoy): falla cerrado aunque no lo cambie', async () => {
    const antesRaro = { ...antes, format: 'stroke_play', bracket_mode: 'single_elimination' }
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'stroke_play' }, libre, antesRaro))
      .toEqual({ estado: 'dato-invalido', mensaje: MOTIVO_FORMATO_FIJO_POR_LLAVE })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('con llave, seguir en match play se guarda; sin llave, match play → stroke sigue la regla general', async () => {
    const antesLlave = { ...antes, format: 'match_play', bracket_mode: 'single_elimination' }
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'match_play' }, libre, antesLlave)).toMatchObject({ estado: 'ok' })
    const { sb: sb2 } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb2, 't', { ...base, format: 'stroke_play' }, libre, { ...antesLlave, bracket_mode: null }))
      .toEqual({ estado: 'formato-invalido' })
  })

  it('cancha nueva: remapea los tees y devuelve cuántos quedaron sin tee', async () => {
    mockRemapear.mockResolvedValueOnce(2)
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, abierto, antes)).toEqual({ estado: 'ok', teesSinEquivalente: 2 })
    expect(mockRemapear).toHaveBeenCalledWith(sb, 't', 'c2')
  })

  it('misma cancha: el remapeo corre igual (idempotente) — un reintento tras un fallo lo necesita', async () => {
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, abierto, antes)
    expect(mockRemapear).toHaveBeenCalledWith(sb, 't', 'c1')
  })

  it('P1: fallan los equipos tras cambiar la cancha → el reintento (cancha ya guardada) remapea los tees', async () => {
    const copa = { ...antes, format: 'match_play' }
    const edicion = { ...base, format: 'match_play', hoyoInicio: 1, courseId: 'c2', equipos: [{ id: 'k1', name: 'Juniors' }, { id: 'k2', name: 'Seniors' }] }
    const a = cliente({ data: [{ id: 't' }], error: null }, 0, { errorEquipos: true })
    expect(await guardarEdicionDelTorneo(a.sb, 't', edicion, libre, copa)).toEqual({ estado: 'rechazado', teesSinEquivalente: 0 })
    // Los tees se remapearon ANTES de fallar los equipos.
    expect(mockRemapear).toHaveBeenCalledTimes(1)
    mockRemapear.mockClear()
    // Reintento: la base ya tiene la cancha c2 (antes.course_id === courseId) y el remapeo corre igual.
    const b = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(b.sb, 't', edicion, libre, { ...copa, course_id: 'c2' })).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
    expect(mockRemapear).toHaveBeenCalledWith(b.sb, 't', 'c2')
  })

  it('torneo en juego: los tees no se tocan', async () => {
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, enJuego, antes)
    expect(mockRemapear).not.toHaveBeenCalled()
  })

  it('abierto con golpes: no se cambia la cancha (el servidor lo revisa, no solo la pantalla)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 3)
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, abierto, antes)).toEqual({ estado: 'con-golpes' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('no se pudieron revisar los tees: se guarda igual, se reporta y se avisa (null)', async () => {
    mockRemapear.mockRejectedValueOnce(new Error('x'))
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, abierto, antes)).toEqual({ estado: 'ok', teesSinEquivalente: null })
    expect(mockCapture).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.editar.tees' }))
  })

  it('copa en borrador: renombra los equipos; en un torneo que no es copa, no', async () => {
    const copa = { ...antes, format: 'match_play' }
    const equipos = [{ id: 'k1', name: 'Juniors' }]
    const a = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(a.sb, 't', { ...base, format: 'match_play', hoyoInicio: 1, equipos }, libre, copa)
    expect(a.llamadas).toContainEqual(['categories.update', { name: 'Juniors' }])
    const b = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(b.sb, 't', { ...base, equipos }, libre, antes)
    expect(b.llamadas.some((l) => l[0] === 'categories.update')).toBe(false)
  })

  describe('valida lo mismo que la pantalla', () => {
    const sinUpdate = (ll: unknown[][]) => ll.some((l) => l[0] === 'update')

    it('fecha después de la ronda 2: dato inválido, sin escribir', async () => {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { fechaRonda2: '2026-12-12' })
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, dateStart: '2026-12-14' }, abierto, { ...antes, total_rounds: 2, date_end: '2026-12-12' })
      expect(r).toEqual({ estado: 'dato-invalido', mensaje: 'La fecha no puede quedar después de la ronda 2.' })
      expect(sinUpdate(llamadas)).toBe(false)
    })

    it('el mismo día que la ronda 2 sí vale', async () => {
      const { sb } = cliente({ data: [{ id: 't' }], error: null }, 0, { fechaRonda2: '2026-12-12' })
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, dateStart: '2026-12-12' }, abierto, { ...antes, total_rounds: 2 })
      expect(r.estado).toBe('ok')
    })

    it('match play por el 10 (que no juega): se guarda por el 1, no se rechaza', async () => {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'match_play', holeCount: 9, hoyoInicio: 10 }, libre, { ...antes, format: 'match_play' })
      expect(r.estado).toBe('ok')
      expect(llamadas.find((l) => l[0] === 'update')?.[1]).toMatchObject({ hoyo_inicio: 1 })
    })

    it('hoyos fuera de las opciones (12): dato inválido; con la estructura fija no se revisan (no viajan)', async () => {
      const a = cliente({ data: [{ id: 't' }], error: null })
      expect((await guardarEdicionDelTorneo(a.sb, 't', { ...base, holeCount: 12 }, libre, antes)).estado).toBe('dato-invalido')
      const b = cliente({ data: [{ id: 't' }], error: null })
      expect((await guardarEdicionDelTorneo(b.sb, 't', { ...base, holeCount: 12 }, enJuego, antes)).estado).toBe('ok')
    })

    it('equipos con el mismo nombre (sin mirar mayúsculas): dato inválido', async () => {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
      const equipos = [{ id: 'k1', name: 'Leones' }, { id: 'k2', name: ' leones ' }]
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'match_play', hoyoInicio: 1, equipos }, libre, { ...antes, format: 'match_play' })
      expect(r).toEqual({ estado: 'dato-invalido', mensaje: 'Los dos equipos no pueden llamarse igual.' })
      expect(sinUpdate(llamadas)).toBe(false)
    })
  })

  describe('3a vuelta Fable', () => {
    it('P2-A: candados {estructura abierta, cancha cerrada} con golpes → con-golpes (los candados los manda el cliente)', async () => {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 2)
      const r = await guardarEdicionDelTorneo(sb, 't', base, { estructuraBloqueada: false, canchaBloqueada: true }, antes)
      expect(r).toEqual({ estado: 'con-golpes' })
      expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    })

    it('P2-B: 18 hoyos con un 10 guardado → ok y escribe hoyo_inicio 1', async () => {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, holeCount: 18, hoyoInicio: 10 }, libre, antes)
      expect(r.estado).toBe('ok')
      expect(llamadas.find((l) => l[0] === 'update')?.[1]).toMatchObject({ hole_count: 18, hoyo_inicio: 1 })
    })

    it('un formato fuera de FORMAT_META que no cambia se guarda (solo el nombre)', async () => {
      const { sb } = cliente({ data: [{ id: 't' }], error: null })
      const r = await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'skins', hoyoInicio: 1 }, libre, { ...antes, format: 'skins' })
      expect(r.estado).toBe('ok')
    })

    it('P2-C: fallan los equipos → el rechazo trae los tees sin equivalente; el reintento da 0 (ya remapeados)', async () => {
      const copa = { ...antes, format: 'match_play' }
      const edicion = { ...base, format: 'match_play', hoyoInicio: 1, courseId: 'c2', equipos: [{ id: 'k1', name: 'Juniors' }, { id: 'k2', name: 'Seniors' }] }
      mockRemapear.mockResolvedValueOnce(2).mockResolvedValueOnce(0)
      const a = cliente({ data: [{ id: 't' }], error: null }, 0, { errorEquipos: true })
      expect(await guardarEdicionDelTorneo(a.sb, 't', edicion, libre, copa)).toEqual({ estado: 'rechazado', teesSinEquivalente: 2 })
      const b = cliente({ data: [{ id: 't' }], error: null })
      expect(await guardarEdicionDelTorneo(b.sb, 't', edicion, libre, { ...copa, course_id: 'c2' })).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
      expect(mockRemapear).toHaveBeenCalledTimes(2)
    })
  })

  // PR 2b: el hándicap de juego se cambia antes de iniciar. Stroke play neto con la inscripción abierta.
  const strokeNeto: EdicionDelTorneo = { ...base, format: 'stroke_play', holeCount: 18, hoyoInicio: 1 }
  const antesStroke = { ...antes, format: 'stroke_play', status: 'open' }

  it('hcp_pct cambiado con la inscripción abierta: se escribe, y el UPDATE exige el torneo sin empezar', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, abierto, antesStroke)).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
    expect(llamadas.find((l) => l[0] === 'update')?.[1]).toMatchObject({ hcp_pct: 85 })
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open']])
  })

  it('hcp_pct con cancha y estructura fijas (abierto): igual exige sin empezar — otra pestaña pudo iniciarlo', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 90 }, enJuego, antesStroke)
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open']])
  })

  it('el torneo empezó: rechaza el % sin escribir nada (ni el nombre)', async () => {
    for (const status of ['in_progress', 'closed', 'published']) {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
      expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, enJuego, { ...antesStroke, status })).toEqual({ estado: 'hcp-pct-fijo' })
      expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    }
  })

  it('inicio abortado: borrador/abierto con una tarjeta ya armada (al % de entonces) rechaza el %, sin escribir nada', async () => {
    for (const status of ['draft', 'open']) {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { grupos: [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }] })
      expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, enJuego, { ...antesStroke, status })).toEqual({ estado: 'con-tarjetas' })
      expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    }
  })

  it('sin poder leer los grupos: no escribe nada (500 reintentable) y lo reporta', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { errorGrupos: true })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, abierto, antesStroke)).toEqual({ estado: 'tarjetas-sin-leer' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    expect(mockCapture).toHaveBeenCalled()
  })

  // Fable v2: lo que la tarjeta hereda (no solo el %) queda fijo mientras haya una colgada de un inicio que falló.
  // El inicio la salta al reintentar: cambiar hoyos o cancha mezclaría tarjetas; cambiar la modalidad o el formato
  // lo dejaría en un 409 eterno.
  const colgada = { grupos: [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }] }
  it('18→9 con una tarjeta colgada (vuelto a borrador): con-tarjetas, sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, colgada)
    const r = await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, holeCount: 9 }, libre, { ...antesStroke, status: 'draft' })
    expect(r).toEqual({ estado: 'con-tarjetas' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })
  it('neto → gross con una tarjeta colgada: con-tarjetas, sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, colgada)
    const r = await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, modo: 'gross' }, libre, { ...antesStroke, status: 'draft', modo_juego: 'neto' })
    expect(r).toEqual({ estado: 'con-tarjetas' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })
  it('cambio de cancha con una tarjeta colgada (inscripción abierta): con-tarjetas, sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, colgada)
    const r = await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, courseId: '00000000-0000-4000-8000-000000000009' }, abierto, antesStroke)
    expect(r).toEqual({ estado: 'con-tarjetas' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })
  it('el torneo empezó y viaja el %: hcp-pct-fijo (el torneo empezó), sin leer los grupos', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, colgada)
    expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, enJuego, { ...antesStroke, status: 'in_progress' })).toEqual({ estado: 'hcp-pct-fijo' })
    expect(llamadas.some((l) => l[0] === 'tournament_groups.select')).toBe(false)
  })

  it('grupos armados sin tarjeta: el % se guarda (las tarjetas se arman al iniciar con el nuevo)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { grupos: [{ ronda_libre_id: null }] })
    expect((await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, abierto, antesStroke)).estado).toBe('ok')
    expect(llamadas.find((l) => l[0] === 'update')?.[1]).toMatchObject({ hcp_pct: 85 })
  })

  it('tarjeta armada y el % NO viaja: no lee los grupos y el nombre se guarda', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 0, { grupos: [{ ronda_libre_id: 'r1' }] })
    expect((await guardarEdicionDelTorneo(sb, 't', strokeNeto, enJuego, antesStroke)).estado).toBe('ok')
    expect(llamadas.some((l) => l[0] === 'tournament_groups.select')).toBe(false)
  })

  it('el torneo empezó y el % NO viaja: nombre y fecha se guardan como siempre', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect((await guardarEdicionDelTorneo(sb, 't', strokeNeto, enJuego, { ...antesStroke, status: 'in_progress' })).estado).toBe('ok')
    expect(llamadas.find((l) => l[0] === 'update')?.[1]).not.toHaveProperty('hcp_pct')
  })

  it('con golpes: no escribe el % aunque el estado diga sin empezar', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 3)
    expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, enJuego, antesStroke)).toEqual({ estado: 'con-golpes' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('0 filas (otra pestaña lo inició entre medio): cambio de estado, nunca un éxito mudo', async () => {
    const { sb } = cliente({ data: [], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...strokeNeto, hcpPct: 85 }, abierto, antesStroke)).toEqual({ estado: 'cambio-de-estado' })
  })

  it('un % fuera de las opciones, o en gross / bola compartida: dato inválido, sin escribir', async () => {
    const casos: Array<[EdicionDelTorneo, typeof antesStroke]> = [
      [{ ...strokeNeto, hcpPct: 60 }, antesStroke],
      [{ ...strokeNeto, modo: 'gross', hcpPct: 85 }, { ...antesStroke, status: 'draft' }],
      [{ ...base, hcpPct: 85 }, { ...antes }],
    ]
    for (const [e, a] of casos) {
      const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
      expect((await guardarEdicionDelTorneo(sb, 't', e, a.status === 'draft' ? libre : abierto, a)).estado).toBe('dato-invalido')
      expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    }
  })
})

describe('errorDelHcpPct — la modalidad y el formato que QUEDAN', () => {
  const abiertoNeto = { format: 'stroke_play', modo_juego: 'neto' }
  it('estructura fija: manda la modalidad guardada, no la que trae el cuerpo', () => {
    expect(errorDelHcpPct(85, { format: 'stroke_play', modo: 'gross' }, { estructuraBloqueada: true, canchaBloqueada: false }, abiertoNeto)).toBeNull()
    expect(errorDelHcpPct(85, { format: 'stroke_play', modo: 'neto' }, { estructuraBloqueada: true, canchaBloqueada: false }, { ...abiertoNeto, modo_juego: 'gross' })).toMatch(/solo se elige en neto/)
  })
  it('estructura abierta: manda lo editado (pasar a neto y elegir el % en el mismo guardado)', () => {
    expect(errorDelHcpPct(85, { format: 'stroke_play', modo: 'neto' }, { estructuraBloqueada: false, canchaBloqueada: false }, { ...abiertoNeto, modo_juego: 'gross' })).toBeNull()
  })
  it('best ball sí; scramble y foursome no', () => {
    const libreEstr = { estructuraBloqueada: false, canchaBloqueada: false }
    expect(errorDelHcpPct(85, { format: 'best_ball', modo: 'neto' }, libreEstr, abiertoNeto)).toBeNull()
    expect(errorDelHcpPct(85, { format: 'scramble', modo: 'neto' }, libreEstr, abiertoNeto)).not.toBeNull()
    expect(errorDelHcpPct(85, { format: 'foursome', modo: 'neto' }, libreEstr, abiertoNeto)).not.toBeNull()
  })
  it('las seis opciones valen; 60 o 101 no', () => {
    for (const p of [100, 95, 90, 85, 80, 75]) expect(errorDelHcpPct(p, { format: 'stroke_play', modo: 'neto' }, { estructuraBloqueada: false, canchaBloqueada: false }, abiertoNeto)).toBeNull()
    expect(errorDelHcpPct(60, { format: 'stroke_play', modo: 'neto' }, { estructuraBloqueada: false, canchaBloqueada: false }, abiertoNeto)).toMatch(/no se puede elegir/)
    expect(errorDelHcpPct(101, { format: 'stroke_play', modo: 'neto' }, { estructuraBloqueada: false, canchaBloqueada: false }, abiertoNeto)).toMatch(/no se puede elegir/)
  })
})

describe('guardarEdicionDelTorneo — puntos Stableford', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }
  const antesSt = { format: 'stableford', course_id: 'c1', total_rounds: 1, date_end: '2026-12-10', status: 'draft', modo_juego: 'neto' }
  const st = { ...base, format: 'stableford', hoyoInicio: 1 }
  const sb = () => {
    const llamadas: unknown[][] = []
    const q: Record<string, unknown> = {}
    for (const m of ['update', 'eq', 'in']) q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return q }
    q.select = () => Promise.resolve({ data: [{ id: 't' }], error: null })
    const conteo = { select: () => ({ eq: () => Promise.resolve({ count: 0, error: null }) }) }
    const grupos = { select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }
    return { sb: { from: (t: string) => (t === 'hole_scores' ? conteo : t === 'tournament_groups' ? grupos : q) } as never, llamadas }
  }

  it('una tabla inválida no se guarda', async () => {
    const r = await guardarEdicionDelTorneo(sb().sb, 't', { ...st, stablefordPoints: { ...PROPIA, par: 9 } }, libre, antesSt)
    expect(r.estado).toBe('dato-invalido')
  })

  it('una tabla propia en otro formato no se guarda', async () => {
    const r = await guardarEdicionDelTorneo(sb().sb, 't', { ...st, format: 'stroke_play', stablefordPoints: PROPIA }, libre, antesSt)
    expect(r.estado).toBe('dato-invalido')
  })

  it('la válida se escribe con la estructura (borrador)', async () => {
    const { sb: c, llamadas } = sb()
    expect((await guardarEdicionDelTorneo(c, 't', { ...st, stablefordPoints: PROPIA }, libre, antesSt)).estado).toBe('ok')
    expect(llamadas.find((l) => l[0] === 'update')![1]).toMatchObject({ stableford_points: PROPIA })
  })
})
