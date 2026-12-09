/**
 * RoundCard — wiring del menú "..." a los callbacks de acción.
 * Regresión del reporte "los botones no hacen nada": confirma que abrir el
 * menú y tocar Excluir / Eliminar→confirmar dispara los handlers.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RoundCard } from '../RoundCard'
import type { HistoricalRound } from '../../lib/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const round: HistoricalRound = {
  id: 'r1', course_name: 'Los Leones', course_id: null, tee_color: null,
  played_at: '2026-06-01', scores: [4, 4, 4, 4, 4, 4, 4, 4, 4],
  total_gross: 36, holes_played: 9, notes: null, privacy: 'private',
  created_at: '2026-06-01', excluded_from_handicap: false,
}

function setup() {
  const onToggleExcluded = vi.fn()
  const onDeleteRound = vi.fn()
  const onStartEdit = vi.fn()
  render(
    <RoundCard
      round={round} isExpanded={false} isEditing={false} isLast
      deleting={false} savingEdit={false}
      onToggleExpand={vi.fn()} onStartEdit={onStartEdit} onCancelEdit={vi.fn()} onSaveEdit={vi.fn()}
      onToggleExcluded={onToggleExcluded} onDeleteRound={onDeleteRound}
    />,
  )
  return { onToggleExcluded, onDeleteRound, onStartEdit }
}

describe('RoundCard — menú de acciones', () => {
  it('abre el menú al tocar "..."', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    expect(screen.getByTestId('historial-menu-toggle-excluded')).toBeTruthy()
    expect(screen.getByTestId('historial-menu-eliminar')).toBeTruthy()
  })

  it('Excluir del índice → llama onToggleExcluded', async () => {
    const user = userEvent.setup()
    const { onToggleExcluded } = setup()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    await user.click(screen.getByTestId('historial-menu-toggle-excluded'))
    expect(onToggleExcluded).toHaveBeenCalledTimes(1)
  })

  it('Eliminar → confirmar → llama onDeleteRound', async () => {
    const user = userEvent.setup()
    const { onDeleteRound } = setup()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    await user.click(screen.getByTestId('historial-menu-eliminar'))
    await user.click(screen.getByTestId('historial-confirm-delete-confirm'))
    expect(onDeleteRound).toHaveBeenCalledTimes(1)
  })

  // Bug inbox 7ef9ebdb: "Editar" del menú no hacía nada salvo que la tarjeta ya
  // estuviera expandida. Editar debe disparar onStartEdit aunque isExpanded=false.
  it('Editar → llama onStartEdit sin necesidad de expandir antes', async () => {
    const user = userEvent.setup()
    const { onStartEdit } = setup()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    await user.click(screen.getByTestId('historial-menu-editar'))
    expect(onStartEdit).toHaveBeenCalledTimes(1)
  })

  // Guard estructural del fix de stacking: el menú se renderiza vía portal en
  // document.body (fuera de la tarjeta con transform + overflow:hidden), no como
  // descendiente del RoundCard. Si alguien revierte el portal, esto falla.
  it('el menú se renderiza en un portal a document.body (fuera de la card)', async () => {
    const user = userEvent.setup()
    const { container } = renderCard()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    const menuItem = screen.getByTestId('historial-menu-editar')
    // El ítem existe en el documento…
    expect(menuItem).toBeTruthy()
    // …pero NO como descendiente del árbol del RoundCard.
    expect(container.contains(menuItem)).toBe(false)
  })

  // El ConfirmDeleteSheet (position:fixed inset:0) también debe portalearse:
  // dentro de .card-animate su inset:0 mapea a la card, no al viewport → salía
  // como tira en vez de bottom-sheet full-screen desde una card colapsada.
  it('el sheet de confirmación se renderiza en un portal (fuera de la card)', async () => {
    const user = userEvent.setup()
    const { container } = renderCard()
    await user.click(screen.getByLabelText('Opciones de la tarjeta'))
    await user.click(screen.getByTestId('historial-menu-eliminar'))
    const sheet = screen.getByTestId('historial-confirm-delete-sheet')
    expect(sheet).toBeTruthy()
    expect(container.contains(sheet)).toBe(false)
  })
})

function renderCard() {
  return render(
    <RoundCard
      round={round} isExpanded={false} isEditing={false} isLast
      deleting={false} savingEdit={false}
      onToggleExpand={vi.fn()} onStartEdit={vi.fn()} onCancelEdit={vi.fn()} onSaveEdit={vi.fn()}
      onToggleExcluded={vi.fn()} onDeleteRound={vi.fn()}
    />,
  )
}

describe('RoundCard — nombre de la cancha', () => {
  it('no se trunca en una línea: con badge de formato a 390px "Prince of Wales" quedaba como "Princ…" (auditoría 23-oct-2026)', () => {
    render(
      <RoundCard
        round={{ ...round, course_name: 'Prince of Wales', formato_juego: 'stableford' } as HistoricalRound}
        isExpanded={false} isEditing={false} isLast deleting={false} savingEdit={false}
        onToggleExpand={vi.fn()} onStartEdit={vi.fn()} onCancelEdit={vi.fn()} onSaveEdit={vi.fn()}
        onToggleExcluded={vi.fn()} onDeleteRound={vi.fn()}
      />,
    )
    const nombre = screen.getByText('Prince of Wales')
    // El badge baja de línea cuando el nombre no cabe (flex-wrap), en vez de recortar el nombre.
    expect(nombre.parentElement?.style.flexWrap).toBe('wrap')
    expect(nombre.style.whiteSpace).not.toBe('nowrap')
    expect(nombre.style.webkitLineClamp || nombre.style.getPropertyValue('-webkit-line-clamp')).toBe('2')
  })
})

describe('RoundCard — Timba libre en el historial', () => {
  const montar = (formato_juego: string, modo_juego: string) => render(
    <RoundCard
      round={{ ...round, formato_juego, modo_juego }} isExpanded={false} isEditing={false} isLast
      deleting={false} savingEdit={false}
      onToggleExpand={vi.fn()} onStartEdit={vi.fn()} onCancelEdit={vi.fn()} onSaveEdit={vi.fn()}
      onToggleExcluded={vi.fn()} onDeleteRound={vi.fn()}
    />,
  )

  it('Timba en neto: dice el juego, sin el chip NETO (la tarjeta son sus golpes, no un neto)', () => {
    montar('personalizado', 'neto')
    expect(screen.getByText('Timba libre Neto')).toBeTruthy()
    expect(screen.queryByText('NETO')).toBeNull()
  })

  it('stroke play en neto sigue con su chip NETO', () => {
    montar('best_ball', 'neto')
    expect(screen.getByText('NETO')).toBeTruthy()
  })
})

describe('RoundCard — vs par de la tarjeta', () => {
  const montar = (extra: Partial<HistoricalRound>) => render(
    <RoundCard
      round={{ ...round, ...extra }} isExpanded={false} isEditing={false} isLast
      deleting={false} savingEdit={false}
      onToggleExpand={vi.fn()} onStartEdit={vi.fn()} onCancelEdit={vi.fn()} onSaveEdit={vi.fn()}
      onToggleExcluded={vi.fn()} onDeleteRound={vi.fn()}
    />,
  )
  const nueve = [5, 4, 4, 5, 4, 4, 5, 4, 5] // 40
  const pares9 = { '1': 4, '2': 4, '3': 3, '4': 5, '5': 4, '6': 4, '7': 3, '8': 4, '9': 5 } // 36

  it('sin par_per_hole, 9 hoyos: compara contra par 36 (cambio visible: antes 4 × hoyos)', () => {
    montar({ scores: nueve, total_gross: 40, holes_played: 9, par_per_hole: null })
    expect(screen.getByText('+4')).toBeTruthy()
  })

  it('sin par_per_hole, 18 hoyos: compara contra par 72', () => {
    const dieciocho = [...nueve, ...nueve] // 80
    montar({ scores: dieciocho, total_gross: 80, holes_played: 18, par_per_hole: null })
    expect(screen.getByText('+8')).toBeTruthy()
  })

  it('con par_per_hole real usa los pares de la tarjeta, no 36', () => {
    const pares = { ...pares9, '4': 4, '9': 4 } // 34
    montar({ scores: nueve, total_gross: 40, holes_played: 9, par_per_hole: pares })
    expect(screen.getByText('+6')).toBeTruthy()
  })

  it('9 hoyos con par_per_hole de 18: compara solo contra los pares jugados', () => {
    const pares18 = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [String(i + 1), pares9[String((i % 9) + 1) as keyof typeof pares9]]))
    montar({ scores: nueve, total_gross: 40, holes_played: 9, par_per_hole: pares18 })
    expect(screen.getByText('+4')).toBeTruthy()
  })

  it('scores null con pares válidos: no revienta y no muestra vs par', () => {
    montar({ scores: null as unknown as HistoricalRound['scores'], total_gross: 40, holes_played: 9, par_per_hole: pares9 })
    expect(screen.getByText('40')).toBeTruthy()
    expect(screen.queryByText(/^[+-]\d+$|^E$/)).toBeNull()
  })

  it('con pares, el gross sale de total_gross (no de la suma de scores)', () => {
    // total_gross 41 aunque los scores sumen 40: manda total_gross − par jugado (36).
    montar({ scores: nueve, total_gross: 41, holes_played: 9, par_per_hole: pares9 })
    expect(screen.getByText('+5')).toBeTruthy()
  })

  it('pares de 9 en una ronda de 18: no cubren los hoyos jugados → par estándar 72', () => {
    montar({ scores: [...nueve, ...nueve], total_gross: 80, holes_played: 18, par_per_hole: pares9 })
    expect(screen.getByText('+8')).toBeTruthy()
  })

  it('par_per_hole incompleto (con huecos) no inventa par 4: cae al par estándar', () => {
    montar({ scores: nueve, total_gross: 40, holes_played: 9, par_per_hole: { '1': 5, '3': 5 } })
    expect(screen.getByText('+4')).toBeTruthy()
  })
})
