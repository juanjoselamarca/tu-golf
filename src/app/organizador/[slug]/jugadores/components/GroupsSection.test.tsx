// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GroupsSection } from './GroupsSection'

type Props = Parameters<typeof GroupsSection>[0]
const grupo = (id: string, anotador: string | null, ids = ['a', 'b']) => ({
  id, name: `Match ${id}`, tee_time: '2026-12-10T11:00:00.000Z', sort_order: 0, ronda_libre_id: null, anotador_user_id: anotador,
  players: ids.map((p) => ({ id: `gp-${id}-${p}`, player_id: `${id}-${p}`, playerName: `J ${p}` })),
})
const anotador = { candidatos: new Map(), nombres: new Map(), elegir: vi.fn(async () => {}), guardando: null }
const props = (over: Partial<Props> = {}): Props => ({
  tournamentStatus: 'open', groups: [grupo('1', 'u-a'), grupo('2', null), grupo('3', null), grupo('4', null, [])],
  newGroupName: '', setNewGroupName: vi.fn(), newGroupTeeTime: '', setNewGroupTeeTime: vi.fn(),
  creatingGroup: false, onCreateGroup: vi.fn(),
  teeStartTime: '08:00', setTeeStartTime: vi.fn(), teeInterval: 10, setTeeInterval: vi.fn(),
  generatingTees: false, onGenerateTeeTimes: vi.fn(), gruposPorSalida: 2, setGruposPorSalida: vi.fn(),
  onSetTeeTime: vi.fn(async () => true), anotador, esMatchPlay: true,
  onDeleteGroup: vi.fn(), notaGruposFijos: null, isTeam: false, teamSize: 2, handicapDeParejas: null,
  ...over,
})

describe('GroupsSection', () => {
  it('match play: toda la sección dice «match»', () => {
    render(<GroupsSection {...props()} />)
    expect(screen.getByRole('heading', { name: 'Matches (4)' })).toBeTruthy()
    expect(screen.getByText('Nombre del match')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Crear match' })).toBeTruthy()
    expect(screen.getByLabelText('Matches por salida')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Generar horarios (4 matches)' })).toBeTruthy()
  })

  it('con algunos anotadores elegidos dice cuántos faltan (los grupos vacíos no cuentan)', () => {
    render(<GroupsSection {...props()} />)
    expect(screen.getByRole('status').textContent).toBe('Falta elegir quién anota 2 matches. Para iniciar, todos con anotador o ninguno.')
  })

  it('cuenta como el inicio: un grupo solo con pendientes no pide anotador; y sin matches lo dice con su palabra', () => {
    const { unmount } = render(<GroupsSection {...props({ aprobados: new Set(['1-a', '1-b', '2-a', '2-b']) })} />)
    expect(screen.getByRole('status').textContent).toMatch(/^Falta elegir quién anota 1 match./)
    unmount()
    render(<GroupsSection {...props({ groups: [] })} />)
    expect(screen.getByText('Sin matches aún. Crea matches y asigna jugadores.')).toBeTruthy()
  })

  it('con todos o con ninguno no dice nada', () => {
    const { unmount } = render(<GroupsSection {...props({ groups: [grupo('1', null), grupo('2', null)] })} />)
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    render(<GroupsSection {...props({ groups: [grupo('1', 'u-a'), grupo('2', 'u-a')] })} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('antes de iniciar la hora de cada grupo se edita; con los grupos fijos solo se lee y no se elige anotador', () => {
    const { unmount } = render(<GroupsSection {...props()} />)
    expect((screen.getByLabelText('Hora de salida de Match 1') as HTMLInputElement).value).toBe('08:00')
    expect(screen.getByLabelText('Quién anota Match 1')).toBeTruthy()
    unmount()
    render(<GroupsSection {...props({ tournamentStatus: 'in_progress', notaGruposFijos: 'El torneo ya empezó.', anotador: null })} />)
    expect(screen.queryByLabelText('Hora de salida de Match 1')).toBeNull()
    expect(screen.queryByLabelText('Quién anota Match 1')).toBeNull()
    expect(screen.getAllByText('08:00').length).toBe(4)
    expect(screen.queryByLabelText('Matches por salida')).toBeNull()
  })

  it('stroke play y equipos conservan sus palabras', () => {
    const { unmount } = render(<GroupsSection {...props({ esMatchPlay: false })} />)
    expect(screen.getByRole('button', { name: 'Crear grupo' })).toBeTruthy()
    expect(screen.getByLabelText('Grupos por salida')).toBeTruthy()
    unmount()
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true })} />)
    expect(screen.getByRole('button', { name: 'Crear equipo' })).toBeTruthy()
    expect(screen.getByLabelText('Equipos por salida')).toBeTruthy()
  })

  it('cada match se llena desde su card: agregar por equipo y sacar (Ryder 07-dic: no se podía llenar ninguno)', async () => {
    const onAsignar = vi.fn(async () => {})
    const sinGrupo = [
      { equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Toño' }] },
      { equipo: 'Team Senior', jugadores: [{ id: 's1', nombre: 'Don Jorge' }] },
    ]
    render(<GroupsSection {...props({ asignacion: { sinGrupo, onAsignar } })} />)
    const select = screen.getByLabelText('Agregar jugador a Match 4') as HTMLSelectElement
    expect([...select.querySelectorAll('optgroup')].map((o) => o.label)).toEqual(['Team Junior', 'Team Senior'])
    fireEvent.change(select, { target: { value: 's1' } })
    await waitFor(() => expect(onAsignar).toHaveBeenCalledWith('s1', '4'))
    fireEvent.click(screen.getByRole('button', { name: 'Sacar a J a de Match 1' }))
    await waitFor(() => expect(onAsignar).toHaveBeenCalledWith('1-a', ''))
  })

  it('sin nadie por asignar no ofrece el selector; y sin asignación (grupos fijos) no se mueve a nadie', () => {
    const { unmount } = render(<GroupsSection {...props({ asignacion: { sinGrupo: [], onAsignar: vi.fn(async () => {}) } })} />)
    expect(screen.queryByLabelText('Agregar jugador a Match 4')).toBeNull()
    expect(screen.getByText('Todos los inscritos ya tienen match.')).toBeTruthy()
    unmount()
    render(<GroupsSection {...props()} />)
    expect(screen.queryByLabelText(/Agregar jugador a/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Sacar a/ })).toBeNull()
  })

  it('un match lleno (2) no ofrece a nadie más; uno con un jugador sí', () => {
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('1', null), grupo('2', null, ['a'])], capacidadDelGrupo: 2, asignacion })} />)
    expect(screen.queryByLabelText('Agregar jugador a Match 1')).toBeNull()
    expect(screen.getByLabelText('Agregar jugador a Match 2')).toBeTruthy()
  })

  it('un pendiente no llena el match: cuenta solo los aprobados, como el inicio', () => {
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('1', null)], aprobados: new Set(['1-a', 'x']), capacidadDelGrupo: 2, asignacion })} />)
    expect(screen.getByLabelText('Agregar jugador a Match 1')).toBeTruthy()
  })

  it('el tope es el del formato (scramble hasta 4), no el tamaño configurado del equipo', () => {
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2, capacidadDelGrupo: 4, groups: [grupo('1', null)], asignacion })} />)
    expect(screen.getByLabelText(/^Agregar jugador a /)).toBeTruthy()
  })

  it('sin ningún aprobado no dice «todos tienen match»: manda a inscribir', () => {
    const asignacion = { sinGrupo: [], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('1', null, [])], aprobados: new Set(), asignacion })} />)
    expect(screen.getByText('Aún no hay inscritos. Agrégalos en la pestaña Inscritos.')).toBeTruthy()
    expect(screen.queryByText(/Todos los inscritos/)).toBeNull()
  })

  it('copa: cada card ofrece lo que le da `delGrupo` (solo el otro equipo), no la lista entera', () => {
    const sinGrupo = [
      { equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Toño' }] },
      { equipo: 'Team Senior', jugadores: [{ id: 's1', nombre: 'Don Jorge' }] },
    ]
    const delGrupo = (g: { id: string }) => ({ candidatos: g.id === '2' ? [sinGrupo[1]] : sinGrupo, sinEquipo: 0 })
    const asignacion = { sinGrupo, delGrupo, onAsignar: vi.fn(async () => {}) } as unknown as Props['asignacion']
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a']), grupo('4', null, [])], capacidadDelGrupo: 2, asignacion })} />)
    const del2 = screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement
    expect([...del2.querySelectorAll('optgroup')].map((o) => o.label)).toEqual(['Team Senior'])
    const del4 = screen.getByLabelText('Agregar jugador a Match 4') as HTMLSelectElement
    expect([...del4.querySelectorAll('optgroup')].map((o) => o.label)).toEqual(['Team Junior', 'Team Senior'])
  })

  it('copa: si solo quedan del mismo equipo, lo dice en vez de ofrecerlos', () => {
    const sinGrupo = [{ equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Toño' }] }]
    const asignacion = { sinGrupo, delGrupo: () => ({ candidatos: [], sinEquipo: 0 }), onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a'])], capacidadDelGrupo: 2, asignacion })} />)
    expect(screen.queryByLabelText('Agregar jugador a Match 2')).toBeNull()
    expect(screen.getByText('No quedan jugadores del otro equipo sin match.')).toBeTruthy()
  })

  // Revisión #1012: si no se ofrece a nadie porque a los que quedan les falta el equipo, se dice cuántos y dónde elegirlo.
  it('copa: si los que quedan no tienen equipo, dice cuántos y que se elige en Inscritos', () => {
    const sinGrupo = [{ equipo: null, jugadores: [{ id: 'x1', nombre: 'Sin A' }, { id: 'x2', nombre: 'Sin B' }] }]
    const asignacion = { sinGrupo, delGrupo: () => ({ candidatos: [], sinEquipo: 2 }), onAsignar: vi.fn(async () => {}) }
    const { unmount } = render(<GroupsSection {...props({ groups: [grupo('2', null, ['a']), grupo('4', null, [])], capacidadDelGrupo: 2, asignacion })} />)
    expect(screen.getAllByText('Hay 2 inscritos sin equipo: elige su equipo en Inscritos.')).toHaveLength(2)
    expect(screen.queryByText(/otro equipo/)).toBeNull()
    unmount()
    const uno = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x1', nombre: 'Sin A' }] }], delGrupo: () => ({ candidatos: [], sinEquipo: 1 }), onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('4', null, [])], capacidadDelGrupo: 2, asignacion: uno })} />)
    expect(screen.getByText('Hay 1 inscrito sin equipo: elige su equipo en Inscritos.')).toBeTruthy()
  })

  it('copa: cada jugador del match lleva el chip de su equipo; un nombre largo se corta y la × sigue', () => {
    const lados = { A: { id: 'j', nombre: 'Team Junior' }, B: { id: 's', nombre: 'Team Senior' } }
    const ladoDe = (id: string) => (id === '2-a' ? 'A' as const : id === '2-b' ? 'B' as const : null)
    const asignacion = { sinGrupo: [], onAsignar: vi.fn(async () => {}) }
    const largo = { ...grupo('2', null, ['a', 'b']) }
    largo.players[0].playerName = 'Bartolomé Fernández-Valdivieso de la Fuente'
    render(<GroupsSection {...props({ groups: [largo], capacidadDelGrupo: 2, copa: { lados, ladoDe }, asignacion })} />)
    const chips = screen.getAllByTestId('chip-equipo')
    expect(chips.map((c) => c.textContent)).toEqual(['Team Junior', 'Team Senior'])
    expect(chips[0].style.color).toBe('var(--copa-a-texto)')
    // Compacto en la tarjeta (360 px), sin bajar del piso de 13 px.
    expect(chips[0].style.fontSize).toBe('13px')
    const nombre = screen.getByText('Bartolomé Fernández-Valdivieso de la Fuente')
    expect([nombre.style.overflow, nombre.style.textOverflow, nombre.style.whiteSpace]).toEqual(['hidden', 'ellipsis', 'nowrap'])
    expect(chips[0].parentElement?.style.flexShrink).toBe('0')
    const sacar = screen.getByRole('button', { name: 'Sacar a Bartolomé Fernández-Valdivieso de la Fuente de Match 2' })
    expect([sacar.style.minWidth, sacar.style.minHeight, sacar.style.flexShrink]).toEqual(['44px', '44px', '0'])
  })

  it('fuera de una copa la tarjeta no muestra chip de equipo', () => {
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a'])] })} />)
    expect(screen.queryByTestId('chip-equipo')).toBeNull()
  })

  it('Enter en el nombre crea el match (form); con el nombre vacío no', () => {
    const onCreateGroup = vi.fn()
    const { unmount } = render(<GroupsSection {...props({ newGroupName: 'Match 7', onCreateGroup })} />)
    fireEvent.submit(screen.getByPlaceholderText('Ej: Match 1'))
    expect(onCreateGroup).toHaveBeenCalledTimes(1)
    unmount()
    const vacio = vi.fn()
    render(<GroupsSection {...props({ newGroupName: '  ', onCreateGroup: vacio })} />)
    fireEvent.submit(screen.getByPlaceholderText('Ej: Match 1'))
    expect(vacio).not.toHaveBeenCalled()
  })

  it('un pendiente en el match se marca «Pendiente»', () => {
    render(<GroupsSection {...props({ groups: [grupo('1', null)], aprobados: new Set(['1-a']) })} />)
    expect(screen.getAllByText('Pendiente')).toHaveLength(1)
  })

  it('el nombre del match va en su propia línea (encabezado), separado de la hora y el basurero', () => {
    render(<GroupsSection {...props({ groups: [{ ...grupo('1', null), name: 'P1 Fernández-Valdivieso + Tomás' }] })} />)
    const h = screen.getByRole('heading', { name: 'P1 Fernández-Valdivieso + Tomás' })
    expect(h.contains(screen.getByLabelText('Eliminar match P1 Fernández-Valdivieso + Tomás'))).toBe(false)
  })

  it('el aviso de anotadores va fuera de la grilla de cards, con ícono de advertencia', () => {
    render(<GroupsSection {...props()} />)
    const aviso = screen.getByRole('status')
    expect(aviso.querySelector('svg')).toBeTruthy()
    expect(aviso.parentElement?.style.display).not.toBe('grid')
  })

  it('mientras se mueve a alguien, todas las cards esperan (agregar, sacar y eliminar)', async () => {
    let soltar: () => void = () => {}
    const onAsignar = vi.fn(() => new Promise<void>((r) => { soltar = r }))
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar }
    render(<GroupsSection {...props({ groups: [grupo('1', null, ['a']), grupo('2', null, ['a'])], capacidadDelGrupo: 2, asignacion })} />)
    fireEvent.change(screen.getByLabelText('Agregar jugador a Match 1'), { target: { value: 'x' } })
    await waitFor(() => expect((screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement).disabled).toBe(true))
    expect((screen.getByRole('button', { name: 'Sacar a J a de Match 2' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Eliminar match Match 2' }) as HTMLButtonElement).disabled).toBe(true)
    soltar()
    await waitFor(() => expect((screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement).disabled).toBe(false))
  })
})

