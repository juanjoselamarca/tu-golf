import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MultiRoundControls } from './MultiRoundControls'

describe('MultiRoundControls — «Iniciar Ronda N» double tap', () => {
  it('opens the next round once even before `startingNextRound` reaches the button', () => {
    const onStartNextRound = vi.fn(() => new Promise<void>(() => {}))
    render(
      <MultiRoundControls
        totalRounds={2} activeRoundNum={1} players={[]} canStartNextRound startingNextRound={false}
        onSelectRound={() => {}} onStartNextRound={onStartNextRound}
      />,
    )
    const boton = screen.getByRole('button', { name: 'Iniciar Ronda 2' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(onStartNextRound).toHaveBeenCalledTimes(1)
  })
})
