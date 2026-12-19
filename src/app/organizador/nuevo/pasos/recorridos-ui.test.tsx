// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createInitialConfig } from '@/lib/draft/initial-config'
import type { TournamentConfig } from '@/lib/draft/types'
import type { CourseOption } from '../types'

// El selector de verdad busca en Supabase: acá un botón por ficha basta para elegir «por el buscador».
const elegirClubVisto = vi.hoisted(() => vi.fn())
vi.mock('@/components/CourseSelector', () => ({
  default: ({ onSelect, elegirClub }: { onSelect: (c: { id: string }) => void; elegirClub?: (ids: string[]) => boolean }) => (elegirClubVisto(elegirClub),
    <>
      <input aria-label="Buscar cancha" />
      {['br', 'nueva'].map((id) => <button key={id} type="button" onClick={() => onSelect({ id })}>{`buscar ${id}`}</button>)}
    </>
  ),
}))

import { PasoCancha } from './PasoCancha'

afterEach(cleanup)

// Rocas como está en la base: 2 canchas de 18 y las 6 combinaciones de Azul, Blanca y Roja (una con su ficha de damas).
const club = 'C.G. Rocas De Santo Domingo'
const f = (id: string, rec: string, genero = 'VARONES'): CourseOption => ({ id, nombre: `${club} - ${rec} (${genero})`, fuente: 'fedegolf', fedegolfClubId: 17 })
const ROCAS: CourseOption[] = [
  f('antigua', 'Antigua'), f('nueva', 'Nueva'), f('ab', 'Azul - Blanca'), f('ab-d', 'Azul - Blanca', 'DAMAS'), f('ar', 'Azul - Roja'),
  f('ba', 'Blanca - Azul'), f('br', 'Blanca - Roja'), f('ra', 'Roja - Azul'), f('rb', 'Roja - Blanca'),
]

const conCancha = (courseId: string, ronda: Record<string, unknown> = {}): TournamentConfig => {
  const base = createInitialConfig()
  return { ...base, rounds: [{ ...base.rounds[0], course_id: courseId, ...ronda }] } as TournamentConfig
}
const ultimaRonda = (applyChange: ReturnType<typeof vi.fn>) => applyChange.mock.calls.at(-1)![0].rounds[0]
const boton = (nombre: string | RegExp, grupo: string | RegExp) =>
  screen.getByRole('group', { name: grupo }).querySelectorAll('button').values().find((b) => (typeof nombre === 'string' ? b.textContent === nombre : nombre.test(b.textContent ?? '')))!

describe('paso «Cancha» con un club de varios recorridos', () => {
  it('la tarjeta es del club con «5 recorridos»; Antigua elegida, sin nueves', () => {
    render(<PasoCancha config={conCancha('antigua')} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    const tarjeta = screen.getByTestId('paso-cancha-club').textContent
    expect(tarjeta).toContain(club)
    expect(tarjeta).toContain('5 recorridos')
    expect(boton('Antigua', 'Cancha').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('group', { name: /Front 9/ })).toBeNull()
    expect(screen.getByText('El tee no va acá: sale de la categoría de cada jugador o del que le asignes al inscribirlo.')).toBeTruthy()
  })

  it('«Combinar» elige la primera combinación (Azul - Blanca)', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha('antigua')} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    fireEvent.click(boton('Combinar', 'Cancha'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ab' })
  })

  it('combinando: Front 9 y Back 9 con el recorrido; el mismo nueve no se puede de vuelta', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha('ab')} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    expect(boton('Combinar', 'Cancha').getAttribute('aria-pressed')).toBe('true')
    expect(boton('Azul', /^Front 9 · Out/ ).getAttribute('aria-pressed')).toBe('true')
    expect(boton('Blanca', /^Back 9 · In/ ).getAttribute('aria-pressed')).toBe('true')
    const azulDeVuelta = boton('Azul', /^Back 9 · In/ )
    expect(azulDeVuelta.getAttribute('aria-disabled')).toBe('true')
    // El porqué se ve en pantalla, y el botón lo anuncia.
    const porQue = screen.getByText('Azul ya es el Front 9: no se repite.')
    expect(azulDeVuelta.getAttribute('aria-describedby')).toBe(porQue.id)
    fireEvent.click(azulDeVuelta)
    expect(applyChange).not.toHaveBeenCalled()
    expect(screen.getByText('Azul, Blanca y Roja son nombres de recorrido, no de tee.')).toBeTruthy()
    // El tee lo dice una sola frase, la del paso (la misma con o sin combinar).
    expect(screen.getAllByText(/tee/).map((e) => e.textContent)).toEqual(['Azul, Blanca y Roja son nombres de recorrido, no de tee.', 'El tee no va acá: sale de la categoría de cada jugador o del que le asignes al inscribirlo.'])

    fireEvent.click(boton('Roja', /^Back 9 · In/ ))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ar' })
    // Front 9 Blanca con Back 9 Blanca no existe: queda la primera que sí (Blanca - Azul).
    fireEvent.click(boton('Blanca', /^Front 9 · Out/ ))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ba' })
  })

  it('la ficha de damas de una combinación se ve como esa combinación', () => {
    render(<PasoCancha config={conCancha('ab-d')} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    expect(boton('Azul', /^Front 9 · Out/ ).getAttribute('aria-pressed')).toBe('true')
  })

  it('9 hoyos combinando: un solo «Recorrido», sin «¿Qué nueve?», y siempre por el 1', () => {
    const applyChange = vi.fn()
    render(<PasoCancha config={conCancha('ab', { hole_count: 9, hoyo_inicio: 1 })} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    expect(screen.queryByText('¿Qué nueve?')).toBeNull()
    expect(screen.queryByRole('group', { name: /Back 9/ })).toBeNull()
    fireEvent.click(boton('Roja', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'rb', hoyo_inicio: 1 })
  })

  it('un club de un solo recorrido sigue con la tarjeta de siempre', () => {
    const leones: CourseOption = { id: 'l', nombre: 'C.G. Los Leones - Los Leones (VARONES)', ciudad: 'Las Condes', fuente: 'fedegolf', fedegolfClubId: 5 }
    render(<PasoCancha config={conCancha('l')} applyChange={vi.fn()} courses={[leones]} sugerida={false} />)
    expect(screen.getByTestId('paso-cancha-club').textContent).toContain('Las Condes')
    expect(screen.queryByRole('group', { name: 'Cancha' })).toBeNull()
  })
  it('9 hoyos por el 10 y elegir una combinación en el buscador: sale por el 1 (se juega el nueve que muestra la fila)', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('antigua', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    expect(screen.getByText('¿Qué nueve?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    fireEvent.click(screen.getByRole('button', { name: 'buscar br' }))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'br', hole_count: 9, hoyo_inicio: 1 })
  })

  it('9 hoyos por el 10 y elegir una cancha entera en el buscador: conserva el Back 9', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('antigua', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    fireEvent.click(screen.getByRole('button', { name: 'buscar nueva' }))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'nueva', hoyo_inicio: 10 })
  })

  it('un borrador que ya llega combinando a 9 hoyos por el 10 pasa a salir por el 1', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} />)
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ab', hoyo_inicio: 1 })
  })
  it('en «Editar torneo» un torneo combinando a 9 hoyos por el 10 queda por el 10 al abrir Cancha (no se toca solo)', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    expect(applyChange.mock.calls.some((c) => c[0]?.rounds?.[0]?.hoyo_inicio === 1)).toBe(false)
  })

  // Revisión Fable 11b (2ª vuelta), P1: a 9 hoyos por el 10 se juega el Back 9 de la ficha combinada, su vuelta.
  it('en «Editar torneo», combinando a 9 hoyos por el 10: «Recorrido» marca la vuelta, y elegir otro nueve deja la combinación cuya vuelta es ese, por el 10', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    expect(boton('Blanca', 'Recorrido').getAttribute('aria-pressed')).toBe('true')
    expect(boton('Azul', 'Recorrido').getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(boton('Roja', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ar', hole_count: 9, hoyo_inicio: 10 })
    // El nueve que hoy va de ida pasa a la vuelta: la primera combinación que lo juega de vuelta.
    fireEvent.click(boton('Azul', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ba', hole_count: 9, hoyo_inicio: 10 })
  })

  it('en «Editar torneo» con los hoyos fijos, a 9 hoyos por el 10 se puede elegir otro nueve y la salida sigue en el 10', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} edicion={{ hoyosFijos: <p>Back 9 · In</p>, tee: null }} />)
    expect(boton('Blanca', 'Recorrido').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(boton('Roja', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ar', hole_count: 9, hoyo_inicio: 10 })
  })

  it('por el 10, «Recorrido» ofrece los nueves que el club juega de vuelta (no los que solo van de ida)', () => {
    const applyChange = vi.fn()
    // Azul solo se juega de ida (Azul - Blanca, Azul - Roja): por el 10 no aparece.
    const soloDesdeAzul = ROCAS.filter((c) => ['ab', 'ar', 'br', 'rb'].includes(c.id))
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={soloDesdeAzul} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    const recorrido = screen.getByRole('group', { name: 'Recorrido' })
    expect(within(recorrido).getAllByRole('button').map((b) => b.textContent)).toEqual(['Blanca', 'Roja'])
    fireEvent.click(boton('Roja', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ar', hoyo_inicio: 10 })
  })

  it('por el 10, un nueve que solo se juega de vuelta (BA, RA, BR, RB: Azul) se ofrece y se elige', () => {
    const applyChange = vi.fn()
    const azulSoloDeVuelta = ROCAS.filter((c) => ['ba', 'ra', 'br', 'rb'].includes(c.id))
    const config = { ...conCancha('br', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={azulSoloDeVuelta} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    const recorrido = screen.getByRole('group', { name: 'Recorrido' })
    expect(within(recorrido).getAllByRole('button').map((b) => b.textContent)).toEqual(['Azul', 'Blanca', 'Roja'])
    expect(boton('Roja', 'Recorrido').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(boton('Azul', 'Recorrido'))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ba', hole_count: 9, hoyo_inicio: 10 })
  })

  it('a 18 hoyos, el Back 9 ofrece el nueve que solo se juega de vuelta (Blanca - Azul)', () => {
    const applyChange = vi.fn()
    const azulSoloDeVuelta = ROCAS.filter((c) => ['ba', 'ra', 'br', 'rb'].includes(c.id))
    render(<PasoCancha config={conCancha('br')} applyChange={applyChange} courses={azulSoloDeVuelta} sugerida={false} />)
    fireEvent.click(boton('Azul', /^Back 9 · In/))
    expect(ultimaRonda(applyChange)).toMatchObject({ course_id: 'ba' })
  })

  it('combinado a 9 hoyos por el 10, bajo «Recorrido» dice que se sale por el 10; por el 1 no lo dice', () => {
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={vi.fn()} courses={ROCAS} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    expect(screen.getByText('Se sale por el 10 (Back 9).')).toBeTruthy()
    cleanup()
    render(<PasoCancha config={conCancha('ab', { hole_count: 9, hoyo_inicio: 1 })} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    expect(screen.queryByText('Se sale por el 10 (Back 9).')).toBeNull()
  })

  it('tocar «9 hoyos» cuando ya está marcado no cambia nada (no pasa un 10 al 1)', () => {
    const applyChange = vi.fn()
    const config = { ...conCancha('ab', { hole_count: 9, hoyo_inicio: 10 }), format: 'scramble' } as TournamentConfig
    render(<PasoCancha config={config} applyChange={applyChange} courses={ROCAS} sugerida={false} edicion={{ hoyosFijos: null, tee: null }} />)
    applyChange.mockClear()
    fireEvent.click(boton('9 hoyos', 'Hoyos'))
    expect(applyChange).not.toHaveBeenCalled()
  })

  it('en crear, combinando a 9 hoyos por el 1, «Recorrido» sigue marcando la ida', () => {
    const config = conCancha('ab', { hole_count: 9, hoyo_inicio: 1 })
    render(<PasoCancha config={config} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    expect(boton('Azul', 'Recorrido').getAttribute('aria-pressed')).toBe('true')
    expect(boton('Blanca', 'Recorrido').getAttribute('aria-pressed')).toBe('false')
  })

  it('al salir del paso, la ficha con que quedó (con su hermana de damas) va primera a las recientes del selector', () => {
    localStorage.clear()
    const { unmount } = render(<PasoCancha config={conCancha('ab')} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    unmount()
    const recientes = JSON.parse(localStorage.getItem('golfers_recent_courses') ?? '[]')
    expect(recientes[0]).toMatchObject({ clubId: 17, varonesId: 'ab', damasId: 'ab-d' })
  })

  it('el atajo de club del selector solo si el paso ofrece todas sus fichas', () => {
    let predicado: ((ids: string[]) => boolean) | undefined
    elegirClubVisto.mockImplementation((p) => { predicado = p })
    render(<PasoCancha config={conCancha('')} applyChange={vi.fn()} courses={ROCAS} sugerida={false} />)
    expect(predicado!(['antigua', 'nueva', 'ab', 'ar', 'ba', 'br', 'ra', 'rb'])).toBe(true)
    // La búsqueda puede traer de un recorrido solo la ficha de damas: cae en el mismo recorrido, se ofrece.
    expect(predicado!(['antigua', 'ab-d'])).toBe(true)
    // Una ficha que el paso no ofrece (de otro catálogo, dada de baja): el club se abre con su lista.
    expect(predicado!(['antigua', 'nueva', 'ab', 'otra'])).toBe(false)
  })

  it('el atajo de club no aplica si una de sus fichas está dada de baja o es un recorrido hijo', () => {
    let predicado: ((ids: string[]) => boolean) | undefined
    elegirClubVisto.mockImplementation((p) => { predicado = p })
    const conBaja = ROCAS.map((c) => (c.id === 'nueva' ? { ...c, activa: false } : c.id === 'br' ? { ...c, esRecorridoHijo: true } : c))
    render(<PasoCancha config={conCancha('')} applyChange={vi.fn()} courses={conBaja} sugerida={false} />)
    expect(predicado!(['antigua', 'ab'])).toBe(true)
    expect(predicado!(['antigua', 'nueva'])).toBe(false)
    expect(predicado!(['antigua', 'br'])).toBe(false)
  })
  it('un nueve que FedeGolf no publica de vuelta también dice por qué', () => {
    const sinBa = ROCAS.filter((c) => c.id !== 'ba')
    render(<PasoCancha config={conCancha('br')} applyChange={vi.fn()} courses={sinBa} sugerida={false} />)
    expect(boton('Azul', /^Back 9 · In/ ).getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Blanca ya es el Front 9: no se repite. Azul no se juega después de Blanca en este club.')).toBeTruthy()
  })
})
