// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { StartModal } from './StartModal'
import { AvisoDelEvento, PantallaDelProblema } from './EventoNuevo'
import type { EventoNuevo } from '../evento-nuevo'

const PRIMERO = { id: 't-ryder', slug: 'lb-ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9 as const, hoyo_inicio: 1, formato_juego: 'match_play', format: null }

function renderModal(props: Partial<React.ComponentProps<typeof StartModal>> = {}) {
  const handlers = {
    onStartFromScratch: vi.fn(),
    onStartFromTemplate: vi.fn(),
    onDuplicateFromTournament: vi.fn(),
    onResumeDraft: vi.fn(),
    onEmpezarEvento: vi.fn(),
    onEmpezarJuntoAlPrimero: vi.fn(),
    onSalirDelEvento: vi.fn(),
  }
  render(<StartModal recentTournaments={[]} existingDrafts={[]} creating={false} errorMsg={null} {...handlers} {...props} />)
  return handlers
}

describe('StartModal: Evento de dos formatos', () => {
  it('fuera de un evento ofrece la opción; pide el nombre y no deja seguir sin él', () => {
    const h = renderModal()
    fireEvent.click(screen.getByTestId('nuevo-evento-dos-formatos'))
    const seguir = screen.getByTestId('nuevo-evento-empezar') as HTMLButtonElement
    expect(seguir.disabled).toBe(true)
    fireEvent.change(screen.getByTestId('nuevo-evento-nombre'), { target: { value: '  LB Open 2026 ' } })
    expect(seguir.disabled).toBe(false)
    fireEvent.click(seguir)
    expect(h.onEmpezarEvento).toHaveBeenCalledWith('LB Open 2026', undefined)
  })

  it('«Torneo 1»: ofrece usar uno suyo libre (los elige el servidor) y sigue con el torneo 2', () => {
    const libres = [{ id: 'a', name: 'LB Ryder', format: 'match_play', date_start: '2999-12-12', slug: 'lb-ryder' }]
    const h = renderModal({ libresParaEvento: libres })
    fireEvent.click(screen.getByTestId('nuevo-evento-dos-formatos'))
    fireEvent.change(screen.getByTestId('nuevo-evento-nombre'), { target: { value: 'LB Open 2026' } })
    const select = screen.getByTestId('nuevo-evento-primero-existente') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual(['', 'lb-ryder'])
    fireEvent.change(select, { target: { value: 'lb-ryder' } })
    const seguir = screen.getByTestId('nuevo-evento-empezar')
    expect(seguir.textContent).toBe('Seguir con el torneo 2')
    fireEvent.click(seguir)
    expect(h.onEmpezarEvento).toHaveBeenCalledWith('LB Open 2026', 'lb-ryder')
  })

  it('sin torneos suyos por jugar no muestra el selector', () => {
    renderModal()
    fireEvent.click(screen.getByTestId('nuevo-evento-dos-formatos'))
    expect(screen.queryByTestId('nuevo-evento-primero-existente')).toBeNull()
    expect(screen.getByTestId('nuevo-evento-empezar').textContent).toBe('Crear el torneo 1')
  })

  it('en el primero: el aviso «Torneo 1 de 2» con el nombre y la salida a un torneo suelto; sin la opción de evento', () => {
    const evento: EventoNuevo = { paso: 'primero', nombre: 'LB Open 2026' }
    const h = renderModal({ evento })
    expect(screen.getByText('Torneo 1 de 2')).toBeTruthy()
    expect(screen.getByText('LB Open 2026')).toBeTruthy()
    expect(screen.queryByTestId('nuevo-evento-dos-formatos')).toBeNull()
    expect(screen.queryByTestId('nuevo-evento-copiar-primero')).toBeNull()
    fireEvent.click(screen.getByText('Crear un torneo suelto'))
    expect(h.onSalirDelEvento).toHaveBeenCalled()
  })

  it('en el segundo: lo primero es «Misma cancha y fecha que el primero»; en blanco sigue disponible', () => {
    const evento: EventoNuevo = { paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }
    const h = renderModal({ evento })
    expect(screen.getByText('Torneo 2 de 2')).toBeTruthy()
    fireEvent.click(screen.getByTestId('nuevo-evento-copiar-primero'))
    expect(h.onEmpezarJuntoAlPrimero).toHaveBeenCalled()
    expect(screen.getByTestId('nuevo-evento-copiar-primero').textContent).toBe('Misma cancha y fecha que el primero')
    fireEvent.click(screen.getByText('Empezar en blanco'))
    expect(h.onStartFromScratch).toHaveBeenCalled()
  })

  it('dentro del evento no ofrece plantillas ni duplicar torneos viejos (confundían el segundo torneo)', () => {
    for (const evento of [{ paso: 'primero', nombre: 'LB Open 2026' }, { paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }] as EventoNuevo[]) {
      const { unmount } = render(<StartModal recentTournaments={[{ id: 't1', name: 'Viejo', format: 'stroke_play', date_start: '2026-11-01' } as never]}
        existingDrafts={[]} creating={false} errorMsg={null} evento={evento}
        onStartFromScratch={vi.fn()} onStartFromTemplate={vi.fn()} onDuplicateFromTournament={vi.fn()} onResumeDraft={vi.fn()} onEmpezarJuntoAlPrimero={vi.fn()} />)
      expect(screen.queryByText('Empezar con plantilla')).toBeNull()
      expect(screen.queryByText('Duplicar desde un torneo previo')).toBeNull()
      unmount()
    }
  })

  it('sin evento siguen las plantillas y duplicar', () => {
    render(<StartModal recentTournaments={[{ id: 't1', name: 'Viejo', format: 'stroke_play', date_start: '2026-11-01' } as never]}
      existingDrafts={[]} creating={false} errorMsg={null}
      onStartFromScratch={vi.fn()} onStartFromTemplate={vi.fn()} onDuplicateFromTournament={vi.fn()} onResumeDraft={vi.fn()} />)
    expect(screen.getByText('Empezar con plantilla')).toBeTruthy()
    expect(screen.getByText('Duplicar desde un torneo previo')).toBeTruthy()
    expect(screen.getByText('+ Empezar desde cero')).toBeTruthy()
  })
})

describe('StartModal: segundo torneo', () => {
  it('el aviso dice qué hoyos juega el primero', () => {
    renderModal({ evento: { paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO } })
    expect(screen.getByTestId('nuevo-evento-aviso').textContent).toContain('«Ryder» (Hoyos 1-9)')
  })

  it('«Creando...» va en el botón que se tocó', () => {
    const evento: EventoNuevo = { paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }
    const { rerender } = render(<StartModal recentTournaments={[]} existingDrafts={[]} creating={false} errorMsg={null} evento={evento}
      onStartFromScratch={vi.fn()} onStartFromTemplate={vi.fn()} onDuplicateFromTournament={vi.fn()} onResumeDraft={vi.fn()} onEmpezarJuntoAlPrimero={vi.fn()} />)
    fireEvent.click(screen.getByText('Empezar en blanco'))
    rerender(<StartModal recentTournaments={[]} existingDrafts={[]} creating errorMsg={null} evento={evento}
      onStartFromScratch={vi.fn()} onStartFromTemplate={vi.fn()} onDuplicateFromTournament={vi.fn()} onResumeDraft={vi.fn()} onEmpezarJuntoAlPrimero={vi.fn()} />)
    expect(screen.getByTestId('nuevo-evento-copiar-primero').textContent).toBe('Misma cancha y fecha que el primero')
    expect(screen.getByText('Creando...')).toBeTruthy()
  })
})

describe('PantallaDelProblema', () => {
  it('sin lectura: reintentar a la misma URL o crear suelto', () => {
    render(<PantallaDelProblema problema={{ tipo: 'no_se_pudo_leer', nombre: 'LB Open 2026' }} reintentar="/organizador/nuevo?evento=LB&eventoCon=ryder" />)
    expect(screen.getByText('No pudimos cargar el primer torneo')).toBeTruthy()
    expect(screen.getByText('Volver a intentar').getAttribute('href')).toBe('/organizador/nuevo?evento=LB&eventoCon=ryder')
    expect(screen.getByText('Crear un torneo suelto').getAttribute('href')).toBe('/organizador/nuevo')
  })

  it('el primero ya está en otro evento: nombra ese evento, muestra su portada primero y después el panel', () => {
    render(<PantallaDelProblema problema={{ tipo: 'ya_en_otro_evento', nombre: 'LB Open 2026', primero: PRIMERO, otroEvento: { slug: 'lb-open-x', nombre: 'LB Open' } }} reintentar="/x" />)
    expect(screen.getByText('«Ryder» ya está en «LB Open»')).toBeTruthy()
    expect(screen.getByText('Ver la portada').getAttribute('href')).toBe('/evento/lb-open-x?portada=1')
    expect(screen.getByText('Ir al panel del primero').getAttribute('href')).toBe('/organizador/lb-ryder/jugadores?paso=preparar')
    expect(screen.queryByText('Volver a intentar')).toBeNull()
  })

  it('ya armado (volvió atrás): el panel del evento y la portada, sin ofrecer crear otro', () => {
    render(<PantallaDelProblema problema={{ tipo: 'ya_armado', nombre: 'LB Open 2026', portadaSlug: 'lb-open', segundoSlug: 'lb-ph' }} reintentar="/x" />)
    expect(screen.getByText('Ver la portada').getAttribute('href')).toBe('/evento/lb-open?portada=1')
    expect(screen.getByText('Ir al panel del evento').getAttribute('href')).toBe('/organizador/evento/lb-open')
    expect(screen.queryByText('Crear un torneo suelto')).toBeNull()
  })
})

describe('PantallaDelProblema con un borrador recordado', () => {
  it('«Crear este torneo suelto» saca ese borrador del evento y lo abre suelto', () => {
    window.localStorage.setItem('golfers:evento-del-borrador:d9', JSON.stringify({ nombre: 'LB Open 2026', eventoCon: 'lb-ryder' }))
    render(<PantallaDelProblema problema={{ tipo: 'no_encontrado', nombre: 'LB Open 2026' }} reintentar="/x" draftId="d9" />)
    const link = screen.getByText('Crear este torneo suelto')
    expect(link.getAttribute('href')).toBe('/organizador/nuevo?draft=d9')
    fireEvent.click(link)
    expect(window.localStorage.getItem('golfers:evento-del-borrador:d9')).toBeNull()
  })

  it('si solo falló la lectura, no saca el borrador del evento', () => {
    render(<PantallaDelProblema problema={{ tipo: 'no_se_pudo_leer', nombre: 'LB Open 2026' }} reintentar="/x" draftId="d9" />)
    expect(screen.queryByText('Crear este torneo suelto')).toBeNull()
    expect(screen.getByText('Crear un torneo suelto').getAttribute('href')).toBe('/organizador/nuevo')
  })
})

describe('AvisoDelEvento en el editor', () => {
  it('con borrador ofrece crear este torneo suelto', () => {
    const onSalir = vi.fn()
    render(<AvisoDelEvento evento={{ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }} onSalir={onSalir} conBorrador />)
    fireEvent.click(screen.getByText('Crear este torneo suelto'))
    expect(onSalir).toHaveBeenCalled()
  })
})
