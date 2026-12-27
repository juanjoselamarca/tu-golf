/**
 * Tarjetas del chat de tAIger+ según DESIGN.md (QA Design 27-dic-2026): colores de resultado de la fuente única (§3),
 * superficie sin degradado ni sombra con borde (§13), sin emoji (§10) y errores en palabras.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GARMIN_COLORS } from '@/components/ScoreSymbol'
import { RoundMiniChart } from './RoundMiniChart'
import { ScoreProjectionCard } from './ScoreProjectionCard'
import { PlanAssignedCard, type AssignedPlan } from './PlanAssignedCard'

const plan: AssignedPlan = {
  plan_id: 'p1', pattern_id: 'x', pattern_name: 'espiral post-bogey', hypothesis: '', rule: 'Palo seguro',
  metric: 'spiral_rate', metric_name: 'espirales', target_value: 1, target_op: 'lte', duration_days: 21, baseline_value: null,
}
const proyeccion = {
  over: 12, absolute: 84, relativeLabel: '+12',
  distribution: { eagle: 0, birdie: 1, par: 6, bogey: 9, double: 2, triple: 0 },
}
const ronda = (scores: number[], pars: Array<number | null>) => ({
  course_name: 'Los Leones', played_at: '2026-12-20', total_gross: 30, scores, pars,
})

describe('RoundMiniChart', () => {
  it('pinta cada barra con el color de resultado de la tarjeta: birdie celeste, no verde; sin par, hueca', () => {
    const { container } = render(<RoundMiniChart summary={ronda([2, 3, 4, 5, 6, 7, 5], [4, 4, 4, 4, 4, 4, null])} />)
    expect([...container.querySelectorAll('rect')].map(r => r.getAttribute('fill'))).toEqual([
      GARMIN_COLORS.eagle, GARMIN_COLORS.birdie, 'var(--par)', GARMIN_COLORS.bogey,
      GARMIN_COLORS.double, GARMIN_COLORS.double, 'none',
    ])
  })

  it('la línea del par usa el color de texto del tema: blanca fija no se veía en claro', () => {
    const { container } = render(<RoundMiniChart summary={ronda([3], [4])} />)
    expect(container.querySelector('line')?.getAttribute('stroke')).toBe('var(--text)')
  })
})

describe('superficie de las tarjetas', () => {
  it.each([
    ['ronda', <RoundMiniChart key="r" summary={ronda([4], [4])} />],
    ['proyección', <ScoreProjectionCard key="s" projection={proyeccion} />],
    ['plan', <PlanAssignedCard key="p" plan={plan} />],
  ])('%s: borde sin sombra, sin degradado ni emoji', (_nombre, tarjeta) => {
    const { container } = render(tarjeta)
    const html = container.innerHTML
    expect(html).not.toMatch(/gradient|box-shadow/)
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    expect((container.firstElementChild as HTMLElement).style.background).toBe('var(--bg-surface)')
  })
})

describe('PlanAssignedCard — error al aceptar', () => {
  afterEach(() => vi.unstubAllGlobals())
  const aceptarCon = async (respuesta: () => Promise<Response>) => {
    vi.stubGlobal('fetch', vi.fn(respuesta))
    render(<PlanAssignedCard plan={plan} />)
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar plan' }))
    return (await screen.findByRole('alert')).textContent
  }

  it.each([
    ['500 sin cuerpo', () => Promise.resolve(new Response('x', { status: 500 }))],
    ['404 con código interno', () => Promise.resolve(Response.json({ error: 'plan_not_found' }, { status: 404 }))],
    ['sin señal', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s: lo dice en palabras', async (_caso, respuesta) => {
    expect(await aceptarCon(respuesta)).toBe('No se pudo registrar la aceptación')
  })

  it('demasiados intentos: conserva el texto del servidor', async () => {
    const texto = 'Demasiados intentos. Intenta más tarde.'
    expect(await aceptarCon(() => Promise.resolve(Response.json({ error: texto }, { status: 429 })))).toBe(texto)
  })
})
