// Fija qué componente pinta el en vivo para cada formato y variante (zona crítica): escrito ANTES de pasar `LiveView`
// a `componenteDelLeaderboard` (crear torneo v4, PR 5), para que el refactor no cambie nada en ningún torneo existente.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/torneo/t/en-vivo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: false, loading: false, tier: 'free', signedIn: true }) }))

const { stub } = vi.hoisted(() => ({ stub: (nombre: string) => ({ default: (props: Record<string, unknown>) => <div data-testid="componente" data-nombre={nombre} data-bracket={String(props.bracketMode ?? '')} /> }) }))
vi.mock('./formats/IndividualLeaderboard', () => stub('IndividualLeaderboard'))
vi.mock('./formats/PadreHijoEnVivo', () => stub('PadreHijoEnVivo'))
vi.mock('./formats/CopaRyder', () => stub('CopaRyder'))
vi.mock('./formats/MatchPlayHeadToHead', () => stub('MatchPlayHeadToHead'))

import LiveView, { type LiveViewProps } from './LiveView'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { llaveDeEjemplo } from '@/lib/torneo/datos-de-ejemplo'

const COPA: CopaEnVivo = { lados: null, marcador: null, sinMarcador: [], matches: [] }
const EQUIPO = { id: 'e1', name: 'Equipo', players: [], team_scores_per_hole: [], team_total: 0, vs_par: 0, thru: 0 }

function pinta(format: string | null, extra: { bracket_mode?: string; copa?: CopaEnVivo; llave?: LlaveEnVivo } = {}): { nombre: string; bracket: string } {
  const tournament = {
    id: 't1', slug: 't', name: 'T', format, modo: 'gross', hole_count: 18, total_rounds: 1, status: 'in_progress', live: true,
    ...(extra.bracket_mode ? { bracket_mode: extra.bracket_mode } : {}),
  } as unknown as LiveViewProps['tournament']
  const { unmount } = render(
    <LiveView tournament={tournament} players={[]} teams={[EQUIPO]} categories={[]} groups={[]} copa={extra.copa} llave={extra.llave} />,
  )
  const el = screen.queryByTestId('componente')
  const llave = screen.queryByTestId('llave-de-match-play') ? 'LlaveDeMatchPlay' : screen.queryByTestId('llave-sin-armar') ? 'LlaveSinArmar' : ''
  const out = { nombre: el?.dataset.nombre ?? llave, bracket: el?.dataset.bracket ?? '' }
  unmount()
  return out
}

describe('LiveView — el componente del leaderboard por formato (comportamiento de hoy)', () => {
  it('stroke play y stableford: tabla individual', () => {
    expect(pinta('stroke_play').nombre).toBe('IndividualLeaderboard')
    expect(pinta('stableford').nombre).toBe('IndividualLeaderboard')
  })
  it('sin formato: tabla individual (torneos viejos)', () => {
    expect(pinta(null).nombre).toBe('IndividualLeaderboard')
  })
  it('formatos de equipos: Padre-Hijo / tabla de equipos', () => {
    for (const f of ['best_ball', 'scramble', 'foursome']) expect(pinta(f).nombre).toBe('PadreHijoEnVivo')
  })
  it('match play con copa: CopaRyder; con llave manda la llave (el servidor ya no arma la copa)', () => {
    expect(pinta('match_play', { copa: COPA }).nombre).toBe('CopaRyder')
    expect(pinta('match_play', { copa: COPA, bracket_mode: 'single_elimination' }).nombre).toBe('LlaveSinArmar')
  })
  it('match play sin copa: uno contra uno por defecto', () => {
    expect(pinta('match_play').nombre).toBe('MatchPlayHeadToHead')
    expect(pinta('match_play', { bracket_mode: 'one_vs_one' }).nombre).toBe('MatchPlayHeadToHead')
  })
  it('match play con llave: la vista de la llave (PR 5b)', () => {
    expect(pinta('match_play', { bracket_mode: 'single_elimination', llave: llaveDeEjemplo() }).nombre).toBe('LlaveDeMatchPlay')
  })
  it('match play con llave sin armar todavía: el estado vacío, nada inventado (ni copa ni matches 1v1)', () => {
    expect(pinta('match_play', { bracket_mode: 'single_elimination' }).nombre).toBe('LlaveSinArmar')
  })
})
