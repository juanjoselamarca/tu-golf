// @vitest-environment jsdom
// «Editar torneo» (reporte de Juanjo 10-dic: «no permite editar el torneo realmente»). Lo estructural (formato,
// hoyos, modalidad) se bloquea con el mismo predicado que el resto del panel; un scramble en juego anota en
// ronda_equipos (no en hole_scores), así que `has_scores` llega en false y manda el estado (revisión Fable de #934).
// PR 11b: la pantalla usa los tres pasos de crear (Lo básico · Cancha · Cómo se juega); cada caso va al paso donde vive.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const push = vi.fn()
let puedeNeto = true
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => puedeNeto }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
// El selector de verdad busca en Supabase: acá un botón por ficha de la lista basta para elegir «por el buscador».
vi.mock('@/components/CourseSelector', () => ({
  default: ({ onSelect }: { onSelect: (c: { id: string }) => void }) => (
    <>
      <input aria-label="Buscar cancha" />
      {['c2'].map((id) => <button key={id} type="button" onClick={() => onSelect({ id })}>{`buscar ${id}`}</button>)}
    </>
  ),
}))

import EditTorneoForm from './EditTorneoForm'
import type { TorneoParaEditar } from './hooks/useEditarTorneo'
import { ERROR_ENLACE_DE_PORTADA } from './hooks/useEditarTorneo'
import { MOTIVO_FIJO_POR_TARJETAS, MOTIVO_PRIMERA_SALIDA_FIJA } from '@/golf/torneo/edicion-del-torneo'
import { ANCLA_HCP_DE_JUEGO } from '@/golf/torneo/entrada-del-evento'

const fetchMock = vi.fn()
const responde = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body })
const enviado = (i = 0) => JSON.parse((fetchMock.mock.calls[i][1] as { body: string }).body) as Record<string, unknown>

const torneo = (status: string, has_scores = false, over: Partial<TorneoParaEditar> = {}): TorneoParaEditar => ({
  id: 't1', name: 'Padre-Hijo', slug: 'padre-hijo', format: 'scramble', modo_juego: 'neto', hcp_pct: 100, hole_count: 9,
  hoyo_inicio: null, date_start: '2026-12-10', date_end: '2026-12-10', total_rounds: 1, fecha_ronda_2: null,
  tees_etiqueta: 'por jugador', cover_image_url: null, first_tee_time: null,
  courses: { id: 'c1', nombre: 'La Dehesa' }, has_scores, status, categorias: [], grupos: [], inscritos: 0, ...over,
}) as TorneoParaEditar
const copa = (status: string) => torneo(status, false, {
  name: 'Ryder', format: 'match_play', categorias: [{ id: 'k2', name: 'Senior' }, { id: 'k1', name: 'Junior' }],
})
const boton = (label: string) => screen.queryByRole('button', { name: label }) as HTMLButtonElement | null
const enviar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
const irA = (paso: 'basico' | 'cancha' | 'como') => fireEvent.click(screen.getByTestId(`paso-${paso}`))
/** Un formato que no es el por defecto se ve como tarjeta; «Cambiar formato» abre la lista (igual que en crear). */
const elegirFormato = (nombre: string) => {
  const cambiar = screen.queryByRole('button', { name: 'Cambiar formato' })
  if (cambiar) fireEvent.click(cambiar)
  fireEvent.click(screen.getByRole('radio', { name: nombre }))
}
const nombre = (valor: string) => fireEvent.change(screen.getByLabelText('Nombre del torneo'), { target: { value: valor } })

beforeEach(() => {
  push.mockClear(); fetchMock.mockReset(); puedeNeto = true
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { window.location.hash = '' })

describe('EditTorneoForm — los tres pasos de crear', () => {
  it('abre en «Lo básico», con la barra de pasos de la edición', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    expect(screen.getByRole('tablist', { name: 'Pasos para editar el torneo' })).toBeTruthy()
    expect((screen.getByLabelText('Nombre del torneo') as HTMLInputElement).value).toBe('Padre-Hijo')
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-12-10')
    irA('cancha')
    // La tarjeta del paso nombra el club con su nombre oficial (`clubOficial`), como en crear.
    expect(screen.getByText('C.G. La Dehesa')).toBeTruthy()
    irA('como')
    expect(screen.getByText('Formato')).toBeTruthy()
  })

  it('los tres pasos son pestañas tocables con su nombre (acceso libre: editar no es lineal)', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Lo básico', 'Cancha', 'Cómo se juega'])
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(screen.queryByText(/Paso 1 de 3/)).toBeNull()
    // La activa en oro con subrayado de 2 px; las otras en secundario. Cada una ≥ 44 px.
    expect(tabs[0].getAttribute('style')).toMatch(/color: var\(--brand-on-bg\)/)
    expect(tabs[0].getAttribute('style')).toMatch(/border-bottom: 2px solid var\(--brand-on-bg\)/)
    expect(tabs[1].getAttribute('style')).toMatch(/color: var\(--text-2\)/)
    for (const t of tabs) expect(t.getAttribute('style')).toMatch(/min-height: 44px/)
    fireEvent.click(screen.getByRole('tab', { name: 'Cómo se juega' }))
    expect(screen.getByRole('tab', { name: 'Cómo se juega' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Formato')).toBeTruthy()
    // Flechas: la pestaña siguiente / anterior (patrón de pestañas WAI-ARIA).
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Cómo se juega' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Cancha' }).getAttribute('aria-selected')).toBe('true')
  })

  it('un paso con error lleva un punto de error en su pestaña, y se va al corregirlo', async () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    nombre('  ')
    irA('como')
    enviar()
    expect(await screen.findByText('El nombre es obligatorio.')).toBeTruthy()
    irA('cancha')
    expect(screen.getByRole('tab', { name: 'Lo básico, con un error' })).toBeTruthy()
    expect(screen.getByTestId('paso-basico-error')).toBeTruthy()
    expect(screen.queryByTestId('paso-cancha-error')).toBeNull()
    irA('basico')
    nombre('Padre-Hijo 2')
    expect(screen.queryByTestId('paso-basico-error')).toBeNull()
  })

  it('las pestañas van a 14 px fijos (Secundario de DESIGN.md §4: 15 px no existe en la escala)', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    for (const t of screen.getAllByRole('tab')) expect(t.style.fontSize).toBe('14px')
  })

  it('cada pestaña controla su panel (id y aria-controls) y el paso activo va en un tabpanel con aria-labelledby', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    const pestanas = screen.getAllByRole('tab')
    expect(pestanas).toHaveLength(3)
    for (const t of pestanas) {
      const panel = document.getElementById(t.getAttribute('aria-controls') ?? '')
      expect(t.id).toBeTruthy()
      expect(panel?.getAttribute('role')).toBe('tabpanel')
      expect(panel?.getAttribute('aria-labelledby')).toBe(t.id)
      expect(panel?.hidden).toBe(t.getAttribute('aria-selected') !== 'true')
    }
    const activo = screen.getByRole('tabpanel')
    expect(activo.getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { selected: true }).id)
    expect(activo.contains(screen.getByLabelText('Nombre del torneo'))).toBe(true)
    // El primer capítulo del paso va directo en el panel: la regla de crear le quita el filete bajo las pestañas.
    fireEvent.click(screen.getByRole('tab', { name: 'Cómo se juega' }))
    expect(screen.getByRole('tabpanel').firstElementChild?.tagName).toBe('SECTION')
    expect(document.querySelector('style')?.textContent).toMatch(/\.draft-editor-form > \[role="tabpanel"\] > section:first-child/)
  })

  it('los campos llevan el estilo de crear (borde 3:1 y foco visible en oro): draft-editor-page / draft-editor-form', () => {
    const { container } = render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    const campo = screen.getByLabelText('Nombre del torneo')
    expect(campo.closest('.draft-editor-form')).toBeTruthy()
    expect(campo.closest('.draft-editor-page')).toBeTruthy()
    expect(container.querySelector('style')?.textContent).toMatch(/\.draft-editor-form [^{]*:focus/)
  })

  it('guardar con un error en otro paso lleva al paso del error (nombre vacío desde «Cómo se juega»)', async () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    nombre('  ')
    irA('como')
    enviar()
    expect(await screen.findByText('El nombre es obligatorio.')).toBeTruthy()
    expect(screen.getByLabelText('Nombre del torneo')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
    // Corregirlo borra el error.
    nombre('Padre-Hijo 2')
    expect(screen.queryByText('El nombre es obligatorio.')).toBeNull()
  })

  it('el ancla del hándicap de juego (fila del panel) abre «Cómo se juega»', () => {
    window.location.hash = `#${ANCLA_HCP_DE_JUEGO}`
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stroke_play', hole_count: 18 })} courses={[]} />)
    expect(screen.getByRole('group', { name: 'Hándicap de juego' })).toBeTruthy()
    expect(document.getElementById(ANCLA_HCP_DE_JUEGO)).toBeTruthy()
  })

  it('la portada se edita al final de «Cómo se juega» y viaja', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    irA('como')
    fireEvent.change(screen.getByLabelText(/Portada/), { target: { value: 'https://x.cl/foto.jpg' } })
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ coverImageUrl: 'https://x.cl/foto.jpg' })
  })

  it('un enlace que la ficha no pintaría no se guarda: avisa bajo el campo', async () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    irA('como')
    const campo = screen.getByLabelText(/Portada/)
    fireEvent.change(campo, { target: { value: 'www.club.cl/afiche.jpg' } })
    enviar()
    expect(await screen.findByText(ERROR_ENLACE_DE_PORTADA)).toBeTruthy()
    expect(campo.getAttribute('aria-invalid')).toBe('true')
    expect(fetchMock).not.toHaveBeenCalled()
    // Corregirlo borra el aviso.
    fireEvent.change(campo, { target: { value: 'https://club.cl/afiche.jpg' } })
    expect(screen.queryByText(ERROR_ENLACE_DE_PORTADA)).toBeNull()
  })
})

describe('EditTorneoForm — primera salida (PR 11b)', () => {
  it('sin empezar: se cambia y viaja; sin tocarla viaja la guardada (null = la de la app)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    responde(200, { ok: true, teesSinEquivalente: 0 })
    const { unmount } = render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(enviado(0)).toMatchObject({ firstTeeTime: null })
    unmount()
    render(<EditTorneoForm tournament={torneo('open', false, { first_tee_time: '08:30' })} courses={[]} />)
    const hora = screen.getByLabelText('Primera salida') as HTMLInputElement
    expect(hora.value).toBe('08:30')
    fireEvent.change(hora, { target: { value: '09:30' } })
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(enviado(1)).toMatchObject({ firstTeeTime: '09:30' })
  })

  it('con inscritos: cambiarla abre la hoja y no guarda hasta confirmar', async () => {
    render(<EditTorneoForm tournament={torneo('open', false, { inscritos: 12, first_tee_time: '08:30' })} courses={[]} />)
    fireEvent.change(screen.getByLabelText('Primera salida'), { target: { value: '09:30' } })
    enviar()
    expect(await screen.findByRole('heading', { name: '¿Cambiar la primera salida?' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salir a las 09:30' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['con salidas armadas', [{ ronda_libre_id: null }], 'Las salidas ya están armadas: la hora se cambia en Grupos.'],
    ['sin poder leer los grupos', null, 'No pudimos revisar las salidas armadas: recarga la página para cambiarla.'],
  ] as const)('abierto %s: fija con su motivo y no viaja', async (_c, grupos, motivo) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('open', false, { first_tee_time: '08:30', grupos: grupos as TorneoParaEditar['grupos'] })} courses={[]} />)
    expect(screen.queryByLabelText('Primera salida')).toBeNull()
    expect(screen.getByText('08:30')).toBeTruthy()
    expect(screen.getByText(motivo)).toBeTruthy()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('firstTeeTime')
  })

  it.each(['in_progress', 'closed'])('torneo "%s": fija con su motivo y no viaja', async (status) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo(status, false, { first_tee_time: '08:30' })} courses={[]} />)
    expect(screen.queryByLabelText('Primera salida')).toBeNull()
    expect(screen.getByText('08:30')).toBeTruthy()
    expect(screen.getByText(MOTIVO_PRIMERA_SALIDA_FIJA)).toBeTruthy()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('firstTeeTime')
  })
})

describe('EditTorneoForm — formato', () => {
  it('copa match play: no ofrece Stroke Play ni Stableford; formato fijo con su motivo', () => {
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    irA('como')
    expect(screen.queryByRole('radio', { name: 'Stroke Play' })).toBeNull()
    expect(screen.queryByText('Stableford')).toBeNull()
    expect(screen.getByText('Match Play')).toBeTruthy()
    expect(screen.getByText('En match play el formato queda fijo: los equipos y los matches dependen de él.')).toBeTruthy()
  })

  it('con llave (bracket_mode): el formato queda fijo con el motivo de la llave, aunque format diga otro', () => {
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stroke_play', hole_count: 18, bracket_mode: 'single_elimination' })} courses={[]} />)
    irA('como')
    expect(screen.queryByRole('radio', { name: 'Stableford' })).toBeNull()
    expect(screen.getByText('Este torneo se juega con llave: el formato queda en match play.')).toBeTruthy()
  })

  it('scramble: formato fijo con su motivo', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    irA('como')
    expect(screen.queryByText('Stroke Play')).toBeNull()
    expect(screen.getByText('Scramble')).toBeTruthy()
    expect(screen.getByText('En un torneo por equipos el formato queda fijo: las parejas dependen de él.')).toBeTruthy()
  })

  it('stroke play en borrador: se cambia a Stableford (solo esos dos), con el actual marcado', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stroke_play' })} courses={[]} />)
    irA('como')
    expect(screen.queryByRole('button', { name: 'Cambiar formato' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Stroke Play' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Stroke Play', 'Stableford'])
    fireEvent.click(screen.getByRole('radio', { name: 'Stableford' }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ format: 'stableford', candados: { estructuraBloqueada: false, canchaBloqueada: false } })
  })

  it.each(['in_progress', 'open', 'closed'])('torneo "%s": formato, hoyos y modalidad fijos, con el motivo', (status) => {
    render(<EditTorneoForm tournament={torneo(status, false, { format: 'stroke_play' })} courses={[]} />)
    irA('cancha')
    expect(boton('Front 9 · Out')).toBeNull()
    expect(screen.getByText(status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.')).toBeTruthy()
    irA('como')
    expect(screen.queryByRole('radio', { name: 'Stableford' })).toBeNull()
    expect(boton('Gross')).toBeNull()
    expect(screen.getByText(status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.')).toBeTruthy()
  })

  it('abierto: «vuelve a borrador» lleva a la acción real (Cierre); en juego no hay esa salida', () => {
    const { unmount } = render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    irA('como')
    const enlaces = screen.getAllByRole('link', { name: 'Volver a borrador (en Cierre)' })
    expect(enlaces.length).toBeGreaterThan(0)
    expect(enlaces[0].getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=cierre')
    unmount()
    render(<EditTorneoForm tournament={torneo('in_progress')} courses={[]} />)
    irA('como')
    expect(screen.queryByRole('link', { name: 'Volver a borrador (en Cierre)' })).toBeNull()
  })
})

describe('EditTorneoForm — modalidad y equipos (decisión de Juanjo 10-dic)', () => {
  it('borrador: se cambia Neto → Gross y viaja al guardar', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    irA('como')
    expect(boton('Neto')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(boton('Gross')!)
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ modo: 'gross' })
  })

  it('sin plan Pro: Neto bloqueado en un formato que lo exige, con el motivo (como en crear)', () => {
    puedeNeto = false
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stableford', modo_juego: 'gross' })} courses={[]} />)
    irA('como')
    expect(boton('Neto, requiere plan Pro')!.getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText(/El modo Neto de este formato es del plan Pro/)).toBeTruthy()
  })

  it('sin plan Pro: el neto que el torneo ya tenía se conserva (no se le quita por el plan)', () => {
    puedeNeto = false
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stableford', modo_juego: 'neto' })} courses={[]} />)
    irA('como')
    expect(boton('Neto')!.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText(/El modo Neto de este formato es del plan Pro/)).toBeNull()
  })

  it('abierto: modalidad fija con el porqué', () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    irA('como')
    expect(screen.getByText(/Con la inscripción abierta queda fija/)).toBeTruthy()
  })

  it('copa en borrador: se renombran los equipos y viajan', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    irA('como')
    fireEvent.change(screen.getByLabelText('Nombre del equipo 1'), { target: { value: 'Juniors' } })
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().equipos).toEqual([{ id: 'k2', name: 'Senior' }, { id: 'k1', name: 'Juniors' }])
  })

  it('copa: dos equipos con el mismo nombre no se guardan (desde otro paso, lleva a «Cómo se juega»)', async () => {
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    irA('como')
    fireEvent.change(screen.getByLabelText('Nombre del equipo 1'), { target: { value: 'senior' } })
    irA('basico')
    enviar()
    expect(await screen.findByText('Los dos equipos no pueden llamarse igual.')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('copa abierta: equipos fijos, sin campos', () => {
    render(<EditTorneoForm tournament={copa('open')} courses={[]} />)
    irA('como')
    expect(screen.queryByLabelText('Nombre del equipo 1')).toBeNull()
    expect(screen.getByText('Junior')).toBeTruthy()
  })
})

describe('EditTorneoForm — hoyos (salida por el 10 del Padre-Hijo)', () => {
  it('scramble en borrador: elegir «Back 9 · In» guarda 9 hoyos por el 10', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    irA('cancha')
    fireEvent.click(boton('Back 9 · In')!)
    expect(boton('Back 9 · In')!.getAttribute('aria-pressed')).toBe('true')
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ holeCount: 9, hoyoInicio: 10, format: 'scramble' })
  })

  it('lo guardado se marca: 9 por el 10 es «Back 9 · In»', () => {
    render(<EditTorneoForm tournament={torneo('draft', false, { hoyo_inicio: 10 })} courses={[]} />)
    irA('cancha')
    expect(boton('Back 9 · In')!.getAttribute('aria-pressed')).toBe('true')
    expect(boton('Front 9 · Out')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('iniciado: se muestra «Back 9 · In» fijo', () => {
    render(<EditTorneoForm tournament={torneo('in_progress', false, { hoyo_inicio: 10 })} courses={[]} />)
    irA('cancha')
    expect(boton('Back 9 · In')).toBeNull()
    expect(screen.getByText('Back 9 · In')).toBeTruthy()
  })

  it('match play: no ofrece salir por el 10', () => {
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    irA('cancha')
    expect(boton('Back 9 · In')?.getAttribute('aria-disabled') ?? 'true').toBe('true')
  })
})

describe('EditTorneoForm — cancha', () => {
  it('en juego: la cancha es una fila fija con el nombre completo, sin buscador', () => {
    render(<EditTorneoForm tournament={torneo('in_progress')} courses={[]} />)
    irA('cancha')
    expect(screen.queryByLabelText('Buscar cancha')).toBeNull()
    expect(boton('Cambiar la cancha (La Dehesa)')).toBeNull()
    expect(screen.getByText('La Dehesa')).toBeTruthy()
    expect(screen.getByText('La cancha ya no se puede cambiar: el torneo empezó.')).toBeTruthy()
  })

  it('editable: la tarjeta lleva el nombre completo (aunque la ficha ya no esté en el catálogo) y se puede cambiar', () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    irA('cancha')
    expect(screen.getByText('C.G. La Dehesa')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    expect(screen.getByLabelText('Buscar cancha')).toBeTruthy()
  })

  it('Enter en «Buscar cancha» u otro campo no guarda el torneo (sin <form>, como crear)', async () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    const nombreInput = screen.getByLabelText('Nombre del torneo')
    expect(nombreInput.closest('form')).toBeNull()
    fireEvent.keyDown(nombreInput, { key: 'Enter', code: 'Enter' })
    irA('cancha')
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    const buscar = screen.getByLabelText('Buscar cancha')
    expect(buscar.closest('form')).toBeNull()
    fireEvent.keyDown(buscar, { key: 'Enter', code: 'Enter' })
    await new Promise((r) => setTimeout(r, 50))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Guardar cambios' }).getAttribute('type')).toBe('button')
  })

  it('en juego: lo fijo viaja como candado (el servidor no lo escribe)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('in_progress')} courses={[]} />)
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().candados).toEqual({ estructuraBloqueada: true, canchaBloqueada: true })
  })

  it('tees sin equivalente en la cancha del torneo: se queda y avisa cuántos, con el enlace a Inscritos', async () => {
    responde(200, { ok: true, teesSinEquivalente: 3 })
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    enviar()
    expect(await screen.findByText(/Vuelve a elegir el tee de 3 jugadores en Inscritos/)).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Ir a Inscritos' }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=inscritos')
  })

  it('falla tras remapear los tees: el error y el aviso de tees van juntos', async () => {
    responde(500, { error: 'rechazado', message: 'No se guardó. Revisa tu señal e intenta de nuevo.', teesSinEquivalente: 2 })
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    enviar()
    const alerta = await screen.findByRole('alert')
    expect(alerta.textContent).toMatch(/No se guardó/)
    expect(alerta.textContent).toMatch(/Vuelve a elegir el tee de 2 jugadores/)
    expect(alerta.querySelector('a')?.getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=inscritos')
  })

  it('429 sin mensaje: texto propio, nunca «rate_limited»', async () => {
    responde(429, { error: 'rate_limited' })
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    enviar()
    const alerta = await screen.findByRole('alert')
    expect(alerta.textContent).toMatch(/Espera unos minutos/)
    expect(alerta.textContent).not.toMatch(/rate_limited/)
  })
})

describe('EditTorneoForm — guardar y volver', () => {
  it('no manda tee ni «hándicap WHS»: ya no se pisan desde acá', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    expect(screen.queryByText(/hándicap WHS/i)).toBeNull()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/torneos/padre-hijo/edicion')
    const body = enviado()
    expect(body).not.toHaveProperty('tees')
    expect(body).not.toHaveProperty('useHandicap')
    expect(body).toMatchObject({ name: 'Padre-Hijo', dateStart: '2026-12-10', courseId: 'c1' })
  })

  it('al guardar vuelve a Preparar; «← Preparar» y Cancelar llevan ahí', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    for (const name of ['Preparar', 'Cancelar']) {
      expect(screen.getByRole('link', { name: new RegExp(name) }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=preparar')
    }
    enviar()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/organizador/padre-hijo/jugadores?paso=preparar'))
  })

  it('el torneo cambió de estado en otra pestaña: el error del servidor se muestra y no se sale', async () => {
    responde(409, { error: 'cambio-de-estado', message: 'El torneo cambió de estado, recarga la página.' })
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    enviar()
    expect(await screen.findByText('El torneo cambió de estado, recarga la página.')).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
  })

  it('varias rondas: nota de que las otras no se mueven, y la fecha no pasa a la ronda 2', async () => {
    render(<EditTorneoForm tournament={torneo('open', false, { total_rounds: 3, fecha_ronda_2: '2026-12-11', date_end: '2026-12-12' })} courses={[]} />)
    expect(screen.getByText('Las fechas de las otras rondas no se mueven.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-12' } })
    irA('como')
    enviar()
    expect(await screen.findByText('La fecha no puede quedar después de la ronda 2.')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('una ronda: sin la nota de rondas', () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    expect(screen.queryByText('Las fechas de las otras rondas no se mueven.')).toBeNull()
  })

  it('el tee dice cómo se asigna (tournaments.tees) y lleva a Inscritos', () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    irA('cancha')
    expect(screen.getByRole('link', { name: 'Por jugador, en Inscritos' }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=inscritos')
  })

  it('un color global se muestra tal cual (también con la cancha fija)', () => {
    render(<EditTorneoForm tournament={torneo('in_progress', false, { tees_etiqueta: 'Azul' })} courses={[]} />)
    irA('cancha')
    expect(screen.getByRole('link', { name: 'Azul, en Inscritos' })).toBeTruthy()
  })
})

describe('EditTorneoForm — hándicap de juego (PR 2b: se cambia antes de iniciar)', () => {
  const stroke = (status: string, over: Partial<TorneoParaEditar> = {}) => torneo(status, false, { format: 'stroke_play', hole_count: 18, ...over })
  const grupoHcp = () => screen.queryByRole('group', { name: 'Hándicap de juego' })
  const render3 = (t: TorneoParaEditar) => { const r = render(<EditTorneoForm tournament={t} courses={[]} />); irA('como'); return r }

  it.each(['draft', 'open'])('neto "%s": las seis opciones, el guardado marcado y el 100 «sugerido»; elegir 85 lo envía', async (status) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke(status))
    expect(grupoHcp()).toBeTruthy()
    const cien = screen.getByRole('button', { name: '100 %, sugerido' })
    expect(cien.getAttribute('aria-pressed')).toBe('true')
    for (const p of [95, 90, 85, 80, 75]) expect(boton(`${p} %`)).toBeTruthy()
    fireEvent.click(boton('85 %')!)
    expect(boton('85 %')!.getAttribute('aria-pressed')).toBe('true')
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ hcpPct: 85 })
  })

  it('sin tocarlo viaja el mismo (el envío es idempotente: reescribe lo que ya estaba)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke('open', { hcp_pct: 90 }))
    expect(boton('90 %')!.getAttribute('aria-pressed')).toBe('true')
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).toMatchObject({ hcpPct: 90 })
  })

  it('respuesta perdida (el servidor sí guardó el 85) y reintento al 100: el PATCH lleva el 100', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke('open', { hcp_pct: 100 }))
    fireEvent.click(screen.getByRole('button', { name: /^85 %/ }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(boton('Guardar cambios')!.disabled).toBe(false))
    // El cliente no sabe que el 85 quedó escrito: vuelve al 100 (lo que cree guardado) y guarda.
    fireEvent.click(screen.getByRole('button', { name: /^100 %/ }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(enviado(0)).toMatchObject({ hcpPct: 85 })
    expect(enviado(1)).toMatchObject({ hcpPct: 100 })
  })

  it('guardado a medias (rechazado tras escribir la fila): el siguiente guardado vuelve a llevar el %', async () => {
    responde(500, { error: 'rechazado', message: 'No se guardó. Revisa tu señal e intenta de nuevo.', teesSinEquivalente: 1 })
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke('open', { hcp_pct: 100 }))
    fireEvent.click(screen.getByRole('button', { name: /^85 %/ }))
    enviar()
    await screen.findByRole('alert')
    // La fila quedó en 85 aunque la respuesta fue un error: volver al 100 tiene que viajar.
    fireEvent.click(screen.getByRole('button', { name: /^100 %/ }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(enviado(1)).toMatchObject({ hcpPct: 100 })
  })

  it('gross: no se ofrece; en borrador, pasar a neto lo muestra con el % GUARDADO (gross no lo pisó)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke('draft', { modo_juego: 'gross', hcp_pct: 85 }))
    expect(grupoHcp()).toBeNull()
    fireEvent.click(boton('Neto')!)
    expect(boton('85 %')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(boton('75 %')!)
    // Vuelve a gross: el control se va y el % elegido no viaja.
    fireEvent.click(boton('Gross')!)
    expect(grupoHcp()).toBeNull()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('hcpPct')
  })

  it('scramble neto: no se ofrece (el equipo tiene su propia asignación)', () => {
    render3(torneo('draft'))
    expect(grupoHcp()).toBeNull()
    expect(screen.queryByText('Hándicap de juego')).toBeNull()
  })

  it.each(['in_progress', 'closed'])('torneo "%s": fijo (el motivo lo dice la Modalidad, una vez), sin opciones, y no viaja', async (status) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke(status, { hcp_pct: 85 }))
    expect(grupoHcp()).toBeNull()
    expect(screen.getByText('85 % del HCP')).toBeTruthy()
    expect(screen.getAllByText('Ya no se puede cambiar: el torneo empezó.')).toHaveLength(1)
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('hcpPct')
  })

  it('borrador con una tarjeta ya armada (inicio abortado o vuelto a borrador): todo lo heredado fijo, un solo motivo, nada viaja', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render3(stroke('draft', { hcp_pct: 100, grupos: [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }] }))
    expect(grupoHcp()).toBeNull()
    expect(screen.getByText('100 % del HCP'))
    // El motivo, una sola vez (arriba); ninguna fila dice «empezó» en falso.
    expect(screen.getAllByText(MOTIVO_FIJO_POR_TARJETAS)).toHaveLength(1)
    expect(screen.queryByText(/empezó/)).toBeNull()
    for (const t of ['Formato', 'Hándicap']) expect(screen.getByText(t)).toBeTruthy()
    expect(boton('Gross')).toBeNull()
    // Cancha y hoyos quedan como filas fijas (sin control para elegir).
    irA('cancha')
    expect(screen.queryByLabelText('Buscar cancha')).toBeNull()
    expect(boton('18 hoyos')).toBeNull()
    // «Cancha» es también el nombre del paso en la barra: la fila es la segunda.
    expect(screen.getAllByText('Cancha')).toHaveLength(2)
    expect(screen.getByText('Hoyos')).toBeTruthy()
    expect(screen.getAllByText(MOTIVO_FIJO_POR_TARJETAS)).toHaveLength(1)
    expect(screen.queryByText(/empezó/)).toBeNull()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('hcpPct')
    expect(enviado()).toMatchObject({ candados: { estructuraBloqueada: true, canchaBloqueada: true } })
  })

  it('abierto con una tarjeta ya armada: no ofrece «volver a borrador» (no destraba nada)', () => {
    render3(stroke('open', { grupos: [{ ronda_libre_id: 'r1' }] }))
    expect(screen.getAllByText(MOTIVO_FIJO_POR_TARJETAS)).toHaveLength(1)
    expect(screen.queryByText(/Volver a borrador/)).toBeNull()
  })

  it('sin poder leer los grupos: fijo (no se arriesga)', () => {
    render3(stroke('open', { grupos: null }))
    expect(grupoHcp()).toBeNull()
    expect(screen.getByText(/Recarga la página/)).toBeTruthy()
  })

  it('con golpes en borrador: fijo (las tarjetas ya puntuaron con ese %)', () => {
    render3(torneo('draft', true, { format: 'stroke_play', hole_count: 18 }))
    expect(grupoHcp()).toBeNull()
    expect(screen.getByText('Hándicap de juego')).toBeTruthy()
    expect(screen.getByText('100 % del HCP')).toBeTruthy()
  })
})


// Pantalla 13 (diseño v4): con inscritos, un cambio que los afecta abre la hoja antes de guardar. Qué cambio afecta
// lo decide `hojaDeCambios` (sus tests cubren cada campo); acá, que la pantalla la respeta.
describe('EditTorneoForm — hoja de cambios con inscritos', () => {
  const stroke = (over: Partial<TorneoParaEditar> = {}) => torneo('draft', false, { format: 'stroke_play', ...over })
  const cambiarFecha = () => { irA('basico'); fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-19' } }) }
  const cambiarNombre = (v: string) => { irA('basico'); nombre(v) }

  it('sin inscritos: guarda directo, sin hoja', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 0 })} courses={[]} />)
    cambiarFecha(); enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('hoja-de-cambios')).toBeNull()
  })

  it('con inscritos y solo el nombre cambiado: guarda directo', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarNombre('Otro nombre'); enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('con inscritos, cada campo que los afecta abre la hoja y no guarda hasta confirmar', async () => {
    const casos: Array<[string, () => void]> = [
      ['¿Cambiar la fecha?', cambiarFecha],
      ['¿Cambiar la primera salida?', () => fireEvent.change(screen.getByLabelText('Primera salida'), { target: { value: '09:30' } })],
      ['¿Cambiar a Stableford?', () => { irA('como'); elegirFormato('Stableford') }],
      ['¿Cambiar a Gross?', () => { irA('como'); fireEvent.click(boton('Gross')!) }],
      ['¿Cambiar al 85 %?', () => { irA('como'); fireEvent.click(screen.getByRole('button', { name: /^85 %/ })) }],
      ['¿Cambiar a 18 hoyos?', () => { irA('cancha'); fireEvent.click(boton('18 hoyos')!) }],
    ]
    for (const [titulo, cambiar] of casos) {
      const { unmount } = render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
      cambiar(); enviar()
      expect(await screen.findByRole('heading', { name: titulo })).toBeTruthy()
      expect(fetchMock).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('cancelar cierra la hoja sin guardar', async () => {
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByTestId('hoja-de-cambios')).toBeNull())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('confirmar con «Avisar» guarda, se queda y deja el aviso por WhatsApp con el cambio', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12, grupos: [{ ronda_libre_id: null }] })} courses={[]} />)
    irA('cancha'); fireEvent.click(boton('18 hoyos')!); enviar()
    expect(await screen.findByText('Hay 12 inscritos y 1 salida armada.')).toBeTruthy()
    // Lo que cambia en texto pleno; lo que se mantiene, en secundario.
    expect(screen.getByText('Los 12 HCP se recalculan para 18 hoyos').closest('li')!.getAttribute('style')).toMatch(/color: var\(--text\)/)
    expect(screen.getByText('Las salidas no cambian').closest('li')!.getAttribute('style')).toMatch(/color: var\(--text-2\)/)
    expect(screen.getByRole('switch', { name: 'Avisar a los 12 por WhatsApp' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a 18' }))
    const wa = await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain('Cambio en Padre-Hijo: se juega a 18 hoyos.')
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain('/torneo/padre-hijo')
    expect(enviado().holeCount).toBe(18)
    expect(push).not.toHaveBeenCalled()
  })

  it('confirmar sin «Avisar» guarda y vuelve a Preparar', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('switch', { name: 'Avisar a los 12 por WhatsApp' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar la fecha' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/organizador/padre-hijo/jugadores?paso=preparar'))
  })

  it('con inscritos que no se pudieron contar (null): la hoja se abre igual y lo dice', async () => {
    render(<EditTorneoForm tournament={stroke({ inscritos: null })} courses={[]} />)
    cambiarFecha(); enviar()
    expect(await screen.findByText('No pudimos contar los inscritos.')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Avisar a los inscritos por WhatsApp' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cambiar la cancha (de la lista real) abre la hoja con la cancha nueva, y viaja su id', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    const canchas = [{ id: 'c1', nombre: 'La Dehesa', ciudad: 'Santiago' }, { id: 'c2', nombre: 'Club de Golf Valle Escondido', ciudad: 'Santiago' }]
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={canchas} />)
    irA('cancha')
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    fireEvent.click(screen.getByRole('button', { name: 'buscar c2' }))
    enviar()
    expect(await screen.findByRole('heading', { name: '¿Cambiar la cancha?' })).toBeTruthy()
    expect(screen.getByText('Los 12 HCP se recalculan para la nueva cancha')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar la cancha' }))
    const wa = await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain('se juega en C.G. Valle Escondido.')
    expect(enviado().courseId).toBe('c2')
  })

  it('combinado a 9 hoyos por el 10: cambiar el nueve avisa por WhatsApp el nueve que se juega, con el club oficial', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    const club = 'C.G. Rocas De Santo Domingo'
    const f = (id: string, rec: string) => ({ id, nombre: `${club} - ${rec} (VARONES)`, fuente: 'fedegolf', fedegolfClubId: 17 })
    const rocas = [f('ab', 'Azul - Blanca'), f('ar', 'Azul - Roja'), f('ba', 'Blanca - Azul'), f('br', 'Blanca - Roja'), f('ra', 'Roja - Azul'), f('rb', 'Roja - Blanca')]
    render(<EditTorneoForm tournament={torneo('draft', false, { hoyo_inicio: 10, inscritos: 12, courses: { id: 'ab', nombre: rocas[0].nombre } })} courses={rocas} />)
    irA('cancha')
    fireEvent.click(within(screen.getByRole('group', { name: 'Recorrido' })).getByRole('button', { name: 'Azul' }))
    enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar la cancha' }))
    const wa = await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain(`se juega en ${club} (Azul)`)
    expect(enviado().courseId).toBe('ba')
  })

  it('9 hoyos, salir por el 10: es otro nueve, la hoja lo nombra y recalcula los HCP', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={torneo('draft', false, { inscritos: 12 })} courses={[]} />)
    irA('cancha'); fireEvent.click(boton('Back 9 · In')!); enviar()
    expect(await screen.findByRole('heading', { name: '¿Cambiar al Back 9 · In?' })).toBeTruthy()
    expect(screen.getByText('Los 12 HCP se recalculan para el Back 9 · In')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar el nueve' }))
    const wa = await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain('se juega el Back 9 · In (se sale por el 10).')
    expect(enviado()).toMatchObject({ holeCount: 9, hoyoInicio: 10 })
  })

  it('tras guardar con aviso y sin tocar nada: WhatsApp en oro, «Volver al torneo» y sin «Guardar cambios»', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar la fecha' }))
    await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(screen.getByRole('status').textContent).toBe('Cambios guardados.')
    expect(boton('Guardar cambios')).toBeNull()
    expect(screen.getByRole('link', { name: 'Volver al torneo' }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=preparar')
    // Vuelve a editar: «Guardar cambios» reaparece; volver a como estaba lo esconde otra vez.
    nombre('Otro nombre')
    expect(boton('Guardar cambios')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Avisar por WhatsApp' })).toBeTruthy()
    nombre('Padre-Hijo')
    expect(boton('Guardar cambios')).toBeNull()
  })

  it('guardar otra vez tras un guardado: compara contra lo último guardado (no reabre la hoja por lo ya avisado)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar la fecha' }))
    await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    nombre('Otro nombre'); enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('hoja-de-cambios')).toBeNull()
    expect(enviado(1)).toMatchObject({ name: 'Otro nombre', dateStart: '2026-12-19' })
  })

  it('100 → 85 → 100 sin salir: el segundo guardado manda el 100 (lo guardado ya es 85)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12, hcp_pct: 100 })} courses={[]} />)
    irA('como')
    fireEvent.click(screen.getByRole('button', { name: /^85 %/ })); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar al 85 %' }))
    await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    expect(enviado(0).hcpPct).toBe(85)
    fireEvent.click(screen.getByRole('button', { name: /^100 %/ })); enviar()
    expect(await screen.findByRole('heading', { name: '¿Cambiar al 100 %?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar al 100 %' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(enviado(1).hcpPct).toBe(100)
  })

  it('dos guardados, el segundo sin aviso: no deja a la vista el WhatsApp del primero', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    responde(200, { ok: true, teesSinEquivalente: 2 })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar la fecha' }))
    await screen.findByRole('link', { name: 'Avisar por WhatsApp' })
    // Segundo cambio que afecta, guardado con el switch apagado (se queda por el aviso de tees).
    irA('como'); fireEvent.click(boton('Gross')!); enviar()
    fireEvent.click(await screen.findByRole('switch', { name: 'Avisar a los 12 por WhatsApp' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a Gross' }))
    expect(await screen.findByText(/Vuelve a elegir el tee de 2 jugadores/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Avisar por WhatsApp' })).toBeNull()
    expect(enviado(1)).not.toHaveProperty('hcpPct')
  })

  it('editando otra vez tras guardar: «Cambios guardados» se va; si el segundo guardado falla, no conviven los dos mensajes', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    responde(500, { error: 'rechazado', message: 'No se guardó. Revisa tu señal e intenta de nuevo.' })
    render(<EditTorneoForm tournament={stroke({ inscritos: 12 })} courses={[]} />)
    cambiarFecha(); enviar()
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar la fecha' }))
    expect((await screen.findByRole('status')).textContent).toBe('Cambios guardados.')
    nombre('Otro nombre')
    expect(screen.queryByRole('status')).toBeNull()
    enviar()
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se guardó/)
    expect(screen.queryByText('Cambios guardados.')).toBeNull()
  })

  it('gross: el cuerpo sale sin hcpPct', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke({ modo_juego: 'gross', hcp_pct: 85 })} courses={[]} />)
    cambiarNombre('Otro nombre'); enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(enviado()).not.toHaveProperty('hcpPct')
  })

  it.each([
    ['abierto', torneo('open', false, { format: 'stroke_play' })],
    ['en juego', torneo('in_progress', false, { format: 'stroke_play' })],
    ['borrador con golpes', torneo('draft', true, { format: 'stroke_play' })],
    ['borrador con tarjetas', torneo('draft', false, { format: 'stroke_play', grupos: [{ ronda_libre_id: 'r1' }] })],
  ])('estructura bloqueada (%s): formato y modalidad son filas fijas, sin opciones', (_caso, t) => {
    render(<EditTorneoForm tournament={t} courses={[]} />)
    irA('como')
    for (const n of ['Gross', 'Neto']) expect(boton(n)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cambiar formato' })).toBeNull()
    expect(screen.getByText('Formato')).toBeTruthy()
    expect(screen.getByText('Hándicap')).toBeTruthy()
  })
})

describe('EditTorneoForm — puntos Stableford propios', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }
  const stableford = (status: string, over: Partial<TorneoParaEditar> = {}) =>
    torneo(status, false, { format: 'stableford', modo_juego: 'neto', ...over })

  it('abre con «Propios» y la tabla guardada; cambiar un valor viaja como stablefordPoints', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stableford('draft', { stableford_points: PROPIA })} courses={[]} />)
    irA('como')
    expect(screen.getByRole('radio', { name: 'Propios' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Birdie') as HTMLInputElement).value).toBe('5')
    fireEvent.change(screen.getByLabelText('Birdie'), { target: { value: '6' } })
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().stablefordPoints).toEqual({ ...PROPIA, birdie: 6 })
  })

  it('con la oficial guardada: elegir «Propios» y escribir la tabla la guarda', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stableford('draft', { stableford_points: null })} courses={[]} />)
    irA('como')
    expect(screen.getByRole('radio', { name: 'Oficiales' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Propios' }))
    fireEvent.change(screen.getByLabelText('Albatros o mejor'), { target: { value: '8' } })
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().stablefordPoints).toEqual({ albatross_or_better: 8, eagle: 4, birdie: 3, par: 2, bogey: 1, double_or_worse: 0 })
  })

  it('volver de «Propios» a «Oficiales» guarda null (la oficial)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stableford('draft', { stableford_points: PROPIA })} courses={[]} />)
    irA('como')
    fireEvent.click(screen.getByRole('radio', { name: 'Oficiales' }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().stablefordPoints).toBeNull()
  })

  it('base sin la columna y la oficial: stablefordPoints no viaja (el servidor no la nombra)', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stableford('draft')} courses={[]} />)
    nombre('Otro nombre')
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('stablefordPoints')
  })

  it('una tabla que no crece no se guarda: el error queda en la pantalla', () => {
    render(<EditTorneoForm tournament={stableford('draft', { stableford_points: PROPIA })} courses={[]} />)
    irA('como')
    fireEvent.change(screen.getByLabelText('Birdie'), { target: { value: '2' } })
    enviar()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('en juego: los puntos quedan fijos con el formato (se ven, no se editan) y no viajan', async () => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stableford('in_progress', { stableford_points: PROPIA })} courses={[]} />)
    irA('como')
    const fila = screen.getByText('Puntos por hoyo').parentElement!.parentElement!
    expect(fila.textContent).toContain('Propios · Bogey 1 · Par 3 · Birdie 5 · Eagle 7')
    expect(fila.textContent).toContain('El formato ya no se puede cambiar: el torneo empezó.')
    expect(screen.queryByRole('radio', { name: 'Propios' })).toBeNull()
    expect(screen.queryByLabelText('Birdie')).toBeNull()
    irA('basico')
    nombre('Otro nombre')
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('stablefordPoints')
  })

  it('abierto: fijos con el motivo de volver a borrador, y la oficial se lee «Oficiales»', () => {
    render(<EditTorneoForm tournament={stableford('open', { stableford_points: null })} courses={[]} />)
    irA('como')
    const fila = screen.getByText('Puntos por hoyo').parentElement!.parentElement!
    expect(fila.textContent).toMatch(/^Puntos por hoyoOficiales/)
    expect(fila.textContent).toContain('Para cambiar el formato, vuelve el torneo a borrador.')
    expect(screen.queryByLabelText('Birdie')).toBeNull()
  })
})

describe('EditTorneoForm — «Si hay empate»', () => {
  const stroke = (status: string, over: Partial<TorneoParaEditar> = {}) =>
    torneo(status, status !== 'draft', { format: 'stroke_play', modo_juego: 'gross', hole_count: 18, ...over })
  const DESEMPATAR = 'Desempatar por últimos 9, 6 y 3'

  it.each(['draft', 'open', 'in_progress'])('torneo %s: abre con lo guardado y el cambio viaja', async (status) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke(status, { desempate: 'ultimos_hoyos' })} courses={[]} />)
    irA('como')
    expect(screen.getByRole('radio', { name: DESEMPATAR }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Queda empate' }))
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado().desempate).toBe('empate')
  })

  it.each([['closed', 'ultimos_hoyos', DESEMPATAR], ['published', null, 'Queda empate']])('torneo %s: fila fija, no viaja', async (status, desempate, texto) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={stroke(status, { desempate })} courses={[]} />)
    irA('como')
    expect(screen.queryByRole('radio', { name: 'Queda empate' })).toBeNull()
    expect(screen.getByText(texto)).toBeTruthy()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('desempate')
  })

  it.each([
    ['base sin la columna', stroke('draft')],
    ['match play', torneo('draft', false, { format: 'match_play', desempate: null })],
  ])('%s: no se muestra ni viaja', async (_caso, t) => {
    responde(200, { ok: true, teesSinEquivalente: 0 })
    render(<EditTorneoForm tournament={t} courses={[]} />)
    irA('como')
    expect(screen.queryByText('Si hay empate')).toBeNull()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(enviado()).not.toHaveProperty('desempate')
  })
})
