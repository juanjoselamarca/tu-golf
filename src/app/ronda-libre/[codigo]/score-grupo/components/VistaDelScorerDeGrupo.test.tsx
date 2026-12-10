import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { MotorDeTarjeta } from '../hooks/useMotorDeTarjeta'

// Solo se prueba lo que la vista CABLEA (el ícono de guardado y la leyenda del punto): el resto, fuera.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/ronda/CompartirEnJuego', () => ({ CompartirEnJuego: () => null }))
vi.mock('./HoleProgressRow', () => ({ HoleProgressRow: () => null }))
vi.mock('./GrupoHoleInfoRow', () => ({ GrupoHoleInfoRow: () => null }))
vi.mock('./PieDelScorerGrupo', () => ({ PieDelScorerGrupo: () => null }))
vi.mock('./TablaEnVivoDelScorer', () => ({ TablaEnVivoDelScorer: () => null }))
vi.mock('./copa/MatchDeLaSalida', async (orig) => ({
  ...(await orig<typeof import('./copa/MatchDeLaSalida')>()),
  TarjetaDelMatchEnJuego: () => null,
}))

import { VistaDelScorerDeGrupo } from './VistaDelScorerDeGrupo'

afterEach(cleanup)

/** Un motor de ronda libre match play de dos: solo lo que la vista lee para pintar el encabezado y el panel. */
function motor(extra: Partial<Record<string, unknown>> = {}): MotorDeTarjeta {
  return {
    codigo: 'R1', loading: false, loadError: null, eleccion: null, rondaCerrada: false, conexion: 'ok', pendienteDeEnvio: false,
    sesionPerdida: false, saveStatus: 'idle', hasUnsaved: false, tarjeta: { estado: 'anota', nombre: null },
    ronda: { course_name: 'Los Leones', ronda_libre_jugadores: [], admin_user_id: 'u' }, holeData: {}, maxThru: 0, currentHole: 1,
    setCurrentHole: vi.fn(), modoLabel: 'Match play neto', anotadorNombre: 'Juanjo', totalHoles: 9, conPuntosEspeciales: false,
    timba: {}, conPestanas: false, pestana: 'tarjeta', setPestana: vi.fn(), esTimba: false, esSkins: false, enTablaEnVivo: false,
    teamEquipos: [], equiposDeOtroCelular: [], torneo: null, parMap: {}, holeDataMap: {}, playerHcp: {}, playerDisplayHcp: {},
    finalizing: false, cerrando: false, congelada: false, repintando: false, marcarInteraccion: vi.fn(),
    retiro: { pedido: null, retiradoEn: () => null, deTorneo: false, ofrece: () => false },
    nav: { progressRowRef: { current: null } }, ordenHoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9], currentHoleIdx: 0, isLastHole: false,
    hoyoCompleto: () => false, hoyoConGolpe: () => false, par: 4, muestraGolpesPorHoyo: true, maxStrokesOnHole: 10,
    unCelularPorEquipo: false, liberaEsteCelular: null, valorSkins: null, authUserId: 'u', scores: {}, fueraSkins: {},
    recargar: vi.fn(), saveAllScores: vi.fn(), bestBall: null, modoJuego: 'neto', formatoJuego: 'match_play',
    jugadores: [{ id: 'a', nombre: 'Agustín Pérez' }, { id: 'b', nombre: 'Cristián Ross' }],
    isMatchPlay: true, matchResult: null, strokesEnHoyo: () => 0, hoyoDadoDe: () => undefined, paso: {}, freno: {}, handicap: {},
    drivesDe: () => null, getPlayerTotal: () => 0, holesWithScores: () => 0, getDotHcp: () => 0, siAllocByHole: {},
    pendingScoreConfirm: null, hoyosSinAnotar: [], hoyosPorMarcar: [], canFinalize: false, confirmFinalize: false,
    showDiscardConfirm: false, confirmarTerminar: false,
    ...extra,
  } as unknown as MotorDeTarjeta
}

const vista = () => screen.queryByTestId('estado-del-guardado')?.dataset.vista ?? null

describe('VistaDelScorerDeGrupo — cableado del ícono de guardado (UX LB P2-5)', () => {
  it('lee los campos del motor: pendientes, sin sesión, enviando y guardado', () => {
    const { rerender } = render(<VistaDelScorerDeGrupo motor={motor({ pendienteDeEnvio: true, saveStatus: 'error' })} />)
    expect(vista()).toBe('sin_enviar')
    rerender(<VistaDelScorerDeGrupo motor={motor({ sesionPerdida: true, pendienteDeEnvio: true })} />)
    expect(vista()).toBe('sin_sesion')
    rerender(<VistaDelScorerDeGrupo motor={motor({ hasUnsaved: true })} />)
    expect(vista()).toBe('enviando')
    rerender(<VistaDelScorerDeGrupo motor={motor({ saveStatus: 'saved' })} />)
    expect(vista()).toBe('guardado')
  })
})

describe('VistaDelScorerDeGrupo — leyenda del punto dorado (UX LB P1-2)', () => {
  it('solo en un hoyo donde alguien recibe golpe', () => {
    const { rerender } = render(<VistaDelScorerDeGrupo motor={motor({ strokesEnHoyo: (jid: string) => (jid === 'b' ? 1 : 0) })} />)
    expect(screen.getAllByTestId('leyenda-de-golpes')).toHaveLength(1)
    rerender(<VistaDelScorerDeGrupo motor={motor()} />)
    expect(screen.queryByTestId('leyenda-de-golpes')).toBeNull()
  })
})

describe('VistaDelScorerDeGrupo — la línea extra se esconde solo con 4 filas (Fable 10-dic P2)', () => {
  const PASO = { faltaGolpe: () => false, noSeJuega: () => false }
  const muchas = (c: HTMLElement) => c.querySelector('[data-muchas-filas]')
  it('con 3 jugadores la lista no lleva data-muchas-filas; con 4 sí', () => {
    const tres = [{ id: 'a', nombre: 'A' }, { id: 'b', nombre: 'B' }, { id: 'c', nombre: 'C' }]
    const { container, rerender } = render(<VistaDelScorerDeGrupo motor={motor({ jugadores: tres, paso: PASO })} />)
    expect(muchas(container)).toBeNull()
    rerender(<VistaDelScorerDeGrupo motor={motor({ jugadores: [...tres, { id: 'd', nombre: 'D' }], paso: PASO })} />)
    expect(muchas(container)).not.toBeNull()
  })
})
