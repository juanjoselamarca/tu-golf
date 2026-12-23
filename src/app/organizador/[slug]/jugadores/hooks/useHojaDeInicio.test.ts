import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useHojaDeInicio, errorDeLecturaDeInicio, TEXTO_GRUPOS_SIN_LEER, TEXTO_TEES_SIN_LEER, TEXTO_TEES_Y_GRUPOS_SIN_LEER } from './useHojaDeInicio'
import { idsSinTee } from '@/golf/courses/jugadores-sin-tee'
import type { PlayerRow } from '@/lib/data/tournaments/players'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { Player, Tournament, TournamentGroup } from '../types'

const tee = (id: string, nombre: string): CourseTeeRow => ({ id, nombre, genero: 'M', rating: 70, slope: 120, yardaje_total: null })
const fila = (id: string, o: Partial<PlayerRow> = {}): PlayerRow => ({
  id, tournament_id: 't', user_id: null, category_id: null, player_name: id, handicap_at_registration: 10, status: 'approved',
  tee_id: null, genero: 'M', profiles: null, categories: null, ...o,
})

describe('idsSinTee', () => {
  const tees = [tee('t-azul', 'Azul'), tee('t-blanco', 'Blanco')]

  it('sin tees en la cancha nadie falta', () => {
    expect(idsSinTee([fila('a')], [], null)).toEqual([])
  })

  it('el tee propio o el del torneo alcanzan; sin ninguno, falta', () => {
    const inscritos = [fila('a', { tee_id: 't-azul' }), fila('b'), fila('c', { status: 'withdrawn' })]
    expect(idsSinTee(inscritos, tees, null)).toEqual(['b'])
    expect(idsSinTee(inscritos, tees, 'Blanco')).toEqual([])
  })
})

describe('useHojaDeInicio', () => {
  const torneo = { id: 't', name: 'LB', slug: 'lb', course_id: 'c', status: 'draft', format: 'match_play' } as Tournament
  const jugadores = ['a', 'b'].map((id) => ({ id, player_name: id, handicap_at_registration: 5, status: 'approved', profiles: null, categories: null })) as Player[]
  const grupos = [{ id: 'g', name: 'Match 1', tee_time: null, sort_order: 0, ronda_libre_id: null, players: [{ id: 'x', player_id: 'a', playerName: 'a' }, { id: 'y', player_id: 'b', playerName: 'b' }] }] as TournamentGroup[]

  it('sin grupos leídos no afirma nada', () => {
    const { result } = renderHook(() => useHojaDeInicio({ tournament: torneo, players: jugadores, groups: [], gruposCargados: false, courseTees: [], teesCargados: true, categorias: [] }))
    expect(result.current.lista).toBeNull()
  })

  it('sin los tees leídos tampoco: «tee de todos» saldría en verde sin haberlos mirado', () => {
    const { result } = renderHook(() => useHojaDeInicio({ tournament: torneo, players: jugadores, groups: grupos, gruposCargados: true, courseTees: [], teesCargados: false, categorias: [] }))
    expect(result.current.lista).toBeNull()
  })

  it('con grupos, la lista sale del motivo de la fuente única', () => {
    const { result } = renderHook(() => useHojaDeInicio({ tournament: torneo, players: jugadores, groups: grupos, gruposCargados: true, courseTees: [], teesCargados: true, categorias: [] }))
    expect(result.current.lista?.motivo).toBeNull()
    expect(result.current.lista?.resumen).toBe('2 jugadores · 1 match')
  })

  describe('con llave', () => {
    const base = { tournament: torneo, players: jugadores, groups: grupos, gruposCargados: true, courseTees: [], teesCargados: true, categorias: [] }
    const itemLlave = (l: ReturnType<typeof useHojaDeInicio>['lista']) => l?.items.find((i) => i.clave === 'llave')

    it('sin leer la llave todavía no afirma nada', () => {
      const { result } = renderHook(() => useHojaDeInicio({ ...base, llave: undefined, llaveCargada: false }))
      expect(result.current.lista).toBeNull()
    })

    it('sin cruces: «Falta armar la llave», y bloquea', () => {
      const { result } = renderHook(() => useHojaDeInicio({ ...base, llave: { cruces: [] }, llaveCargada: true }))
      expect(itemLlave(result.current.lista)).toMatchObject({ titulo: 'Falta armar la llave', ok: false, bloquea: true })
    })

    it('armada con los aprobados y su grupo: «Llave armada»', () => {
      const cruces = [{ ronda: 1, posicion: 0, a: 'a', b: 'b', siembraA: 1, siembraB: 2, ganador: null, decision: null, groupId: 'g' }]
      const { result } = renderHook(() => useHojaDeInicio({ ...base, llave: { cruces: cruces as never }, llaveCargada: true }))
      expect(itemLlave(result.current.lista)).toMatchObject({ titulo: 'Llave armada', ok: true })
    })

    it('al abrir la hoja relee (alAbrir)', () => {
      const alAbrir = vi.fn()
      const { result } = renderHook(() => useHojaDeInicio({ ...base, alAbrir }))
      act(() => result.current.abrir())
      expect(alAbrir).toHaveBeenCalledTimes(1)
      expect(result.current.abierta).toBe(true)
    })
  })
})

describe('errorDeLecturaDeInicio (revisión #1010: la hoja no queda en «Revisando…»)', () => {
  const tees = vi.fn(); const grupos = vi.fn()
  it('sin errores no hay aviso', () => {
    expect(errorDeLecturaDeInicio({ tees: false, grupos: false, reintentarTees: tees, reintentarGrupos: grupos })).toBeNull()
  })
  it('solo grupos: lo dice y reintenta los grupos', () => {
    const e = errorDeLecturaDeInicio({ tees: false, grupos: true, reintentarTees: tees, reintentarGrupos: grupos })
    expect(e?.texto).toBe(TEXTO_GRUPOS_SIN_LEER)
    tees.mockClear(); grupos.mockClear(); e?.onReintentar()
    expect(grupos).toHaveBeenCalledOnce(); expect(tees).not.toHaveBeenCalled()
  })
  it('solo tees: lo dice y reintenta los tees', () => {
    const e = errorDeLecturaDeInicio({ tees: true, grupos: false, reintentarTees: tees, reintentarGrupos: grupos })
    expect(e?.texto).toBe(TEXTO_TEES_SIN_LEER)
  })
  it('los dos: un solo «Reintentar» relee ambos', () => {
    const e = errorDeLecturaDeInicio({ tees: true, grupos: true, reintentarTees: tees, reintentarGrupos: grupos })
    expect(e?.texto).toBe(TEXTO_TEES_Y_GRUPOS_SIN_LEER)
    tees.mockClear(); grupos.mockClear(); e?.onReintentar()
    expect(tees).toHaveBeenCalledOnce(); expect(grupos).toHaveBeenCalledOnce()
  })
})
