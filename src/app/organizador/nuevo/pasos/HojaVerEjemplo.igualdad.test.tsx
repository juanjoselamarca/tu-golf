// «Ver ejemplo» es el leaderboard real (Juanjo, 17-dic): para cada formato y variante, la hoja pinta el MISMO
// componente que el en vivo pinta al torneo que sale de ese borrador. Si alguno cambia su elección, esto falla.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/x' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: false, loading: false, tier: 'free', signedIn: true }) }))

const { stub } = vi.hoisted(() => ({ stub: (nombre: string) => ({ default: () => <div data-testid="componente" data-nombre={nombre} /> }) }))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard', () => stub('IndividualLeaderboard'))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/PadreHijoEnVivo', () => stub('PadreHijoEnVivo'))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/CopaRyder', () => stub('CopaRyder'))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/MatchPlayHeadToHead', () => stub('MatchPlayHeadToHead'))
vi.mock('@/app/torneo/[slug]/en-vivo/formats/MatchPlayBracket', () => stub('MatchPlayBracket'))

import LiveView, { type LiveViewProps } from '@/app/torneo/[slug]/en-vivo/LiveView'
import { LeaderboardDeEjemplo } from './HojaVerEjemplo'
import { seJuegaComoCopa } from '@/golf/formats'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { TournamentConfig, TournamentFormat } from '@/lib/draft/types'

const cat = (id: string, name: string) => ({ id, name, handicap_min: null, handicap_max: null, gender: null, default_tee_color: '' })
const EQUIPO = { id: 'e1', name: 'Equipo', players: [], team_scores_per_hole: [], team_total: 0, vs_par: 0, thru: 0 }
const COPA: CopaEnVivo = { lados: null, marcador: null, sinMarcador: [], matches: [] }

const pintado = () => {
  const el = screen.getByTestId('componente')
  return el.dataset.nombre
}

/** El en vivo del torneo creado desde `config`, ya iniciado: se juega con tarjetas de grupo (lo arma «Iniciar»). */
function enVivo(config: Pick<TournamentConfig, 'format' | 'modo'>): string | undefined {
  const copa = seJuegaComoCopa({ formato: config.format, caminoRondaLibre: true, netoVisible: true }) ? COPA : undefined
  const tournament = { id: 't', slug: 't', name: 'T', format: config.format, modo: config.modo, hole_count: 18, total_rounds: 1, status: 'in_progress', live: true } as unknown as LiveViewProps['tournament']
  const { unmount } = render(<LiveView tournament={tournament} players={[]} teams={[EQUIPO]} categories={[]} groups={[]} copa={copa} />)
  const n = pintado()
  unmount()
  return n
}

function hoja(config: Pick<TournamentConfig, 'format' | 'modo' | 'categories'>): string | undefined {
  const { unmount } = render(<LeaderboardDeEjemplo config={config} />)
  const n = pintado()
  unmount()
  return n
}

const CASOS: Array<[string, Pick<TournamentConfig, 'format' | 'modo' | 'categories'>, string]> = []
for (const modo of ['gross', 'neto'] as const) {
  for (const [format, esperado] of [
    ['stroke_play', 'IndividualLeaderboard'], ['stableford', 'IndividualLeaderboard'], ['best_ball', 'PadreHijoEnVivo'],
    ['scramble', 'PadreHijoEnVivo'], ['foursome', 'PadreHijoEnVivo'], ['match_play', 'CopaRyder'],
  ] as Array<[TournamentFormat, string]>) {
    CASOS.push([`${format} ${modo}`, { format, modo, categories: [] }, esperado])
    CASOS.push([`${format} ${modo} con categorías`, { format, modo, categories: [cat('a', 'Uno'), cat('b', 'Dos')] }, esperado])
  }
}

describe('Ver ejemplo ↔ en vivo: el mismo componente para cada formato y variante', () => {
  it.each(CASOS)('%s → %s', (_n, config, esperado) => {
    expect(hoja(config)).toBe(esperado)
    expect(enVivo(config)).toBe(esperado)
  })
})
