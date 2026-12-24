import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('../../hooks/useTablaDelTorneoEnVivo', () => ({ useTablaDelTorneoEnVivo: () => ({ estado: 'cargando', copa: null }) }))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/CopaRyder', () => ({ default: () => null }))
vi.mock('@/components/ronda/CompartirEnJuego', () => ({ CompartirEnJuego: () => null }))

import { VistaDeLaSalida } from './ScorerDeLaSalida'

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
    paso: { noSeJuega: () => false, faltaGolpe: () => false },
    freno: { frenaEnPantalla: () => false }, confirmarHoyoEnPantalla: vi.fn(async () => {}),
    nav: { advanceHole: vi.fn(), goToPrevHole: vi.fn(), progressRowRef: { current: null } },
    retiro: { pedido: null, retiradoEn: () => null, deTorneo: true, ofrece: () => false, enCurso: false, descalificado: () => false, deshacer: vi.fn(), pedir: vi.fn(), confirmar: vi.fn(), cancelar: vi.fn() },
    confirmFinalize: false, modoLabel: 'Match play neto', anotadorNombre: 'Juanjo', totalHoles: 9, ordenHoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    setCurrentHole: vi.fn(), hoyoCompleto: () => false, hoyoConGolpe: () => false, isLastHole: false, cerrando: false, repintando: false,
    jugadores: [{ id: ids[0], nombre: `Pérez ${codigo}` }, { id: ids[1], nombre: `Ross ${codigo}` }], torneo: TORNEO,
    hoyoDadoDe: () => undefined, scores: {}, strokesEnHoyo: () => 0, anotar: vi.fn(),
    canFinalize: false, cerrarSiNoFrena: vi.fn(), finalizeRound: vi.fn(), recargar: vi.fn(), marcarInteraccion: vi.fn(),
    handicap: { equipo: null }, teamEquipos: [],
    ...extra,
  } as unknown as MotorDeTarjeta
}

const TARJETAS = [{ codigo: 'M3', grupo: 'Match 3' }, { codigo: 'M4', grupo: 'Match 4' }] as never

function pantalla(m3: MotorDeTarjeta, m4: MotorDeTarjeta, cerradas: Record<string, { destino: string | null }> = {}) {
  const marcar = vi.fn()
  render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={TARJETAS} motores={[m3, m4]} cerradas={cerradas as never} marcarInteraccion={marcar} reubicar={vi.fn()} informarAbiertas={vi.fn()} />)
  return { marcar }
}

const tarjeta = (n: number) => screen.getByText(new RegExp(`^Match ${n}`)).closest('section') as HTMLElement

describe('VistaDeLaSalida (copa) — dos matches, un motor cada uno', () => {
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

  it('una tarjeta cerrada queda «Finalizado»; mientras la otra se anota no ofrece salir de la pantalla', () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'])
    pantalla(m3, m4, { M3: { destino: '/torneo/lb/en-vivo?match=x' } })
    expect(within(tarjeta(3)).getByText('Match finalizado.')).toBeTruthy()
    expect(within(tarjeta(3)).queryByText('Ver en la copa →')).toBeNull()
    expect(within(tarjeta(3)).queryByRole('button', { name: '+' })).toBeNull()
    expect(within(tarjeta(4)).getAllByRole('button', { name: '+' })).toHaveLength(2)
  })

  it('el match cerrado a medias dice «Sin terminar», nunca un «1 UP» que la copa no le da a nadie; sin hoyos, «Finalizado»', () => {
    const quedo = { holes: [{ numero: 1, result: 'won_a', afterMatchEnd: false }], isFinished: false, state: 1 }
    pantalla(motor('M3', ['a3', 'b3'], { matchResult: quedo, maxThru: 1 }), motor('M4', ['a4', 'b4']), { M3: { destino: null } })
    expect(within(tarjeta(3)).getByText('Match finalizado.')).toBeTruthy()
    expect(within(tarjeta(3)).getByText('Sin terminar')).toBeTruthy()
    expect(tarjeta(3).textContent).not.toMatch(/1 UP/)
    cleanup()
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4']), { M3: { destino: null } })
    expect(within(tarjeta(3)).getByText('Finalizado')).toBeTruthy()
  })

  it('Siguiente: si un match frena, no avanza nadie; si no, cada uno confirma su hoyo y el hoyo avanza una vez', async () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'], { freno: { frenaEnPantalla: () => true } })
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

  it('Siguiente double tap: each match confirms its hole once and the hole advances once, also with the tap after the advance', async () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'])
    pantalla(m3, m4)
    const siguiente = screen.getByRole('button', { name: /Siguiente/ })
    fireEvent.click(siguiente)
    fireEvent.click(siguiente)
    await vi.waitFor(() => expect(m3.nav.advanceHole).toHaveBeenCalledTimes(1))
    fireEvent.click(siguiente)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(m3.nav.advanceHole).toHaveBeenCalledTimes(1)
    expect(m3.confirmarHoyoEnPantalla).toHaveBeenCalledTimes(1)
    expect(m4.confirmarHoyoEnPantalla).toHaveBeenCalledTimes(1)
  })

  it('par / SI distintos entre matches (LB-22): van en la cabecera de cada match', () => {
    const m3 = motor('M3', ['a3', 'b3']); const m4 = motor('M4', ['a4', 'b4'], { holeData: { stroke_index: 11 } })
    pantalla(m3, m4)
    expect(screen.getByText(/Match 3 · SI 7/)).toBeTruthy()
    expect(screen.getByText(/Match 4 · SI 11/)).toBeTruthy()
  })
})

describe('VistaDeLaSalida (copa) — «Gana el hoyo» se entiende (simulación LB 9-dic)', () => {
  const hoyo1 = (result: string) => ({ holes: [{ numero: 1, result, afterMatchEnd: false }], isFinished: false, state: 0 })
  const libre = () => ({ estado: 'libre', onTocar: vi.fn() })

  it('con el hoyo anotado, el ganador (motor, orden a/b) queda marcado «✓ Ganó»; el otro no', () => {
    const m3 = motor('M3', ['a3', 'b3'], { matchResult: hoyo1('won_b'), hoyoDadoDe: libre, maxThru: 1, scores: { a3: { 1: 5 }, b3: { 1: 4 } } })
    pantalla(m3, motor('M4', ['a4', 'b4']))
    const marcas = within(tarjeta(3)).getAllByTestId('gano-el-hoyo-con-golpes')
    expect(marcas).toHaveLength(1)
    // b3 es Ross M3 (el segundo del motor).
    expect(marcas[0].closest('[id]')?.textContent).toContain('Ross M3')
    expect(within(tarjeta(3)).getAllByRole('button', { name: 'Gana el hoyo' })).toHaveLength(1)
  })

  it('hoyo empatado: nadie marcado', () => {
    const m3 = motor('M3', ['a3', 'b3'], { matchResult: hoyo1('halved'), hoyoDadoDe: libre, maxThru: 1 })
    pantalla(m3, motor('M4', ['a4', 'b4']))
    expect(within(tarjeta(3)).queryByTestId('gano-el-hoyo-con-golpes')).toBeNull()
  })

  it('la ayuda «anota los golpes… Gana el hoyo es solo si…» va UNA vez al pie del panel, antes del primer hoyo anotado', () => {
    pantalla(motor('M3', ['a3', 'b3'], { hoyoDadoDe: libre }), motor('M4', ['a4', 'b4'], { hoyoDadoDe: libre }))
    const ayudas = screen.getAllByTestId('ayuda-gana-el-hoyo')
    expect(ayudas).toHaveLength(1)
    expect(ayudas[0].textContent).toMatch(/^Anota los golpes de cada uno\. «Gana el hoyo» es solo si/)
    // Fuera de las tarjetas: dentro de cada una sumaba dos líneas y el segundo match quedaba bajo la barra (inbox 10-dic).
    expect(within(tarjeta(3)).queryByTestId('ayuda-gana-el-hoyo')).toBeNull()
    expect(within(tarjeta(4)).queryByTestId('ayuda-gana-el-hoyo')).toBeNull()
  })

  it('con hoyos anotados en todos los matches, sin ayuda', () => {
    pantalla(motor('M3', ['a3', 'b3'], { hoyoDadoDe: libre, maxThru: 1 }), motor('M4', ['a4', 'b4'], { hoyoDadoDe: libre, maxThru: 1 }))
    expect(screen.queryByTestId('ayuda-gana-el-hoyo')).toBeNull()
  })
})

describe('VistaDeLaSalida (copa) — correcciones de la 1ª revisión', () => {
  it('tarjeta congelada repintando: − / + deshabilitados, cabecera y Finalizar dicen «Actualizando…»; la otra sigue', () => {
    const m3 = motor('M3', ['a3', 'b3'], { congelada: true, repintando: true, canFinalize: true }); const m4 = motor('M4', ['a4', 'b4'])
    pantalla(m3, m4)
    const t3 = screen.getByRole('region', { name: /^Match 3: Actualizando…/ })
    for (const b of within(t3).getAllByRole('button', { name: '+' })) expect((b as HTMLButtonElement).disabled).toBe(true)
    const fin = within(t3).getByRole('button', { name: 'Actualizando…' }) as HTMLButtonElement
    expect(fin.disabled).toBe(true)
    fireEvent.click(within(t3).getAllByRole('button', { name: '+' })[0])
    expect(m3.anotar).not.toHaveBeenCalled()
    for (const b of within(tarjeta(4)).getAllByRole('button', { name: '+' })) expect((b as HTMLButtonElement).disabled).toBe(false)
  })

  it('cerrada por traspaso dice «En otro teléfono»; borrada, que ya no existe; ninguna dice «Match finalizado»', () => {
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4']), {
      M3: { motivo: 'redirigir', destino: '/x' }, M4: { motivo: 'borrada', destino: '/' },
    } as never)
    expect(within(tarjeta(3)).getByText('Ahora la anota otro teléfono.')).toBeTruthy()
    expect(within(tarjeta(3)).getByText('Ver la tarjeta →')).toBeTruthy()
    expect(within(tarjeta(4)).getByText('Esta tarjeta ya no existe.')).toBeTruthy()
    expect(screen.queryByText('Match finalizado.')).toBeNull()
  })

  it('la hoja de Finalizar dice cuál match y cuántos hoyos se marcan como par', () => {
    pantalla(motor('M3', ['a3', 'b3'], { confirmFinalize: true, hoyosPorMarcar: 1 }), motor('M4', ['a4', 'b4']))
    expect(screen.getByText('¿Finalizar match 3?')).toBeTruthy()
    expect(screen.getByText('Se marcará 1 hoyo como par.')).toBeTruthy()
  })

  it('un match sin número se nombra en la hoja («¿Finalizar Capitanes?»)', () => {
    render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={[{ codigo: 'M3', grupo: 'Capitanes' }, { codigo: 'M4', grupo: 'Match 4' }] as never}
      motores={[motor('M3', ['a3', 'b3'], { confirmFinalize: true }), motor('M4', ['a4', 'b4'])]} cerradas={{}}
      marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={vi.fn()} />)
    expect(screen.getByText('¿Finalizar Capitanes?')).toBeTruthy()
  })

  it('la final de una llave no dice «¿Finalizar Final?» ni «¿Cerrar Final sin terminar?» (Fable v3 P2-1)', () => {
    const final = (extra: Partial<Record<string, unknown>>) => render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb"
      tarjetas={[{ codigo: 'M3', grupo: 'Final' }, { codigo: 'M4', grupo: 'Match 4' }] as never}
      motores={[motor('M3', ['a3', 'b3'], { confirmFinalize: true, torneo: { ...TORNEO, esCruceDeLlave: true }, ...extra }), motor('M4', ['a4', 'b4'])]}
      cerradas={{}} marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={vi.fn()} />)
    final({})
    expect(screen.getByText('¿Finalizar match?')).toBeTruthy()
    expect(screen.queryByText('¿Finalizar Final?')).toBeNull()
    cleanup()
    final({ cruceSinTerminar: true, cruceQuedoEnElHoyo: 5 })
    expect(screen.queryByText('¿Cerrar Final sin terminar?')).toBeNull()
    expect(screen.getByText('¿Cerrar el match sin terminar?')).toBeTruthy()
  })

  it('«En otro teléfono» no ofrece «Ver la tarjeta» mientras la otra se anota; con la otra cerrada, sí', () => {
    const ajena = () => motor('M4', ['a4', 'b4'], { tarjeta: { estado: 'desactivado', nombre: 'Max' } })
    pantalla(motor('M3', ['a3', 'b3']), ajena())
    expect(within(tarjeta(4)).getByText('Ahora la anota Max.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Ver la tarjeta →' })).toBeNull()
    cleanup()
    pantalla(motor('M3', ['a3', 'b3']), ajena(), { M3: { motivo: 'cierre', destino: '/x' } } as never)
    expect(within(tarjeta(4)).getByRole('link', { name: 'Ver la tarjeta →' })).toBeTruthy()
  })

  it('una tarjeta propia «Sin cargar» sigue contando como abierta: finalizar la otra no saca la pantalla a la copa', () => {
    const informar = vi.fn()
    render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={TARJETAS}
      motores={[motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4'], { ronda: null, loadError: 'sin red' })]} cerradas={{}}
      marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={informar} />)
    expect(informar).toHaveBeenLastCalledWith(['M3', 'M4'])
  })

  it('una tarjeta traspasada que aún entrega su cola cuenta como abierta: salir la dejaría con golpes sin entregar', () => {
    const informar = vi.fn()
    render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={TARJETAS}
      motores={[motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4'], { tarjeta: { estado: 'entregando', nombre: 'Max' } })]} cerradas={{}}
      marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={informar} />)
    expect(informar).toHaveBeenLastCalledWith(['M3', 'M4'])
  })

  it('una tarjeta que anota otro teléfono no cuenta como abierta', () => {
    const informar = vi.fn()
    render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={TARJETAS}
      motores={[motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4'], { tarjeta: { estado: 'desactivado', nombre: 'Max' } })]} cerradas={{}}
      marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={informar} />)
    expect(informar).toHaveBeenLastCalledWith(['M3'])
  })

  it('un grupo sin número se llama por su nombre (nunca por la posición en la salida)', () => {
    render(<VistaDeLaSalida tipo="copa" ancla="M3" slug="lb" tarjetas={[{ codigo: 'M3', grupo: 'Capitanes' }] as never}
      motores={[motor('M3', ['a3', 'b3'], { canFinalize: true })]} cerradas={{}} marcarInteraccion={vi.fn()} reubicar={vi.fn()} informarAbiertas={vi.fn()} />)
    expect(screen.getByRole('region', { name: /^Capitanes:/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Finalizar match' })).toBeTruthy()
  })

  it('THRU y ✓ no esperan a un match ya decidido (4&3 sin tocar Finalizar)', () => {
    const decidido = { isFinished: true, winner: 'b', display: '4&3', state: -4, holesPlayed: 6 }
    pantalla(motor('M3', ['a3', 'b3'], { maxThru: 8 }), motor('M4', ['a4', 'b4'], { maxThru: 6, matchResult: decidido }))
    expect(screen.getByText('8/9')).toBeTruthy()
  })

  it('en el Leaderboard no hay barra Anterior / Siguiente', () => {
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4']))
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Leaderboard/ }))
    expect(screen.queryByRole('button', { name: /Siguiente/ })).toBeNull()
  })

  it('la fila de hoyos lleva el punto dorado donde el motor de alguna tarjeta abierta marca golpe (como en una ronda normal)', () => {
    // M3 tiene golpe en el 3 y M4 en el 7 (`hoyoConGolpe` del motor: la fuente del scorer normal).
    pantalla(motor('M3', ['a3', 'b3'], { hoyoConGolpe: (h: number) => h === 3 }), motor('M4', ['a4', 'b4'], { hoyoConGolpe: (h: number) => h === 7 }))
    const conGolpe = screen.getAllByRole('button', { name: /con golpe de ventaja/ }).map(b => b.getAttribute('data-hoyo'))
    expect(conGolpe).toEqual(['3', '7'])
  })

  it('sin golpes en el motor (gross, mismo hándicap): ningún punto en la fila de hoyos', () => {
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4']))
    expect(screen.queryByRole('button', { name: /con golpe de ventaja/ })).toBeNull()
  })

  it('leyenda del punto dorado: una sola, al pie, solo si alguna fila lo lleva en ESTE hoyo (UX LB P1-2)', () => {
    const recibe = (id: string) => (jid: string) => (jid === id ? 1 : 0)
    pantalla(motor('M3', ['a3', 'b3'], { modoJuego: 'neto', strokesEnHoyo: recibe('b3') }), motor('M4', ['a4', 'b4'], { modoJuego: 'neto', strokesEnHoyo: recibe('b4') }))
    expect(screen.getAllByTestId('leyenda-de-golpes')).toHaveLength(1)
    expect(screen.getByTestId('leyenda-de-golpes').textContent).toBe('Golpe de ventaja en el hoyo')
    cleanup()
    // Hoyo sin golpe para nadie (p. ej. SI 13 entre índices cercanos): la leyenda no explica un punto que no está.
    pantalla(motor('M3', ['a3', 'b3'], { modoJuego: 'neto' }), motor('M4', ['a4', 'b4'], { modoJuego: 'neto' }))
    expect(screen.queryByTestId('leyenda-de-golpes')).toBeNull()
  })
})

describe('VistaDeLaSalida — ícono de guardado cableado a los motores (UX LB P2-5)', () => {
  const vista = () => screen.queryByTestId('estado-del-guardado')?.dataset.vista ?? null
  it('golpes pendientes en un match: «Sin enviar» con la promesa de la señal', () => {
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4'], { pendienteDeEnvio: true, saveStatus: 'error' }))
    expect(vista()).toBe('sin_enviar')
  })
  it('sin sesión en un match (perdida o al abrir): pide iniciar sesión', () => {
    pantalla(motor('M3', ['a3', 'b3'], { sesionPerdida: true, pendienteDeEnvio: true }), motor('M4', ['a4', 'b4'], { pendienteDeEnvio: true }))
    expect(vista()).toBe('sin_sesion')
    cleanup()
    pantalla(motor('M3', ['a3', 'b3'], { conexion: 'sin_sesion', hasUnsaved: true }), motor('M4', ['a4', 'b4']))
    expect(vista()).toBe('sin_sesion')
  })
  it('un match con la ronda cerrada y nada pendiente no deja el ícono en «Sin enviar»', () => {
    pantalla(motor('M3', ['a3', 'b3'], { rondaCerrada: true, saveStatus: 'error' }), motor('M4', ['a4', 'b4'], { saveStatus: 'saved' }))
    expect(vista()).toBe('guardado')
  })
  it('enviando: un motor enviando o con golpes recién anotados', () => {
    pantalla(motor('M3', ['a3', 'b3'], { saveStatus: 'saving' }), motor('M4', ['a4', 'b4'], { saveStatus: 'saved' }))
    expect(vista()).toBe('enviando')
    cleanup()
    pantalla(motor('M3', ['a3', 'b3']), motor('M4', ['a4', 'b4'], { hasUnsaved: true }))
    expect(vista()).toBe('enviando')
  })
})

describe('TarjetaDelMatchEnJuego — ronda libre match play (PR-4)', () => {
  it('sin lados: «Match», estado en gris y por apellido; − / + al motor', async () => {
    const { TarjetaDelMatchEnJuego } = await import('../copa/MatchDeLaSalida')
    const { SCORER_THEME } = await import('@/components/ronda/scorer-theme')
    const m = motor('R1', ['x', 'y'], { torneo: null, jugadores: [{ id: 'x', nombre: 'Agustín Pérez' }, { id: 'y', nombre: 'Cristián Ross' }] })
    render(<TarjetaDelMatchEnJuego motor={m} alTocar={vi.fn()} theme={SCORER_THEME} />)
    const sec = screen.getByRole('region', { name: /^Match:/ })
    expect(sec.querySelector('[data-lado="ninguno"]')).toBeTruthy()
    expect(screen.queryByText(/Total/i)).toBeNull()
    fireEvent.click(within(sec).getAllByRole('button', { name: '+' })[1])
    expect(m.anotar).toHaveBeenCalledWith('y', 1)
  })
})

describe('VistaDeLaSalida (parejas) — las dos parejas del Padre-Hijo en una pantalla (diseño v26)', () => {
  const PH = { slug: 'ph', nombre: 'Padre-Hijo', grupo: null, formato: 'scramble', inscritos: [], lados: null }
  function pareja(codigo: string, id: string, nombre: string, jugadores: string[], extra: Partial<Record<string, unknown>> = {}): MotorDeTarjeta {
    const equipo = { id, nombre, jugadorNombres: jugadores, jugadorIds: [], scores: {}, handicap_equipo: 4 }
    return motor(codigo, ['x', 'y'], {
      formatoJuego: 'scramble', modoJuego: 'neto', modoLabel: 'Scramble neto', torneo: PH, teamEquipos: [equipo],
      totalesDeEquipo: () => ({ holesPlayed: 3, overUnderNeto: -1, overUnderGross: 2, totalGross: 14 }), anotarEquipo: vi.fn(),
      drivesDe: () => null, foursomeInvertido: {}, toggleFoursomeInvertido: vi.fn(),
      freno: { frenaEnPantalla: () => false, faltaDriveEnHoyo: null }, handicap: { equipo: null, puedeEscribir: () => false, abrir: vi.fn() },
      ordenHoyos: [10, 11, 12, 13, 14, 15, 16, 17, 18], currentHole: 13,
      ...extra,
    })
  }
  const P1 = () => pareja('P1', 'e1', 'Lamarca', ['Juan José Lamarca', 'Tomás Lamarca'])
  const P2 = () => pareja('P2', 'e2', 'Undurraga', ['Max Undurraga', 'Pedro Undurraga'])
  const TARJETAS_PH = [{ codigo: 'P1', grupo: 'Pareja P1' }, { codigo: 'P2', grupo: 'Pareja P2' }] as never
  function salidaPH(p1: MotorDeTarjeta, p2: MotorDeTarjeta, cerradas: Record<string, unknown> = {}) {
    const marcar = vi.fn()
    render(<VistaDeLaSalida tipo="parejas" ancla="P1" slug="ph" tarjetas={TARJETAS_PH} motores={[p1, p2]} cerradas={cerradas as never} marcarInteraccion={marcar} reubicar={vi.fn()} informarAbiertas={vi.fn()} />)
    return { marcar }
  }
  const ID = { Lamarca: 'e1', Undurraga: 'e2' } as const
  const tarjetaDe = (apellido: keyof typeof ID) => document.getElementById(`tarjeta-del-hoyo-${ID[apellido]}`) as HTMLElement

  it('cada pareja con su apellido, los nombres de pila, el neto y el HCP; un golpe de Undurraga va SOLO a su motor', () => {
    const p1 = P1(); const p2 = P2()
    const { marcar } = salidaPH(p1, p2)
    expect(screen.getByText('Juan José · Tomás')).toBeTruthy()
    expect(screen.getByText('Max · Pedro')).toBeTruthy()
    expect(screen.getAllByText('HCP 4')).toHaveLength(2)
    expect(screen.getAllByText('-1').length).toBeGreaterThanOrEqual(2)
    fireEvent.click(within(tarjetaDe('Undurraga')).getByRole('button', { name: '+' }))
    expect(p2.anotarEquipo).toHaveBeenCalledWith('e2', 1)
    expect(p1.anotarEquipo).not.toHaveBeenCalled()
    expect(marcar).toHaveBeenCalled()
    // − / + de cancha: 52 px (≥ 48).
    const mas = within(tarjetaDe('Lamarca')).getByRole('button', { name: '+' })
    expect(parseInt(mas.style.width, 10)).toBeGreaterThanOrEqual(48)
  })

  it('un hoyo para las dos: «Siguiente» confirma el hoyo de cada pareja y avanza una vez', async () => {
    const p1 = P1(); const p2 = P2()
    salidaPH(p1, p2)
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    await vi.waitFor(() => expect(p1.nav.advanceHole).toHaveBeenCalledTimes(1))
    expect(p1.confirmarHoyoEnPantalla).toHaveBeenCalled()
    expect(p2.confirmarHoyoEnPantalla).toHaveBeenCalled()
    expect(p2.nav.advanceHole).not.toHaveBeenCalled()
  })

  it('«Finalizar Lamarca» cierra solo esa tarjeta; la cerrada dice «Tarjeta finalizada» y la otra se sigue anotando', () => {
    const conFin = pareja('P1', 'e1', 'Lamarca', ['Juan José Lamarca', 'Tomás Lamarca'], { canFinalize: true })
    salidaPH(conFin, P2())
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Lamarca' }))
    expect(conFin.cerrarSiNoFrena).toHaveBeenCalledWith(conFin.finalizeRound)
    cleanup()
    salidaPH(P1(), P2(), { P1: { motivo: 'cierre', destino: '/ronda-libre/P1?finished=true' } })
    expect(screen.getByText('Tarjeta finalizada.')).toBeTruthy()
    // Y sigue diciendo cómo terminó: neto contra el par y hoyos jugados (simulación LB 9-dic).
    const resultado = screen.getByTestId('resultado-de-la-cerrada')
    expect(resultado.textContent).toContain('Lamarca')
    expect(resultado.textContent).toContain('Neto')
    expect(resultado.textContent).toContain('-1')
    expect(resultado.textContent).toContain('3 hoyos')
    // Con la otra pareja a mitad de hoyo, la finalizada no ofrece irse: salir desmontaría el motor de Undurraga.
    expect(screen.queryByRole('link', { name: 'Ver la tarjeta →' })).toBeNull()
    expect(within(tarjetaDe('Undurraga')).getByRole('button', { name: '+' })).toBeTruthy()
  })

  it('la hoja de confirmación dice QUÉ pareja se finaliza (nunca «¿Finalizar ronda?» con dos en pantalla)', () => {
    salidaPH(pareja('P1', 'e1', 'Lamarca', ['Juan José Lamarca', 'Tomás Lamarca'], { confirmFinalize: true }), P2())
    expect(screen.getByText('¿Finalizar Lamarca?')).toBeTruthy()
    expect(screen.queryByText('¿Finalizar ronda?')).toBeNull()
  })

  it('si a esa pareja le faltan hoyos, la hoja lo dice (se marcan como par): no se cierra a ciegas', () => {
    salidaPH(pareja('P1', 'e1', 'Lamarca', ['Juan José Lamarca', 'Tomás Lamarca'], { confirmFinalize: true, hoyosPorMarcar: 2 }), P2())
    expect(screen.getByText('¿Finalizar Lamarca?')).toBeTruthy()
    expect(screen.getByText('Se marcarán 2 hoyos como par.')).toBeTruthy()
  })

  it('con la otra pareja «Sin cargar», la finalizada tampoco ofrece irse (misma regla que salir de la pantalla)', () => {
    salidaPH(P1(), pareja('P2', 'e2', 'Undurraga', ['Max Undurraga', 'Benja Undurraga'], { loading: false, ronda: null, loadError: 'sin señal' }), { P1: { motivo: 'cierre', destino: '/ronda-libre/P1?finished=true' } })
    expect(screen.queryByRole('link', { name: 'Ver la tarjeta →' })).toBeNull()
  })

  it('el Leaderboard trae el enlace al en vivo completo (la salida del anotador hacia la otra competencia)', () => {
    salidaPH(P1(), P2())
    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }))
    expect(screen.getByTestId('scorer-ver-en-vivo').getAttribute('href')).toContain('/en-vivo')
  })

  it('las parejas no llevan la leyenda del punto de golpe (no hay puntos en su tarjeta)', () => {
    salidaPH(P1(), P2())
    expect(screen.queryByTestId('leyenda-de-golpes')).toBeNull()
  })

  it('el Leaderboard es la tabla del torneo (nunca el marcador de la copa)', () => {
    salidaPH(P1(), P2())
    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }))
    expect(screen.getByText('Cargando la tabla del torneo…')).toBeTruthy()
    expect(screen.queryByText('Cargando la copa…')).toBeNull()
  })
})

describe('«Sin señal» no desplaza los + / − (UX LB P1, diseño v26 SinSenal)', () => {
  it('sin señal es la nube tachada del encabezado con su globo, no una franja: no empuja los controles del hoyo', () => {
    pantalla(motor('M3', ['a3', 'b3'], { conexion: 'sin_conexion' }), motor('M4', ['a4', 'b4']))
    expect(screen.queryByRole('status')).toBeNull()
    const icono = screen.getByTestId('estado-del-guardado')
    expect(icono.dataset.vista).toBe('sin_senal')
    expect(icono.getAttribute('aria-label')).toMatch(/^Sin señal\./)
    // El globo flota (no ocupa lugar en el flujo) y no atrapa toques.
    expect(screen.getByRole('note').style.pointerEvents).toBe('none')
  })

  it('sin sesión: la franja con «Iniciar sesión» va DESPUÉS de las tarjetas, sobre la barra de abajo', () => {
    pantalla(motor('M3', ['a3', 'b3'], { sesionPerdida: true, pendienteDeEnvio: true }), motor('M4', ['a4', 'b4']))
    const aviso = screen.getByRole('status')
    const ultimoMas = within(tarjeta(4)).getAllByRole('button', { name: '+' }).at(-1)!
    expect(ultimoMas.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const siguiente = screen.getByRole('button', { name: /Siguiente/ })
    expect(aviso.compareDocumentPosition(siguiente) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('orden Junior / Senior en la tarjeta del match (UX LB P1)', () => {
  it('el equipo 1 (lado A) va arriba en los dos matches aunque el motor traiga primero al del lado B', () => {
    const conLados = {
      ...TORNEO,
      inscritos: [
        { jugadorRondaId: 'a3', lado: 'A' }, { jugadorRondaId: 'b3', lado: 'B' },
        { jugadorRondaId: 'a4', lado: 'A' }, { jugadorRondaId: 'b4', lado: 'B' },
      ],
    }
    // Match 3: A primero en el motor; Match 4: B primero (lo que daba vuelta el orden en la foto 5s-ryder-salida-tarjeta).
    const m3 = motor('M3', ['a3', 'b3'], { torneo: conLados })
    const m4 = motor('M4', ['b4', 'a4'], { torneo: conLados })
    pantalla(m3, m4)
    const nombres = (n: number) => within(tarjeta(n)).getAllByText(/^(Pérez|Ross) M\d$/).map(e => e.textContent)
    expect(nombres(3)).toEqual(['Pérez M3', 'Ross M3'])
    // En el Match 4 el del lado A es «Ross M4» (segundo en el motor): se pinta arriba.
    expect(nombres(4)).toEqual(['Ross M4', 'Pérez M4'])
    // Los + siguen yendo al jugador de su fila.
    fireEvent.click(within(tarjeta(4)).getAllByRole('button', { name: '+' })[0])
    expect(m4.anotar).toHaveBeenCalledWith('a4', 1)
  })
})
