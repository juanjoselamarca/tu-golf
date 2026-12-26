/**
 * El scorer del organizador sigue DESIGN.md §4 y §13 (QA Design 26-dic-2026): nada bajo 13 px, sin mono, Playfair solo
 * en el h1, y la casilla de cada hoyo con los colores del tema (en claro, la de un par no se veía).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ReactElement } from 'react'
import type { ScoringPlayer, ScoringTournament } from '@/lib/data/tournaments/scoring'
import type { UseScoreEntryReturn } from '../hooks/useScoreEntry'
import type { UseResumenBoardReturn } from '../hooks/useResumenBoard'
import type { UseHcpEditorReturn } from '../hooks/useHcpEditor'
import { ScorecardPanel } from './ScorecardPanel'
import { ResumenTab } from './ResumenTab'
import { PlayerCards } from './PlayerCards'

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })

// Par 4 en todos: eagle, birdie, par, bogey, doble y un hoyo sin jugar.
const golpes: Record<number, number> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 }
const hoyos = [1, 2, 3, 4, 5, 6]
const jugador = { id: 'p1', status: 'approved', profiles: { name: 'Ana Soto' }, handicap_at_registration: 15 }

const entry = {
  selectedPlayer: jugador, selectedRound: { id: 'r1', status: 'in_progress' }, selectedId: 'p1', holes: hoyos,
  currentScores: golpes,
  vista: Object.fromEntries(Object.entries(golpes).map(([h, gross]) => [h, { gross, estado: 'limpio', motivo: null }])),
  editable: true, cierre: null, saving: false, allFilled: false, parJugado: 20, grossTotal: 20, outGross: 12, inGross: 8,
  netTotal: 15, stablefordPtsAt: () => 2, saveScore: vi.fn(), finalizeRound: vi.fn(), reintentarGuardado: vi.fn(),
  descartarRechazados: vi.fn(), editarStat: vi.fn(),
} as unknown as UseScoreEntryReturn

const panel = (
  <ScorecardPanel
    tournament={{ format: 'stableford', formato_juego: 'stableford', modo_juego: 'neto' } as unknown as ScoringTournament}
    courseHoles={hoyos.map((numero) => ({ numero, par: 4, stroke_index: numero }))} holeCount={18} entry={entry}
  />
)

const lider = { name: 'Ana Soto', score: 68, thru: 12, enCurso: true, esPuntos: false }
const resumen = (
  <ResumenTab
    board={{
      cards: { conScore: 1, totalJugadores: 1, completos: 0, mejorGross: lider, mejorNeto: lider },
      rows: [{ id: 'p1', name: 'Ana Soto', holes: 12, grossTotal: 68, netTotal: 60, hcpDisplay: 15 }],
      loading: false, error: null, reload: vi.fn(),
    } as unknown as UseResumenBoardReturn}
    roster={[jugador] as unknown as ScoringPlayer[]}
    hcpEditor={{ editingId: null, savingIds: new Set(), guardando: () => false } as unknown as UseHcpEditorReturn}
    hcpCalcMode="whs"
  />
)

const carrusel = (
  <PlayerCards
    players={[jugador] as unknown as ScoringPlayer[]} selectedId="p1" holeCount={18} filledCount={5}
    getActiveRound={() => undefined} hasScoresLoaded roundHoleCounts={new Map()} rondaVigente admiteTarjetas onSelect={() => {}}
  />
)

const casos: [string, ReactElement][] = [['tarjeta', panel], ['resumen', resumen], ['carrusel', carrusel]]

describe('scorer del organizador: tipografía de DESIGN.md', () => {
  it.each(casos)('%s: nada bajo 13 px, sin mono, sin Playfair, sin mayúsculas forzadas', (nombre, ui) => {
    const { container } = render(ui)
    if (nombre === 'tarjeta') fireEvent.click(screen.getByRole('button', { name: /Estadísticas/ }))
    const conEstilo = Array.from(container.querySelectorAll<HTMLElement>('[style]'))
    expect(conEstilo.length).toBeGreaterThan(5)
    for (const el of conEstilo) {
      if (el.style.fontSize) expect(parseFloat(el.style.fontSize), el.outerHTML.slice(0, 160)).toBeGreaterThanOrEqual(13)
      expect(el.style.fontFamily).not.toMatch(/mono|playfair/i)
      expect(el.style.textTransform).toBe('')
    }
  })
})

describe('scorer del organizador: casilla de cada hoyo', () => {
  it('fondo y borde salen de los tokens del tema, nunca de la paleta oscura fija', () => {
    render(panel)
    const casillas = Array.from(screen.getByTestId('grilla-hoyos').children) as HTMLElement[]
    expect(casillas).toHaveLength(6)
    for (const c of casillas) {
      expect(c.getAttribute('style')).toContain('var(--')
      expect(c.getAttribute('style')).not.toMatch(/background: rgba|border: [^;]*rgba/)
    }
    const par = casillas[2]
    expect(par.style.background).toBe('var(--surface-soft)')
    expect(par.style.border).toBe('1px solid var(--border)')
  })

  it('el campo del golpe mide al menos 44 px de alto', () => {
    render(panel)
    expect(parseInt(screen.getByLabelText('Golpes del hoyo 1').style.minHeight)).toBeGreaterThanOrEqual(44)
  })
})
