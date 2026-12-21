// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { TournamentActionsBar } from './TournamentActionsBar'
import { SITE_URL } from '@/lib/site-url'
import { VAR_AVISOS_SOBRE_BARRA } from '@/hooks/useToast'

// LB Open (02-dic): con la portada del «Torneo dos formatos» ya compartible, «Compartir link» de la barra copiaba
// el link de inscripción de UN torneo; el WhatsApp de la tarjeta ya mandaba la portada. Ahora ambos dicen lo mismo.
const props = {
  tournamentStatus: 'open', slug: 'lb-ryder', tournamentName: 'Ryder', playersCount: 4, starting: false,
  preparandoInicio: false, closing: false, opening: false, allRoundsClosed: false,
  onStart: vi.fn(), onOpenInscriptions: vi.fn(), onClose: vi.fn(), onReopen: vi.fn(),
}

describe('TournamentActionsBar · Compartir link', () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  beforeEach(() => {
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  it('con portada compartible copia el link del evento', async () => {
    render(<TournamentActionsBar {...props} portada={{ slug: 'lb-open', nombre: 'LB Open' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${SITE_URL}/evento/lb-open`))
  })

  it('sin portada copia el link de inscripción del torneo', async () => {
    render(<TournamentActionsBar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${SITE_URL}/torneo/lb-ryder/unirse`))
  })

  it('sin portapapeles ofrece el link del evento para copiarlo a mano', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null)
    render(<TournamentActionsBar {...props} portada={{ slug: 'lb-open', nombre: 'LB Open' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartir link' }))
    await waitFor(() => expect(prompt).toHaveBeenCalledWith('Copia el link del evento:', `${SITE_URL}/evento/lb-open`))
    prompt.mockRestore()
  })
})

// LB-32 (qa-design 5-dic, 390 px): «Iniciar torneo (6 jugadores)» se partía en dos líneas y, en juego, «Hoja de
// salida» y «Ver scoring» quedaban centrados con anchos distintos.
describe('TournamentActionsBar · barra a 390 px (LB-32)', () => {
  it('el botón dice «Revisar e iniciar», sin un número que no dice qué cuenta (07-dic)', () => {
    render(<TournamentActionsBar {...props} playersCount={6} />)
    const boton = screen.getByRole('button', { name: 'Revisar e iniciar' })
    expect(boton.textContent).toBe('Revisar e iniciar')
    expect(boton.style.background).toBe('var(--brand)')
    expect(parseInt(boton.style.minHeight)).toBeGreaterThanOrEqual(44)
  })

  it('sin aprobados no se ve como el paso que sigue (07-dic: «Iniciar · 0» dorado y activo)', () => {
    render(<TournamentActionsBar {...props} playersCount={0} />)
    const boton = screen.getByRole('button', { name: 'Revisar e iniciar' })
    expect(boton.style.background).toBe('transparent')
  })

  it('con «Confirmar los N sugeridos» en pantalla pasa a secundario: un solo dorado (pantalla 6)', () => {
    render(<TournamentActionsBar {...props} playersCount={6} iniciarSecundario />)
    const boton = screen.getByRole('button', { name: 'Revisar e iniciar' })
    expect(boton.style.background).toBe('transparent')
    expect(boton.dataset.sinJugadores).toBeUndefined()
  })

  it('en borrador con dos dígitos el botón de iniciar no se parte: no se achica y la secundaria cede el ancho', () => {
    render(<TournamentActionsBar {...props} tournamentStatus="draft" playersCount={48} />)
    const iniciar = screen.getByRole('button', { name: 'Revisar e iniciar' })
    expect(iniciar.style.whiteSpace).toBe('nowrap')
    expect(iniciar.style.flexShrink).toBe('0')
    expect(screen.getByRole('button', { name: 'Abrir inscripciones' }).style.flexShrink).toBe('1')
  })

  it('preparando: el nombre es el texto visible', () => {
    render(<TournamentActionsBar {...props} preparandoInicio />)
    expect(screen.getByRole('button', { name: 'Preparando...' })).toBeTruthy()
  })

  it('en juego: «Hoja de salida» y «Ver scoring» comparten la fila con el mismo ancho y 48 px de alto', () => {
    render(<TournamentActionsBar {...props} tournamentStatus="in_progress" />)
    const salida = screen.getByRole('button', { name: 'Hoja de salida' })
    const scoring = screen.getByRole('button', { name: 'Ver scoring' })
    expect(salida.parentElement).toBe(scoring.parentElement)
    expect(salida.parentElement?.style.width).toBe('100%')
    for (const b of [salida, scoring]) {
      // Misma base 0 y mismo crecimiento = mismo ancho, sea cual sea el texto.
      expect(b.style.flexGrow).toBe('1')
      expect(b.style.flexBasis).toBe('0%')
      expect(parseInt(b.style.minHeight)).toBeGreaterThanOrEqual(44)
    }
    expect(screen.queryByRole('button', { name: 'Cerrar torneo' })).toBeNull()
  })
})

describe('TournamentActionsBar · avisos sobre la barra (A6)', () => {
  it('publica su alto para que los avisos no la tapen, y lo retira al desmontar', () => {
    const { unmount } = render(<TournamentActionsBar {...props} />)
    expect(document.documentElement.style.getPropertyValue(VAR_AVISOS_SOBRE_BARRA)).toMatch(/^\d+px$/)
    unmount()
    expect(document.documentElement.style.getPropertyValue(VAR_AVISOS_SOBRE_BARRA)).toBe('')
  })
})

describe('TournamentActionsBar · Cerrar y Reabrir legibles en los dos temas', () => {
  // Simulación LB Open 08-dic: #fca5a5 fijo sobre el fondo claro (1,44:1) no se leía. Los tokens de error cambian con el tema.
  it('«Cerrar torneo» y «Reabrir torneo» usan los tokens --error-*, sin colores fijos', () => {
    const { rerender } = render(<TournamentActionsBar {...props} tournamentStatus="in_progress" allRoundsClosed />)
    const cerrar = screen.getByRole('button', { name: 'Cerrar torneo' })
    rerender(<TournamentActionsBar {...props} tournamentStatus="closed" />)
    const reabrir = screen.getByRole('button', { name: 'Reabrir torneo' })
    for (const b of [cerrar, reabrir]) {
      const estilo = b.getAttribute('style') ?? ''
      expect(estilo).toContain('var(--error-fg)')
      expect(estilo).toContain('var(--error-bg)')
      expect(estilo).not.toMatch(/fca5a5|rgba\(220/)
    }
  })
})

describe('TournamentActionsBar · torneo de un evento', () => {
  it('con inscripciones abiertas, la acción es «Agregar jugador» (inscribe el comité), no «Compartir link»', () => {
    const onAgregarJugador = vi.fn()
    render(<TournamentActionsBar {...props} onAgregarJugador={onAgregarJugador} />)
    expect(screen.queryByRole('button', { name: 'Compartir link' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar jugador' }))
    expect(onAgregarJugador).toHaveBeenCalled()
  })

  it('en borrador sigue «Abrir inscripciones»', () => {
    render(<TournamentActionsBar {...props} tournamentStatus="draft" onAgregarJugador={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Abrir inscripciones' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Agregar jugador' })).toBeNull()
  })
})
