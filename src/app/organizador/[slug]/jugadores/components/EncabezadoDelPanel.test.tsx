// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
const showInfo = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showInfo }) }))

import { EncabezadoDelPanel, TEXTO_SIN_LINK_EN_BORRADOR } from './EncabezadoDelPanel'

describe('EncabezadoDelPanel · compartir', () => {
  it('con algo que compartir: el ícono abre la hoja de compartir canónica (≥44 px)', () => {
    render(<EncabezadoDelPanel nombre="Ryder" cancha={null} status="in_progress" compartir={{ title: 'Ryder', text: 'Mira', url: 'https://x/torneo/r' }} />)
    const boton = screen.getByRole('button', { name: 'Compartir' })
    expect(boton.className).toMatch(/h-12/)
    expect(boton.className).toMatch(/w-12/)
    fireEvent.click(boton)
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
  it('en borrador el ícono sigue ahí y dice por qué todavía no hay link', () => {
    render(<EncabezadoDelPanel nombre="Ryder" cancha={null} status="draft" compartir={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir' }))
    expect(showInfo).toHaveBeenCalledWith(TEXTO_SIN_LINK_EN_BORRADOR, expect.any(String))
  })
})
