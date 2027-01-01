/**
 * Jugador sin hándicap en una ronda libre (Juanjo, 28-dic-2026): en neto compite solo en gross. Aparece con su gross,
 * al final, sin posición, sin neto y sin puntos netos; no gana ni empata. En gross compite normal. `null` (sin índice)
 * y 0 (scratch) son cosas distintas, y el índice que este visor no ve no cambia la clasificación.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { buildLeaderboard, posicionesDelLeaderboard } from '@/lib/ronda/leaderboard'
import { imagenIndividual } from '@/lib/ronda/imagen-de-la-ronda'
import { buildShareText } from '@/lib/ronda/share'
import { crearHcpAMostrar, idsSinIndice, SIN_INDICE } from '@/lib/data/ronda-libre-live-api'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { IndividualLeaderboard } from '@/app/ronda-libre/[codigo]/components/IndividualLeaderboard'
import { PlayerSelectorScreen } from '@/app/ronda-libre/[codigo]/score/components/PlayerSelectorScreen'
import { PlayerScoreCard } from '@/app/ronda-libre/[codigo]/score-grupo/components/PlayerScoreCard'
import { useScoreboardCalc } from '@/app/ronda-libre/[codigo]/score/hooks/useScoreboardCalc'
import MiniLeaderboard from '@/components/MiniLeaderboard'
import type { FormatoJuego, HoleData, Jugador, ModoJuego, RondaLibre } from '@/types/ronda'

const cargar = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/ronda-libre-live-api', async (original) => ({
  ...(await original<typeof import('@/lib/data/ronda-libre-live-api')>()),
  loadRondaLibre: cargar,
}))
afterEach(cleanup)

const HOYOS = Array.from({ length: 9 }, (_, i) => i + 1)
const parMap = Object.fromEntries(HOYOS.map(h => [h, 4]))
const siMap = Object.fromEntries(HOYOS.map(h => [h, h]))
const holeDataMap: Record<number, HoleData> = Object.fromEntries(HOYOS.map(h => [h, { numero: h, par: 4, stroke_index: h, yardaje: null }]))
const nueve = (golpes: number) => Object.fromEntries(HOYOS.map(h => [h, golpes]))

/** Carla hace 9 pares: la mejor en gross. Con un 0 inventado empataría en neto con Beto y con Ana (9 golpes de 9). */
const jugadores = (indiceDeCarla: number | null, conCuenta = false): Jugador[] => [
  { id: 'carla', nombre: 'Carla Soto', user_id: conCuenta ? 'u-carla' : null, handicap_de_inscripcion: false, handicap: indiceDeCarla, scores: nueve(4) },
  { id: 'ana', nombre: 'Ana Vial', user_id: null, handicap_de_inscripcion: false, handicap: 9, scores: nueve(5) },
  { id: 'beto', nombre: 'Beto Ruiz', user_id: null, handicap_de_inscripcion: false, handicap: 9, scores: { ...nueve(5), 9: 6 } },
] as Jugador[]

function escena(modo: ModoJuego, formato: FormatoJuego, indiceDeCarla: number | null, oculto = false) {
  const jug = jugadores(indiceDeCarla, oculto)
  const ronda = {
    id: 'r1', codigo: 'ABC123', course_name: 'C.G. Los Leones', course_id: 'c1', tees: 'azul', holes: 9, hoyo_inicio: 1,
    fecha: '2026-12-28', estado: 'finalizada', modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jug,
  } as unknown as RondaLibre
  const courseHcpMap = { carla: 0, ana: 9, beto: 9 }
  const hcpAMostrar = crearHcpAMostrar(jug, { carla: 0, ana: 18, beto: 18 }, indiceDeCarla == null ? ['carla'] : [], new Set())
  const sinIndice = idsSinIndice(jug, hcpAMostrar)
  const leaderboard = buildLeaderboard({
    jugadores: jug, holes: 9, hoyoInicio: 1, parMap, siMap, courseHcpMap, modoJuego: modo, formatoJuego: formato,
    tablaStableford: TABLA_STABLEFORD_OFICIAL, sinIndice,
  })
  return { ronda, courseHcpMap, hcpAMostrar, sinIndice, leaderboard, posiciones: posicionesDelLeaderboard(leaderboard, formato) }
}

const fila = (e: ReturnType<typeof escena>, id: string) => {
  const i = e.leaderboard.findIndex(j => j.id === id)
  return { i, posicion: e.posiciones[i], ...e.leaderboard[i] }
}

describe.each(['stroke_play', 'stableford'] as const)('tabla de la ronda · %s', formato => {
  it('neto y sin índice: al final, sin posición, con su gross y sin puntos', () => {
    const carla = fila(escena('neto', formato, null), 'carla')
    expect(carla).toMatchObject({ i: 2, posicion: null, sinIndice: true, vsPar: 0, vsParNeto: 0, vsParGross: 0, stablefordPts: 0 })
  })
  it('los demás se clasifican como si no estuviera: Ana es primera, sin empate', () => {
    const e = escena('neto', formato, null)
    expect(fila(e, 'ana').posicion).toBe('1')
    expect(fila(e, 'beto').posicion).toBe('2')
  })
  it('neto con índice 0 (scratch): compite y empata el primer lugar con Ana', () => {
    const e = escena('neto', formato, 0)
    expect(fila(e, 'carla')).toMatchObject({ posicion: 'T1', sinIndice: false })
    expect(fila(e, 'ana').posicion).toBe('T1')
  })
  it('gross y sin índice: compite normal y gana', () => {
    expect(fila(escena('gross', formato, null), 'carla')).toMatchObject({ i: 0, posicion: '1', sinIndice: false })
  })
  it('índice que este visor no ve: no se le cambia la clasificación', () => {
    const e = escena('neto', formato, null, true)
    expect(e.hcpAMostrar('carla')).toBeNull()
    expect(fila(e, 'carla')).toMatchObject({ posicion: 'T1', sinIndice: false })
  })
})

describe('lo que se ve en la tabla, en vivo y cerrada', () => {
  const pintar = (e: ReturnType<typeof escena>) => render(
    <IndividualLeaderboard ronda={e.ronda} leaderboard={e.leaderboard} isNetoMode={e.ronda.modo_juego === 'neto'} hasCourse
      parMap={parMap} siMap={siMap} courseHcpMap={e.courseHcpMap} hcpAMostrar={e.hcpAMostrar} fechaDisplay="28 dic"
      expanded={null} onToggleExpand={() => {}} />,
  )
  const texto = (nombre: string) => screen.getByText(nombre).closest('button')!.textContent

  it('stroke neto: guion de «Sin índice», su gross rotulado y sin puesto', () => {
    pintar(escena('neto', 'stroke_play', null))
    expect(texto('Carla Soto')).toMatch(/^—Carla Soto—Sin índiceE\s*Gross/)
  })
  it('stableford neto: su gross, nunca «0 pts»', () => {
    pintar(escena('neto', 'stableford', null))
    expect(texto('Carla Soto')).toContain('Gross')
    expect(texto('Carla Soto')).not.toContain('pts')
    expect(texto('Ana Vial')).toContain('pts')
  })
  it('gross: nada en el lugar del hándicap', () => {
    pintar(escena('gross', 'stroke_play', null))
    expect(texto('Carla Soto')).not.toContain('Sin índice')
  })
  it('resultado neto: gana Ana sola y Carla queda sin puesto, con su gross y sin neto; con índice 0, empate', () => {
    const cerrada = (indice: number | null) => {
      cleanup()
      const e = escena('neto', 'stroke_play', indice)
      const { container } = render(
        <IndividualLeaderboard ronda={e.ronda} leaderboard={e.leaderboard} isNetoMode hasCourse parMap={parMap} siMap={siMap}
          courseHcpMap={e.courseHcpMap} hcpAMostrar={e.hcpAMostrar} fechaDisplay="28 dic" expanded={null} onToggleExpand={() => {}}
          resultado={imagenIndividual({ ronda: e.ronda, fecha: '28 dic', hcpAMostrar: e.hcpAMostrar, leaderboard: e.leaderboard, parMap })} />,
      )
      const ganan = Array.from(container.querySelectorAll('[data-gana="true"]'), f => f.textContent)
      return { ganan, texto: container.textContent }
    }
    const sin = cerrada(null)
    expect(sin.ganan).toHaveLength(1)
    expect(sin.ganan[0]).toContain('Ana Vial')
    expect(sin.texto).not.toContain('Empate')
    expect(texto('Carla Soto')).toMatch(/^Carla Soto—Sin índice36—Ver tarjeta$/)
    expect(cerrada(0).ganan).toHaveLength(2)
    expect(cerrada(0).texto).toContain('Empate')
  })
})

describe('tarjeta desplegada', () => {
  it.each(['stroke_play', 'stableford'] as const)('%s neto sin índice: es la gross, sin puntos ni neto', formato => {
    const abierta = (indice: number | null) => {
      cleanup()
      const e = escena('neto', formato, indice)
      return render(<IndividualLeaderboard ronda={e.ronda} leaderboard={e.leaderboard} isNetoMode hasCourse parMap={parMap} siMap={siMap}
        courseHcpMap={e.courseHcpMap} hcpAMostrar={e.hcpAMostrar} fechaDisplay="28 dic" expanded="carla" onToggleExpand={() => {}} />).container.textContent!
    }
    expect(abierta(null)).toContain('Stroke Play Gross')
    expect(abierta(null)).not.toMatch(/Stableford|Stroke Play Neto/)
    expect(abierta(0)).not.toContain('Stroke Play Gross')
  })
})

describe('compartir', () => {
  const imagen = (e: ReturnType<typeof escena>) => imagenIndividual({
    ronda: e.ronda, fecha: '28 dic', hcpAMostrar: e.hcpAMostrar, leaderboard: e.leaderboard, parMap,
  })!
  const puestos = (e: ReturnType<typeof escena>) => imagen(e).filas.map(f => `${f.posicion} ${f.nombres[0]}`)

  it.each(['stroke_play', 'stableford'] as const)('imagen %s neta: el sin índice va al final, sin puesto; su gross se ve y no hay neto', formato => {
    const e = escena('neto', formato, null)
    expect(puestos(e)).toEqual(['1 Ana Vial', '2 Beto Ruiz', 'null Carla Soto'])
    const { columnas, filas } = imagen(e)
    expect(columnas).toEqual(['HCP', 'Gross', formato === 'stableford' ? 'Puntos' : 'Neto'])
    expect(filas[2]).toMatchObject({ gana: false, valores: ['—', expect.stringMatching(/^\d+$/), '—'] })
  })
  it('imagen: con índice 0 compite; en gross, también', () => {
    expect(puestos(escena('neto', 'stroke_play', 0))).toContain('T1 Carla Soto')
    expect(puestos(escena('gross', 'stroke_play', null))[0]).toBe('1 Carla Soto')
  })
  it('texto: en neto no lidera; en gross sí', () => {
    const t = (e: ReturnType<typeof escena>) => buildShareText({ ...e, equipos: [], parMap, siMap, isFinished: true })
    expect(t(escena('neto', 'stableford', null))).toContain('Ana Vial')
    expect(t(escena('neto', 'stroke_play', null))).toContain('Ana Vial')
    expect(t(escena('gross', 'stroke_play', null))).toContain('Carla Soto')
  })
})

describe('scorer individual', () => {
  const calc = (formato: FormatoJuego, sinIndice: boolean, ch = 0, solo = false) => renderHook(() => useScoreboardCalc({
    ronda: { holes: 9, modo_juego: 'neto', formato_juego: formato, hoyo_inicio: 1, hcp_pct: null, stableford_points: null },
    activeJugadorId: 'carla', jugadores: solo ? [jugadores(null)[0]] : jugadores(null), scores: { carla: nueve(5) }, parMap, holeDataMap,
    playerHcp: { carla: ch }, sinIndice, currentHole: 9, currentHoleIdx: 8, hoyos: HOYOS, matchResult: null,
  })).result.current

  it.each(['stroke_play', 'stableford'] as const)('%s neto sin índice: cuenta gross; con índice 0, neto o puntos', formato => {
    expect(calc(formato, true).mode).toMatchObject({ soloGross: true, showNet: false, showStableford: false })
    expect(calc(formato, true).display.displayOverUnder).toBe(9)
    expect(calc(formato, false).mode).toMatchObject({ soloGross: false, showNet: formato === 'stroke_play', showStableford: formato === 'stableford' })
  })
  it.each([2, -2])('cancha donde el índice 0 da HCP %i: sin índice no recibe ni da golpes', ch => {
    for (const solo of [true, false]) {
      const c = calc('stableford', true, ch, solo)
      expect(HOYOS.some(c.strokeAdvantageOn)).toBe(false)
      expect(c.display.displayOverUnder).toBe(9)
    }
    expect(HOYOS.some(calc('stableford', false, 2, true).strokeAdvantageOn)).toBe(true)
  })
  it('match play: sigue como hoy', () => {
    expect(calc('match_play', true).mode).toMatchObject({ soloGross: false, showNet: true })
  })

  it.each([['neto', true], ['gross', false]] as const)('elegir jugador en %s: guion de sin índice = %s', (modo, conGuion) => {
    const e = escena(modo, 'stroke_play', null)
    render(<PlayerSelectorScreen jugadores={e.ronda.ronda_libre_jugadores} hcpAMostrar={e.hcpAMostrar} formatoJuego="stroke_play"
      modoJuego={modo} scores={{}} hoyoInicio={1} holes={9} onSelect={() => {}} />)
    const carla = screen.getByText('Carla Soto').closest('button')!.textContent
    expect(carla!.includes('HCP —Sin índice')).toBe(conGuion)
    expect(carla!.includes('HCP')).toBe(conGuion)
  })
})

describe('scorer de grupo', () => {
  const tarjeta = (formato: FormatoJuego, displayHcp: number | undefined, sinIndice = displayHcp === undefined, dotHcp = 0) => {
    cleanup()
    return render(<PlayerScoreCard tablaStableford={TABLA_STABLEFORD_OFICIAL} jugador={jugadores(null)[0]} playerScores={nueve(5)}
      currentHole={1} par={4} holeData={holeDataMap[1]} totals={{ gross: 45, vsPar: 9, out: 45, inn: 0, holesPlayed: 9, parJugado: 36 }}
      played={9} hcp={0} displayHcp={displayHcp} sinIndice={sinIndice} dotHcp={dotHcp} siAllocByHole={siMap} ordenHoyos={HOYOS} holeDataMap={holeDataMap}
      totalHoles={9} modoJuego="neto" formatoJuego={formato} showNetStableford muestraGolpes={dotHcp > 0} onChange={() => {}}
      theme={SCORER_THEME} />).container.innerHTML.replace(dotHcp > 0 ? '' : /<[^>]*>/g, '')
  }
  it('stroke neto: guion y gross; con índice 0, «HCP 0» y neto', () => {
    expect(tarjeta('stroke_play', undefined)).toMatch(/HCP —Sin índice.*Gross \+9/)
    expect(tarjeta('stroke_play', undefined)).not.toMatch(/neto/i)
    expect(tarjeta('stroke_play', 0)).toMatch(/HCP 0.*Neto \+9/)
  })
  it('stableford neto: sin puntos; con índice 0, puntos', () => {
    expect(tarjeta('stableford', undefined)).not.toContain('pts')
    expect(tarjeta('stableford', 0)).toContain('pts')
  })
  it('cancha donde el índice 0 da HCP 1: sin índice no le pinta golpes', () => {
    const golpe = /golpe/i
    expect(tarjeta('stableford', 0, false, 1)).toMatch(golpe)
    expect(tarjeta('stableford', undefined, true, 1)).not.toMatch(golpe)
  })
  it('copia local de antes (no se sabe): no dice «Sin índice» ni le cambia la cuenta', () => {
    expect(tarjeta('stableford', undefined, false)).not.toContain('Sin índice')
    expect(tarjeta('stableford', undefined, false)).toContain('pts')
  })
})

describe('mini tabla del scorer', () => {
  beforeEach(() => cargar.mockReset())
  const orden = async (hcpMap: Record<string, number>, sinIndice: string[]) => {
    cleanup()
    cargar.mockResolvedValue({ status: 'ok', ronda: escena('neto', 'stroke_play', null).ronda, edadSegundos: 0 })
    const { container } = render(<MiniLeaderboard codigoRonda="ABC123" parMap={parMap} currentUserId={null} totalHoles={9} modoJuego="neto"
      tablaStableford={TABLA_STABLEFORD_OFICIAL} hcpMap={hcpMap} sinIndice={new Set(sinIndice)} siMap={siMap} hoyos={HOYOS} />)
    await waitFor(() => expect(container.textContent).toContain('Carla Soto'))
    return container.textContent!
  }
  it('sin índice va última y sin puesto; con 0 empata arriba; sin dato no se inventa un 18', async () => {
    expect(await orden({ carla: 0, ana: 9, beto: 9 }, ['carla'])).toMatch(/1Ana Vial.*2Beto Ruiz.*—Carla Soto/)
    expect(await orden({ carla: 0, ana: 9, beto: 9 }, [])).toMatch(/T1Carla Soto/)
    expect(await orden({ ana: 9, beto: 9 }, [])).toMatch(/1Ana Vial.*—Carla Soto/)
  })
})

it('la marca de sin índice no es un texto: no dice «S/Ind»', () => {
  expect(SIN_INDICE).not.toContain('S/')
})
