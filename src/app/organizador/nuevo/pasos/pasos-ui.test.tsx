// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createInitialConfig } from '@/lib/draft/initial-config'
import type { TournamentConfig } from '@/lib/draft/types'

vi.mock('@/components/CourseSelector', () => ({ default: () => <input aria-label="Buscar cancha" /> }))

import { PasoCancha } from './PasoCancha'
import { PasoBasico } from './PasoBasico'
import { MatchPlaySection } from '../sections/MatchPlaySection'
import { DraftFooter } from '../DraftFooter'
import { DraftHeader } from '../DraftHeader'

afterEach(cleanup)

const LEONES = { id: 'c-leones', nombre: 'Los Leones', ciudad: 'Las Condes' }
const conCancha = (patch: Partial<TournamentConfig> = {}, ronda: Record<string, unknown> = {}): TournamentConfig => {
  const base = createInitialConfig()
  return { ...base, ...patch, rounds: [{ ...base.rounds[0], course_id: LEONES.id, ...ronda }] } as TournamentConfig
}

describe('paso «Cancha»', () => {
  it('muestra el club elegido con «sugerido» y 18 hoyos marcados', () => {
    render(<PasoCancha config={conCancha()} applyChange={vi.fn()} courses={[LEONES]} sugerida />)
    expect(screen.getByTestId('paso-cancha-club').textContent).toContain('Las Condes')
    expect(screen.getByText('sugerido')).toBeTruthy()
    expect(screen.getByRole('button', { name: '18 hoyos' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('¿Qué nueve?')).toBeNull()
  })

  it('9 hoyos en Stroke Play: el Back 9 no se puede elegir y dice por qué', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha({ format: 'stroke_play' }, { hole_count: 9 })} applyChange={applyChange} courses={[LEONES]} sugerida={false} />)
    // El porqué va en el botón mismo, sin remitir a un paso que todavía no se ve.
    const back = screen.getByRole('button', { name: 'Back 9 · In Solo Scramble y Foursome' })
    expect(back.getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByText(/paso 3/)).toBeNull()
    fireEvent.click(back)
    expect(applyChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('Por ahora el Back 9 se juega solo en Scramble y Foursome. Si eliges uno de esos formatos, vuelve y márcalo.')
  })

  it('el tee: no nombra una pestaña que no existe ni contradice «Uno por categoría»', () => {
    render(<PasoCancha config={conCancha()} applyChange={vi.fn()} courses={[LEONES]} sugerida={false} />)
    expect(screen.queryByText(/en Jugadores/)).toBeNull()
    expect(screen.getByText('El tee no va acá: sale de la categoría de cada jugador o del que le asignes al inscribirlo.')).toBeTruthy()
  })

  it('9 hoyos en Scramble: el Back 9 sale por el 10', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha({ format: 'scramble' }, { hole_count: 9 })} applyChange={applyChange} courses={[LEONES]} sugerida={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Back 9 · In' }))
    expect(applyChange.mock.calls[0][0].rounds[0]).toMatchObject({ hole_count: 9, hoyo_inicio: 10 })
  })

  it('«Cambiar» abre el buscador y «Cancelar» vuelve a la cancha que tenía, sin cambiarla', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha()} applyChange={applyChange} courses={[LEONES]} sugerida={false} />)
    fireEvent.click(screen.getByRole('button', { name: /Cambiar la cancha/ }))
    expect(screen.getByRole('textbox', { name: 'Buscar cancha' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByTestId('paso-cancha-club')).toBeTruthy()
    expect(applyChange).not.toHaveBeenCalled()
  })

  it('un borrador sin rondas muestra la lista de rondas con «+ Agregar ronda»', () => {
    const config = { ...createInitialConfig(), rounds: [] } as TournamentConfig
    render(<PasoCancha config={config} applyChange={vi.fn()} courses={[LEONES]} sugerida={false} />)
    expect(screen.getByRole('button', { name: /Agregar ronda/ })).toBeTruthy()
  })

  it('sin cancha, abre el buscador', () => {
    render(<PasoCancha config={conCancha({}, { course_id: null })} applyChange={vi.fn()} courses={[LEONES]} sugerida={false} />)
    expect(screen.getByRole('textbox', { name: 'Buscar cancha' })).toBeTruthy()
  })
})

describe('paso «Lo básico»', () => {
  it('primera salida: sin elegir muestra 08:00 «sugerido»; elegida se guarda en first_tee_time', () => {
    const applyChange = vi.fn()
    const { container } = render(<PasoBasico config={createInitialConfig()} applyChange={applyChange} />)
    const hora = container.querySelector<HTMLInputElement>('#t-primera-salida')!
    expect(hora.value).toBe('08:00')
    expect(screen.getByText('sugerido')).toBeTruthy()
    fireEvent.change(hora, { target: { value: '08:30' } })
    expect(applyChange).toHaveBeenCalledWith({ first_tee_time: '08:30' })
  })
})

describe('«¿Cómo se juega?» en Match Play', () => {
  it('«Dos equipos» arma la copa con dos equipos en un toque', () => {
    const applyChange = vi.fn()
    const config = { ...createInitialConfig(), format: 'match_play', match_play_config: { bracket_mode: 'single_elimination', extra_holes_on_tie: true } } as TournamentConfig
    render(<MatchPlaySection config={config} applyChange={applyChange} variante="juegan" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dos equipos' }))
    // El patch de la lista lleva solo lo nuevo: la «General» se queda como Equipo 1 y se suma el Equipo 2.
    const patch = applyChange.mock.calls.at(-1)![0].categories as Array<{ name?: string; _delete?: boolean }>
    expect(patch.some((c) => c._delete)).toBe(false)
    expect(patch.map((c) => c.name)).toContain('Equipo 2')
  })
})

describe('pie de cada paso', () => {
  const props = { onSiguiente: vi.fn(), onIrAPaso: vi.fn(), onCreate: vi.fn(async () => {}), onPreview: vi.fn() }
  it('en el paso 1 con algo pendiente dice «Siguiente» y ofrece copiar un torneo', () => {
    const onCopiar = vi.fn()
    render(<DraftFooter paso="basico" bloqueos={[{ code: 'name_required', field: 'name', message: 'Falta el nombre del torneo' }]} listo={false} {...props} copiar={{ texto: 'Otras formas de empezar', onCopiar }} />)
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Otras formas de empezar' }))
    expect(onCopiar).toHaveBeenCalled()
  })

  it('en el último paso, lo que falta en otro paso se nombra y lleva a él', () => {
    const onIrAPaso = vi.fn()
    render(<DraftFooter paso="como" bloqueos={[{ code: 'round_course_required', field: 'rounds[0].course_id', message: 'Falta cancha en la ronda 1' }]} listo={false} {...props} onIrAPaso={onIrAPaso} />)
    const falta = screen.getByText('Falta en Cancha:')
    fireEvent.click(falta)
    expect(onIrAPaso).toHaveBeenCalledWith('cancha', 'rounds[0].course_id')
    expect((screen.getByRole('button', { name: 'Crear torneo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sin nada pendiente, «Crear torneo» desde el paso 1 (repetir)', () => {
    render(<DraftFooter paso="basico" bloqueos={[]} listo {...props} />)
    expect((screen.getByRole('button', { name: 'Crear torneo' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('cabecera de «Nuevo torneo»', () => {
  const base = { draftId: 'd1', pendingCount: 0, collaborators: [] }

  it('en el paso 1 la flecha sale a Mis torneos; en los pasos 2 y 3 vuelve al anterior', () => {
    const { unmount } = render(<DraftHeader {...base} syncStatus="idle" />)
    expect(screen.getByRole('link', { name: 'Volver a Mis torneos' }).getAttribute('href')).toBe('/organizador')
    unmount()
    const onVolver = vi.fn()
    render(<DraftHeader {...base} syncStatus="idle" volverAlPaso={{ titulo: 'Cancha', onVolver }} />)
    expect(screen.queryByRole('link', { name: 'Volver a Mis torneos' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a Cancha' }))
    expect(onVolver).toHaveBeenCalled()
  })

  it('guardado al día no dice nada; sincronizando, sí', () => {
    const { unmount } = render(<DraftHeader {...base} syncStatus="saved" />)
    expect(screen.queryByText('Guardado')).toBeNull()
    unmount()
    render(<DraftHeader {...base} syncStatus="syncing" pendingCount={1} />)
    expect(screen.getByText(/Sincronizando/)).toBeTruthy()
  })
})
