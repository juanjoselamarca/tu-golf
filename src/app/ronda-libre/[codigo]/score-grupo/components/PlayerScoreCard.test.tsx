import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PlayerScoreCard } from './PlayerScoreCard'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import type { HoleData, Jugador } from '@/types/ronda'
// `FormatoJuego` no incluye 'skins' (ni 'personalizado'): la ronda los trae igual desde la base.
import type { FormatoJuego } from '@/types/ronda'
import { TABLA_STABLEFORD_OFICIAL, type TablaStableford } from '@/golf/core/stableford-score'

const HOYO: HoleData = { numero: 12, par: 4, stroke_index: 13, yardaje: null }

const JUGADOR: Jugador = {
  id: 'j1',
  nombre: 'Juan Pérez',
  user_id: null, handicap_de_inscripcion: false,
  scores: {},
  handicap: 18,
}

/**
 * Una tarjeta en neto, un solo hoyo jugado, hándicap 18 (un golpe en cada hoyo).
 * El `golpes` del hoyo decide el neto: 5 golpes − 1 recibido = 4 = par.
 */
function renderTarjeta(golpes: number, formatoJuego: 'stroke_play' | 'stableford' = 'stroke_play', tabla: TablaStableford = TABLA_STABLEFORD_OFICIAL) {
  const neto = golpes - 1
  render(
    <PlayerScoreCard tablaStableford={tabla}
      jugador={JUGADOR}
      playerScores={{ 12: golpes }}
      currentHole={12}
      par={4}
      holeData={HOYO}
      totals={{ gross: golpes, vsPar: golpes - 4, out: 0, inn: golpes, holesPlayed: 1, parJugado: 4 }}
      played={1}
      hcp={18}
      displayHcp={18}
      dotHcp={18}
      siAllocByHole={{ 12: 13 }}
      ordenHoyos={[12]}
      holeDataMap={{ 12: HOYO }}
      totalHoles={18}
      modoJuego="neto"
      formatoJuego={formatoJuego}
      showNetStableford
      muestraGolpes
      onChange={() => {}}
      theme={SCORER_THEME}
    />,
  )
  return neto
}

describe('PlayerScoreCard · cómo se escribe el neto', () => {
  // En golf el par NO se escribe "+0": se escribe "E" (even), que es lo que
  // muestran el marcador en vivo y el ranking de la MISMA ronda. La tarjeta
  // armaba el signo a mano y escribía "Net: +0", así que la app se contradecía
  // entre dos pantallas de la misma vuelta. El total corrido de la vuelta va bajo
  // el nombre («Neto E»); bajo el número, el neto del HOYO en golpes («neto 4»).
  it('el neto en par se escribe E, nunca +0', () => {
    renderTarjeta(5)
    expect(screen.queryByText(/\+0/)).toBeNull()
    expect(screen.getByText('Neto E')).toBeTruthy()
    expect(screen.getByText('neto 4')).toBeTruthy()
  })

  it('sobre par lleva el signo', () => {
    renderTarjeta(6)
    expect(screen.getByText('Neto +1')).toBeTruthy()
    expect(screen.getByText('neto 5')).toBeTruthy()
  })

  it('bajo par lleva el signo menos', () => {
    renderTarjeta(4)
    expect(screen.getByText('Neto -1')).toBeTruthy()
    expect(screen.getByText('neto 3')).toBeTruthy()
  })

  it('el HCP que se muestra va bajo el nombre, con el punto del golpe que recibe en el hoyo', () => {
    renderTarjeta(5)
    expect(screen.getByText('HCP 18')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Recibe 1 golpe' })).toBeTruthy()
  })

  // Fable 10-dic: en stroke play neto el jugador también quiere su gross de la vuelta; va en su propia línea, rotulado.
  it('stroke play neto muestra también el gross de la vuelta, rotulado', () => {
    renderTarjeta(5)
    expect(screen.getByText('Neto E')).toBeTruthy()
    const gross = screen.getByTestId('gross-de-la-vuelta')
    expect(gross.textContent).toBe('Gross +1')
    // Es un extra: en pantalla baja se esconde (el cuarto jugador no puede quedar bajo la barra).
    expect(gross.style.display).toBe('var(--scorer-linea-extra, block)')
  })

  // En stableford la tarjeta cuenta PUNTOS, no golpes contra el par: un "E" ahí
  // sería un vs-par colado en una pantalla que no habla de vs-par. Las dos
  // escrituras bifurcan antes de llegar al formateador y esto lo fija.
  it('con la tabla propia de la tarjeta, el hoyo y el total cuentan esos puntos (par neto = 3, no 2)', () => {
    renderTarjeta(5, 'stableford', { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 })
    expect(screen.getAllByText('3 pts').length).toBe(2)
    expect(screen.queryByText('2 pts')).toBeNull()
  })

  it('en stableford escribe puntos y ningún vs-par', () => {
    renderTarjeta(5, 'stableford')
    expect(screen.queryByText(/neto/i)).toBeNull()
    expect(screen.queryByText('E')).toBeNull()
    expect(screen.getAllByText(/\d+ pts$/).length).toBe(2)
  })
})

/** La cifra de la vuelta como la lee el lector de pantalla (sin la forma corta del rótulo, que es solo visual). */
function cifraDeLaVuelta(): string {
  const el = screen.getByTestId('cifra-de-la-vuelta').cloneNode(true) as HTMLElement
  el.querySelectorAll('[aria-hidden="true"]').forEach(n => n.remove())
  return el.textContent ?? ''
}

describe('PlayerScoreCard · tecla X del skins', () => {
  function tarjeta(p: { formatoJuego: string; fuera?: Record<number, true>; onFuera?: () => void; golpes?: Record<number, number> }) {
    const golpes = p.golpes ?? {}
    const gross = Object.values(golpes).reduce((a, b) => a + b, 0)
    return render(
      <PlayerScoreCard tablaStableford={TABLA_STABLEFORD_OFICIAL}
        jugador={JUGADOR} playerScores={golpes} currentHole={12} par={4} holeData={HOYO}
        totals={{ gross, vsPar: gross ? gross - 4 : 0, out: 0, inn: gross, holesPlayed: Object.keys(golpes).length, parJugado: gross ? 4 : 0 }}
        played={Object.keys(golpes).length + Object.keys(p.fuera ?? {}).length}
        hcp={18} displayHcp={18} dotHcp={18} siAllocByHole={{ 12: 13 }} ordenHoyos={[11, 12]} holeDataMap={{ 12: HOYO }}
        totalHoles={18} modoJuego="gross" formatoJuego={p.formatoJuego as FormatoJuego} showNetStableford={false} muestraGolpes={false}
        onChange={() => {}} theme={SCORER_THEME} fuera={p.fuera} onFueraDelHoyo={p.onFuera}
      />,
    )
  }

  it('fuera del skins no hay tecla X', () => {
    tarjeta({ formatoJuego: 'stroke_play' })
    expect(screen.queryByRole('button', { name: 'Fuera del hoyo' })).toBeNull()
  })

  it('en el skins la tecla se llama «Fuera del hoyo» y marca el hoyo', () => {
    let marcada = 0
    tarjeta({ formatoJuego: 'skins', onFuera: () => { marcada++ } })
    const x = screen.getByRole('button', { name: 'Fuera del hoyo' })
    expect(x.getAttribute('aria-pressed')).toBe('false')
    x.click()
    expect(marcada).toBe(1)
  })

  it('con X muestra la X (nunca el par) y los totales cuentan la X sin sumar golpes', () => {
    tarjeta({ formatoJuego: 'skins', onFuera: () => {}, fuera: { 12: true }, golpes: { 11: 5 } })
    expect(screen.getByRole('button', { name: 'Fuera del hoyo' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('numero-de-la-fila').textContent).toBe('X')
    expect(screen.getByText('1 fuera')).toBeTruthy()
    expect(screen.queryByText(/1X/)).toBeNull()
    // Rotulado también en un juego con plata: «+1» solo no dice si es gross o neto (Fable 10-dic P2).
    expect(cifraDeLaVuelta()).toBe('Gross +1') // solo los golpes del 11 (5 en par 4); la X no suma
    expect(screen.queryByTestId('gross-de-la-vuelta')).toBeNull() // sin neto, la cifra de la vuelta ya es el gross
  })

  it('sin tecla X el rótulo del gross es fijo: «Gross +1», nunca escondible (la columna es ancha)', () => {
    tarjeta({ formatoJuego: 'skins', golpes: { 11: 5 } })
    const cifra = screen.getByTestId('cifra-de-la-vuelta')
    expect(cifra.querySelector('.rotulo-largo')).toBeNull()
    expect(cifra.textContent).toBe('Gross +1')
  })

  it('con tecla X pero sin hoyos fuera, el rótulo se comporta igual que en las filas con X (grupo parejo)', () => {
    tarjeta({ formatoJuego: 'skins', onFuera: () => {}, golpes: { 11: 5 } })
    const cifra = screen.getByTestId('cifra-de-la-vuelta')
    expect(cifra.querySelector('.rotulo-largo')?.textContent).toBe('Gross ')
    expect(cifraDeLaVuelta()).toBe('Gross +1')
  })

  it('solo con X (sin golpes) muestra el contador de X, sin «=0» ni «E»', () => {
    tarjeta({ formatoJuego: 'skins', onFuera: () => {}, fuera: { 11: true }, golpes: {} })
    expect(screen.getByText('1 fuera')).toBeTruthy()
    expect(screen.queryByText(/1X/)).toBeNull()
    expect(screen.queryByText(/=0/)).toBeNull()
    expect(screen.queryByText('E')).toBeNull()
  })

  it('el contador «N fuera» va aparte del total; la tecla X, 8 px más lejos del +, y − / + a su mínimo de 44 px', () => {
    tarjeta({ formatoJuego: 'skins', onFuera: () => {}, fuera: { 11: true, 12: true }, golpes: { 13: 4 } })
    expect(screen.getByText('2 fuera')).toBeTruthy()
    expect(cifraDeLaVuelta()).toBe('Gross E')
    expect(screen.getByRole('button', { name: 'Fuera del hoyo' }).style.marginLeft).toBe('8px')
    expect(screen.getByRole('button', { name: '+' }).style.width).toBe('44px')
  })

  // Fable 10-dic P1: a 360 px con la X, «Gross +12 · 1 fuera» no cabía y la tarjeta crecía 17 px. En columna angosta el
  // rótulo se esconde a la vista (globals.css) y queda «+12 · 1 fuera»: nunca una sigla inventada («G»). Las dos partes
  // van en el mismo detalle, con el «·» pegado.
  it('el gross y las X van en el mismo detalle, con el rótulo que se puede esconder y sin «·» suelto', () => {
    tarjeta({ formatoJuego: 'skins', onFuera: () => {}, fuera: { 11: true }, golpes: { 13: 16 } })
    const cifra = screen.getByTestId('cifra-de-la-vuelta')
    expect(cifra.querySelector('.rotulo-largo')?.textContent).toBe('Gross ')
    expect(cifra.querySelector('.rotulo-corto')).toBeNull()
    expect(cifraDeLaVuelta()).toBe('Gross +12')
    const detalle = screen.getByTestId('detalle-unido')
    expect(detalle.contains(cifra)).toBe(true)
    expect(detalle.contains(screen.getByText('1 fuera'))).toBe(true)
    expect(screen.getAllByTestId('separador-del-detalle').every(sep => (sep.parentElement as HTMLElement).style.whiteSpace === 'nowrap')).toBe(true)
  })
})

describe('PlayerScoreCard · match play: el golpe y el neto son los del MOTOR (P2 de A1)', () => {
  // Hándicap 18 daría 1 golpe en el hoyo; en el match el motor dice que NO recibe (el rival tiene más CH).
  it('sin golpe del match → neto = gross (Net: +1 con 5 golpes en par 4), aunque el CH completo daría 1', () => {
    render(
      <PlayerScoreCard tablaStableford={TABLA_STABLEFORD_OFICIAL}
        jugador={JUGADOR}
        playerScores={{ 12: 5 }}
        currentHole={12}
        par={4}
        holeData={HOYO}
        totals={{ gross: 5, vsPar: 1, out: 0, inn: 5, holesPlayed: 1, parJugado: 4 }}
        played={1}
        hcp={18}
        displayHcp={18}
        dotHcp={0}
        golpesEnHoyo={() => 0}
        siAllocByHole={{ 12: 13 }}
        ordenHoyos={[12]}
        holeDataMap={{ 12: HOYO }}
        totalHoles={18}
        modoJuego="neto"
        formatoJuego="match_play"
        showNetStableford
        muestraGolpes
        onChange={() => {}}
        theme={SCORER_THEME}
      />,
    )
    expect(screen.getByText('Neto +1')).toBeTruthy()
    expect(screen.getByText('neto 5')).toBeTruthy()
    expect(screen.queryByText('Neto E')).toBeNull()
  })
})
