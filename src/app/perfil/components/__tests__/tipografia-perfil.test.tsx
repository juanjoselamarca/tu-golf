/**
 * /perfil y /perfil/historial siguen DESIGN.md §4 y §13 (QA Design 25-dic-2026): nada bajo 13 px, números en DM Sans
 * tabular, sin mono, sin mayúsculas espaciadas, y Playfair solo en el h1.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ReactElement } from 'react'
import { DualIndexCards } from '../DualIndexCards'
import { CpiCard } from '../CpiCard'
import { ProfileHeaderCard } from '../ProfileHeaderCard'
import { SyncHistorialBlock } from '../EditorialBlocks'
import { LevelsBar } from '@/components/perfil/LevelsBar'
import { HistorialHeader } from '../../historial/components/HistorialHeader'
import { PersonalRecordsGrid } from '../../historial/components/PersonalRecordsGrid'
import { RoundCard } from '../../historial/components/RoundCard'
import type { HistoricalRound } from '../../historial/lib/types'
import type { Profile, ResultadoCPI } from '@/lib/data/perfil'
import type { Nivel } from '@/lib/mi-golf/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const profile = {
  name: 'Ana Soto', indice: 15, indice_golfers: 0.6, indice_golfers_updated_at: '2026-12-24T12:00:00Z',
} as Profile

const indices = (vinculado: boolean, p: Profile = profile) => (
  <DualIndexCards
    profile={p} vinculado={vinculado} requiereReconexion={!vinculado} sinIndiceVigente={false}
    fedegolf={{ refreshing: false, msg: { kind: 'ok', text: 'Índice al día' }, refresh: () => {} }}
    onOpenVincular={() => {}} onOpenBreakdown={() => {}} onOpenOficial={() => {}}
  />
)

const ronda = {
  id: 'r1', course_name: 'C.G. Los Leones', played_at: '2026-11-08', total_gross: 44, holes_played: 9,
  scores: [5, 4, 6, 4, 4, 4, 5, 6, 6], par_per_hole: null, formato_juego: 'best_ball', modo_juego: 'neto', tee_color: 'blanco',
} as unknown as HistoricalRound

const mejor = { score: 72, vsPar: 2, course: 'C.G. Los Leones', date: '2026-10-08', roundId: 'r1' }

const casos: [string, ReactElement][] = [
  ['índices, FedeGolf vinculada', indices(true)],
  ['índices, sin vincular', indices(false)],
  ['índices, sin Índice Golfers+', indices(false, { ...profile, indice_golfers: null } as Profile)],
  ['CPI', <CpiCard key="c" cpiData={{ status: 'provisional', score: 43.6, trend: -6, rondas_usadas: 9 } as ResultadoCPI} />],
  ['CPI sin rondas', <CpiCard key="c0" cpiData={{ status: 'insufficient_data' } as ResultadoCPI} />],
  ['cabecera del perfil', <ProfileHeaderCard key="p" profile={profile} tourneysPlayed={3} onAddIndice={() => {}} />],
  ['importar historial', <SyncHistorialBlock key="s" />],
  ['categoría', <LevelsBar key="l" nivel={{ nombre: 'Intermedio', nombre_siguiente: 'Avanzado', golpes_hasta_siguiente: 5 } as Nivel} />],
  ['cabecera del historial', (
    <HistorialHeader key="h" pills={[{ label: 'Rondas', value: '10' }]} totalRounds={10} formAbierto={false} onToggleForm={() => {}} />
  )],
  ['récords', <PersonalRecordsGrid key="r" bestRound18={mejor} bestRound9={mejor} />],
  ['tarjeta de ronda', (
    <RoundCard
      key="t" round={ronda} isExpanded={false} isEditing={false} isLast deleting={false} savingEdit={false}
      onToggleExpand={() => {}} onStartEdit={() => {}} onCancelEdit={() => {}} onSaveEdit={async () => {}}
      onToggleExcluded={() => {}} onDeleteRound={() => {}}
    />
  )],
]

describe('Perfil e historial — tipografía de DESIGN.md', () => {
  it.each(casos)('%s', (_nombre, ui) => {
    const { container } = render(ui)
    const conEstilo = Array.from(container.querySelectorAll<HTMLElement>('[style]'))
    expect(conEstilo.length).toBeGreaterThan(0)
    for (const el of conEstilo) {
      const donde = `${el.tagName} «${el.textContent?.slice(0, 30)}»`
      if (el.style.fontSize) expect(parseFloat(el.style.fontSize), donde).toBeGreaterThanOrEqual(13)
      expect(el.style.fontFamily, donde).not.toMatch(/mono/i)
      expect(el.style.textTransform, donde).not.toBe('uppercase')
      if (el.tagName !== 'H1') expect(el.style.fontFamily, donde).not.toMatch(/playfair/i)
    }
  })

  it('«Agregar ronda» está en la cabecera del historial y pasa a «Cancelar» con el formulario abierto', () => {
    const onToggle = vi.fn()
    const cabecera = (abierto: boolean) => <HistorialHeader pills={[]} totalRounds={0} formAbierto={abierto} onToggleForm={onToggle} />
    const { rerender } = render(cabecera(false))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar ronda' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(cabecera(true))
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy()
  })
})
