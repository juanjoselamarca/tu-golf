import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('../../hooks/useTablaDelTorneoEnVivo', () => ({ useTablaDelTorneoEnVivo: () => ({ estado: 'cargando', copa: null }) }))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/CopaRyder', () => ({ default: () => null }))
vi.mock('@/components/ronda/CompartirEnJuego', () => ({ CompartirEnJuego: () => null }))

import { VistaDeLaSalidaDeCopa } from './ScorerDeSalidaDeCopa'

afterEach(cleanup)

const TORNEO = {
  slug: 'lb', nombre: 'LB Open', grupo: null, formato: 'match_play',
  inscritos: [{ jugador_ronda_id: 'a3', lado: 'A' }, { jugador_ronda_id: 'b3', lado: 'B' }, { jugador_ronda_id: 'a4', lado: 'A' }, { jugador_ronda_id: 'b4', lado: 'B' }],
  lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } },
}

/** Un motor de prueba: solo lo que la pantalla de la salida lee. */
function motor(codigo: string, ids: [string, string], extra: Partial<Record<string, unknown>> = {}): MotorDeTarjeta {
  return {
    codigo, loading: false, loadError: null, rondaCerrada: false, ronda: { course_name: 'Los Leones' },
    tarjeta: { estado: 'anota', nombre: null }, matchResult: null, currentHole: 1, currentHoleIdx: 0, maxThru: 0, par: 4,
    holeData: { stroke_index: 7 }, saveStatus: 'idle', conexion: 'ok', pendienteDeEnvio: false, sesionPerdida: false, congelada: false,
    paso: { frenaEnPantalla: () => false, sinValorPorDefecto: false, noSeJuega: () => false, faltaGolpe: () => false },
    freno: { frenaEnPantalla: () => false }, confirmarHoyoEnPantalla: vi.fn(async () => {}),
    nav: { advanceHole: vi.fn(), goToPrevHole: vi.fn(), progressRowRef: { current: null } },
    retiro: { pedido: null, retiradoEn: () => null, deTorneo: true, ofrece: () => false, enCurso: false, descalificado: () => false, deshacer: vi.fn(), pedir: vi.fn(), confirmar: vi.fn(), cancelar: vi.fn() },
    confirmFinalize: false, modoLabel: 'Match play neto', anotadorNombre: 'Juanjo', totalHoles: 9, ordenHoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    setCurrentHole: vi.fn(), hoyoCompleto: () => false, hoyoConGolpe: () => false, isLastHole: false, cerrando: false, repintando: false,
    jugadores: [{ id: ids[0], nombre: `Pérez ${codigo}` }, { id: ids[1], nombre: `Ross ${codigo}` }], torneo: TORNEO,
    hoyoDadoDe: () => undefined, scores: {}, strokesEnHoyo: () => 0, pendingScoreConfirm: null, anotar: vi.fn(),
    canFinalize: false, cerrarSiNoFrena: vi.fn(), finalizeRound: vi.fn(), recargar: vi.fn(), marcarInteraccion: vi.fn(),
    ...extra,
  } as unknown as MotorDeTarjeta
}

const TARJETAS = [{ codigo: 'M3', grupo: 'Match 3' }, { codigo: 'M4', grupo: 'Match 4' }] as never

function pantalla(m3: MotorDeTarjeta, m4: MotorDeTarjeta, cerradas: Record<string, { destino: string | null }> = {}) {
  const marcar = vi.fn()
  render(<VistaDeLaSalidaDeCopa ancla="M3" slug="lb" tarjetas={TARJETAS} motores={[m3, m4]} cerradas={cerradas as never} marcarInteraccion={marcar} reubicar={vi.fn()} />)
  return { marcar }
}

const tarjeta = (n: number) => screen.getByText(new RegExp(`^Match ${n}`)).closest('section') as HTMLElement

describe('VistaDeLaSalidaDeCopa — dos matches, un motor cada uno', () => {
  it('un golpe del Match 4 va SOLO al motor del Match 4 (nunca a la cola del Match 3)', () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'])
    const { marcar } = pantalla(m3, m4)
    fireEvent.click(within(tarjeta(4)).getAllByRole('button', { name: '+' })[0])
    expect(m4.anotar).toHaveBeenCalledWith('a4', 1)
    expect(m3.anotar).not.toHaveBeenCalled()
    // El toque congela el hoyo de las dos tarjetas (ninguna salta sola).
    expect(m3.marcarInteraccion).toHaveBeenCalled()
    expect(marcar).toHaveBeenCalled()
  })

  it('Finalizar match 3 cierra solo el Match 3; la barra no lleva Finalizar', () => {
    const m3 = motor('M3', ['a3', 'b3'], { canFinalize: true }); const m4 = motor('M4', ['a4', 'b4'])
    pantalla(m3, m4)
    expect(screen.queryByRole('button', { name: 'Finalizar match 4' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar match 3' }))
    expect(m3.cerrarSiNoFrena).toHaveBeenCalledWith(m3.finalizeRound)
    expect(m4.cerrarSiNoFrena).not.toHaveBeenCalled()
  })

  it('una tarjeta cerrada queda «Finalizado» con su link a la copa; la otra se sigue anotando', () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'])
    pantalla(m3, m4, { M3: { destino: '/torneo/lb/en-vivo?match=x' } })
    expect(within(tarjeta(3)).getByText('Ver en la copa →')).toBeTruthy()
    expect(within(tarjeta(3)).queryByRole('button', { name: '+' })).toBeNull()
    expect(within(tarjeta(4)).getAllByRole('button', { name: '+' })).toHaveLength(2)
  })

  it('Siguiente: si un match frena, no avanza nadie; si no, cada uno confirma su hoyo y el hoyo avanza una vez', async () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'], { paso: { frenaEnPantalla: () => true, sinValorPorDefecto: false, noSeJuega: () => false, faltaGolpe: () => false } })
    pantalla(m3, m4)
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    expect(m3.nav.advanceHole).not.toHaveBeenCalled()
    cleanup()
    const n3 = motor('M3', ['a3', 'b3']); const n4 = motor('M4', ['a4', 'b4'])
    pantalla(n3, n4)
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    await vi.waitFor(() => expect(n3.nav.advanceHole).toHaveBeenCalledTimes(1))
    expect(n3.confirmarHoyoEnPantalla).toHaveBeenCalled()
    expect(n4.confirmarHoyoEnPantalla).toHaveBeenCalled()
    expect(n4.nav.advanceHole).not.toHaveBeenCalled()
  })

  it('par / SI distintos entre matches (LB-22): van en la cabecera de cada match', () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'], { holeData: { stroke_index: 11 } })
    pantalla(m3, m4)
    expect(screen.getByText(/Match 3 · SI 7/)).toBeTruthy()
    expect(screen.getByText(/Match 4 · SI 11/)).toBeTruthy()
  })
})

describe('TarjetaDelMatchEnJuego — ronda libre match play (PR-4)', () => {
  it('sin lados: «Match», estado en gris y por apellido; − / + al motor', async () => {
    const { TarjetaDelMatchEnJuego } = await import('./MatchDeLaSalida')
    const { SCORER_THEME } = await import('@/components/ronda/scorer-theme')
    const m = motor('R1', ['x', 'y'], { torneo: null, jugadores: [{ id: 'x', nombre: 'Agustín Pérez' }, { id: 'y', nombre: 'Cristián Ross' }] })
    render(<TarjetaDelMatchEnJuego motor={m} numero={null} alTocar={vi.fn()} theme={SCORER_THEME} />)
    const sec = screen.getByRole('region', { name: /^Match:/ })
    expect(sec.querySelector('[data-lado="ninguno"]')).toBeTruthy()
    expect(screen.queryByText(/Total/i)).toBeNull()
    fireEvent.click(within(sec).getAllByRole('button', { name: '+' })[1])
    expect(m.anotar).toHaveBeenCalledWith('y', 1)
  })
})
