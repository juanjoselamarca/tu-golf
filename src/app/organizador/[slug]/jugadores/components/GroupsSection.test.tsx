// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GroupsSection } from './GroupsSection'
import { salidaDelAnotador } from '@/lib/data/tournaments/anotador-antes-de-iniciar'

type Props = Parameters<typeof GroupsSection>[0]
const grupo = (id: string, anotador: string | null, ids = ['a', 'b']) => ({
  id, name: `Match ${id}`, tee_time: '2026-12-10T11:00:00.000Z', sort_order: 0, ronda_libre_id: null, anotador_user_id: anotador,
  players: ids.map((p) => ({ id: `gp-${id}-${p}`, player_id: `${id}-${p}`, playerName: `J ${p}` })),
})
const anotador = { candidatos: new Map(), nombres: new Map(), elegir: vi.fn(async () => {}), guardando: null, salidaDe: new Map(), emparejarSalidas: vi.fn(async () => {}), elegirSalida: vi.fn(async () => {}), sinCuentas: () => false, noJuega: () => false, elegirOtro: vi.fn(async () => {}), motivoParaNoElegir: () => null }
const props = (over: Partial<Props> = {}): Props => ({
  tournamentStatus: 'open', groups: [grupo('1', 'u-a'), grupo('2', null), grupo('3', null), grupo('4', null, [])],
  creatingGroup: false, onCreateGroup: vi.fn(),
  teeStartTime: '08:00', setTeeStartTime: vi.fn(), teeInterval: 10, setTeeInterval: vi.fn(),
  generatingTees: false, onGenerateTeeTimes: vi.fn(), gruposPorSalida: 2, setGruposPorSalida: vi.fn(),
  onSetTeeTime: vi.fn(async () => true), onRenameGroup: vi.fn(async () => true), anotador, esMatchPlay: true,
  onDeleteGroup: vi.fn(), notaGruposFijos: null, isTeam: false, teamSize: 2, handicapDeParejas: null,
  ...over,
})

describe('GroupsSection', () => {
  it('match play: toda la sección dice «match»', () => {
    render(<GroupsSection {...props()} />)
    expect(screen.getByRole('heading', { name: 'Matches (4)' })).toBeTruthy()
    expect(screen.queryByText('Nombre del match')).toBeNull()
    expect(screen.getByRole('button', { name: 'Agregar match' })).toBeTruthy()
    expect(screen.getByLabelText('Matches por salida')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Generar horarios (4 matches)' })).toBeTruthy()
  })

  it('con algunos anotadores elegidos nombra la salida que falta (los grupos vacíos no cuentan)', () => {
    render(<GroupsSection {...props({ anotador: { ...anotador, sinCuentas: () => true } })} />)
    expect(screen.getByRole('status').textContent).toBe('Para iniciar, todos con anotador o ninguno.Salida 08:00 · Match 2 y Match 3: nadie tiene cuenta. Elige al organizador o deja a todos sin anotador.')
  })

  it('salida donde nadie tiene cuenta: «Anota el organizador» en un toque; con cuentas, solo «falta quién anota»', () => {
    const elegirSalida = vi.fn(async () => {})
    const org = { userId: 'org', nombre: 'Yo (organizador)', grupo: null }
    const candidatos = new Map([['2', [org]], ['3', [org]], ['5', [{ userId: 'u-x', nombre: 'X', grupo: null }, org]]])
    const tarde = { ...grupo('5', null), tee_time: '2026-12-10T11:20:00.000Z' }
    render(<GroupsSection {...props({ organizerId: 'org', anotador: { ...anotador, candidatos, elegirSalida, sinCuentas: (id: string) => id === '2' || id === '3' }, groups: [grupo('1', 'u-a'), grupo('2', null), grupo('3', null), tarde] })} />)
    const aviso = screen.getByRole('status').textContent
    expect(aviso).toContain('Salida 08:00 · Match 2 y Match 3: nadie tiene cuenta.')
    expect(aviso).toContain('Salida 08:20 · Match 5: falta quién anota.')
    const boton = screen.getByRole('button', { name: 'Anota el organizador' })
    expect(boton.style.minHeight).toBe('44px')
    fireEvent.click(boton)
    expect(elegirSalida).toHaveBeenCalledWith('2', 'org')
  })

  it('uno por salida: un solo selector «Anota la salida» en el primer match; el otro dice quién lo anota', () => {
    const elegir = vi.fn(async () => {})
    const gs = [grupo('1', 'u-a'), grupo('2', 'u-a'), { ...grupo('3', null), tee_time: '2026-12-10T11:10:00.000Z' }]
    const cand = [{ userId: 'u-a', nombre: 'J a', grupo: null }]
    const salidaDe = salidaDelAnotador(gs)
    render(<GroupsSection {...props({ groups: gs, anotador: { ...anotador, elegir, salidaDe, nombres: new Map([['u-a', 'J a']]), candidatos: new Map([['1', cand], ['2', cand], ['3', []]]) } })} />)
    expect(screen.getAllByRole('combobox', { name: /^Quién anota/ })).toHaveLength(2)
    expect(screen.getByText('Anota la salida (con Match 2)')).toBeTruthy()
    expect(screen.queryByRole('combobox', { name: 'Quién anota Match 2' })).toBeNull()
    expect(screen.getByTestId('anotador-de-2').textContent).toBe('Lo anota J a, igual que Match 1 (misma salida).')
    fireEvent.change(screen.getByRole('combobox', { name: 'Quién anota Match 1' }), { target: { value: '' } })
    expect(elegir).toHaveBeenCalledWith('1', null)
  })

  it('un match de la salida sin el anotador del primero lleva su propio selector, no «igual que Match 1» (LB Ryder, 11-dic)', () => {
    const gs = [grupo('1', 'u-a'), grupo('2', null)]
    const cand = [{ userId: 'u-a', nombre: 'J a', grupo: null }]
    render(<GroupsSection {...props({ groups: gs, anotador: { ...anotador, salidaDe: salidaDelAnotador(gs), nombres: new Map([['u-a', 'J a']]), candidatos: new Map([['1', cand], ['2', cand]]) } })} />)
    expect(screen.queryByText(/igual que Match 1/)).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Quién anota Match 2' })).toBeTruthy()
  })

  it('copa/parejas: un solo camino de horarios, «Poner horarios y anotadores», con los parámetros a la vista', () => {
    const onPoner = vi.fn()
    render(<GroupsSection {...props({ ponerHorarios: { onPoner, poniendo: false } })} />)
    expect(screen.queryByRole('button', { name: /^Generar horarios/ })).toBeNull()
    expect(screen.getByLabelText('Matches por salida')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Poner horarios y anotadores' }))
    expect(onPoner).toHaveBeenCalled()
    expect(screen.getByText(/Cada salida lleva 2 matches a la misma hora/)).toBeTruthy()
  })

  it('con inscritos por armar, sin matches no manda a «Agrega uno abajo»: el camino es «Armar matches»', () => {
    const armado = { copa: { libres: 4, sinEquipo: 0, onArmar: vi.fn() }, parejas: null, ocupado: null }
    render(<GroupsSection {...props({ groups: [], armado })} />)
    expect(screen.queryByText(/Agrega uno abajo/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Armar matches (4 jugadores)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Agregar match' })).toBeTruthy()
  })

  it('cuenta como el inicio: un grupo solo con pendientes no pide anotador; y sin matches lo dice con su palabra', () => {
    const { unmount } = render(<GroupsSection {...props({ aprobados: new Set(['1-a', '1-b', '2-a', '2-b']), anotador: { ...anotador, sinCuentas: () => true } })} />)
    expect(screen.getByRole('status').textContent).toMatch(/Salida 08:00 · Match 2: nadie tiene cuenta/)
    unmount()
    render(<GroupsSection {...props({ groups: [] })} />)
    expect(screen.getByText('Sin matches aún. Agrega uno abajo y llénalo con los inscritos.')).toBeTruthy()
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
    expect(screen.getByRole('button', { name: 'Agregar grupo' })).toBeTruthy()
    expect(screen.getByLabelText('Grupos por salida')).toBeTruthy()
    unmount()
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 4 })} />)
    expect(screen.getByRole('button', { name: 'Agregar equipo' })).toBeTruthy()
    expect(screen.getByLabelText('Equipos por salida')).toBeTruthy()
  })

  it('un equipo de 2 es «pareja» en toda la pestaña (antes «Agregar equipo» junto a «HCP pareja»)', () => {
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2 })} />)
    expect(screen.getByRole('heading', { name: 'Parejas (4)' })).toBeTruthy()
    expect(screen.getByText('Cada pareja es de 2 jugadores.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Agregar pareja' })).toBeTruthy()
    expect(screen.getByLabelText('Parejas por salida')).toBeTruthy()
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
    render(<GroupsSection {...props({ groups: [grupo('1', null), grupo('2', null, ['a'])], capacidadDelGrupo: () => 2, asignacion })} />)
    expect(screen.queryByLabelText('Agregar jugador a Match 1')).toBeNull()
    expect(screen.getByLabelText('Agregar jugador a Match 2')).toBeTruthy()
  })

  it('un pendiente no llena el match: cuenta solo los aprobados, como el inicio', () => {
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('1', null)], aprobados: new Set(['1-a', 'x']), capacidadDelGrupo: () => 2, asignacion })} />)
    expect(screen.getByLabelText('Agregar jugador a Match 1')).toBeTruthy()
  })

  it('el tope es el del formato (scramble hasta 4), no el tamaño configurado del equipo', () => {
    const asignacion = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x', nombre: 'X' }] }], onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2, capacidadDelGrupo: () => 4, groups: [grupo('1', null)], asignacion })} />)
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
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a']), grupo('4', null, [])], capacidadDelGrupo: () => 2, asignacion })} />)
    const del2 = screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement
    expect([...del2.querySelectorAll('optgroup')].map((o) => o.label)).toEqual(['Team Senior'])
    const del4 = screen.getByLabelText('Agregar jugador a Match 4') as HTMLSelectElement
    expect([...del4.querySelectorAll('optgroup')].map((o) => o.label)).toEqual(['Team Junior', 'Team Senior'])
  })

  it('copa: si solo quedan del mismo equipo, lo dice en vez de ofrecerlos', () => {
    const sinGrupo = [{ equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Toño' }] }]
    const asignacion = { sinGrupo, delGrupo: () => ({ candidatos: [], sinEquipo: 0 }), onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a'])], capacidadDelGrupo: () => 2, asignacion })} />)
    expect(screen.queryByLabelText('Agregar jugador a Match 2')).toBeNull()
    expect(screen.getByText('No quedan jugadores del otro equipo sin match.')).toBeTruthy()
  })

  // Revisión #1012: si no se ofrece a nadie porque a los que quedan les falta el equipo, se dice cuántos y dónde elegirlo.
  it('copa: si los que quedan no tienen equipo, dice cuántos y que se elige en Inscritos', () => {
    const sinGrupo = [{ equipo: null, jugadores: [{ id: 'x1', nombre: 'Sin A' }, { id: 'x2', nombre: 'Sin B' }] }]
    const asignacion = { sinGrupo, delGrupo: () => ({ candidatos: [], sinEquipo: 2 }), onAsignar: vi.fn(async () => {}) }
    const { unmount } = render(<GroupsSection {...props({ groups: [grupo('2', null, ['a']), grupo('4', null, [])], capacidadDelGrupo: () => 2, asignacion })} />)
    expect(screen.getAllByText('Hay 2 inscritos sin equipo: elige su equipo en Inscritos.')).toHaveLength(2)
    expect(screen.queryByText(/otro equipo/)).toBeNull()
    unmount()
    const uno = { sinGrupo: [{ equipo: null, jugadores: [{ id: 'x1', nombre: 'Sin A' }] }], delGrupo: () => ({ candidatos: [], sinEquipo: 1 }), onAsignar: vi.fn(async () => {}) }
    render(<GroupsSection {...props({ groups: [grupo('4', null, [])], capacidadDelGrupo: () => 2, asignacion: uno })} />)
    expect(screen.getByText('Hay 1 inscrito sin equipo: elige su equipo en Inscritos.')).toBeTruthy()
  })

  // Inbox Juanjo 10-dic (e9ac46ab): el chip «Team Junior…» se comía el nombre y el orden de los equipos variaba.
  it('copa: nombre completo (sin «…»), el equipo 1 arriba aunque se haya agregado segundo, barra + nombre del equipo', () => {
    const lados = { A: { id: 'j', nombre: 'Team Junior' }, B: { id: 's', nombre: 'Team Senior' } }
    const ladoDe = (id: string) => (id === '2-a' ? 'B' as const : id === '2-b' ? 'A' as const : null)
    const asignacion = { sinGrupo: [], onAsignar: vi.fn(async () => {}) }
    const largo = { ...grupo('2', null, ['a', 'b']) }
    largo.players[0].playerName = 'Bartolomé Fernández-Valdivieso de la Fuente'
    render(<GroupsSection {...props({ groups: [largo], capacidadDelGrupo: () => 2, copa: { lados, ladoDe }, asignacion })} />)
    expect(screen.queryByTestId('chip-equipo')).toBeNull()
    const detalles = screen.getAllByTestId('detalle-jugador')
    // El de Team Junior (lado A) primero, aunque en el grupo esté segundo.
    expect(detalles.map((d) => d.textContent)).toEqual(['Team Junior', 'Team Senior'])
    expect((detalles[0].firstChild?.firstChild as HTMLElement).style.color).toBe('var(--copa-a-texto)')
    expect(screen.getAllByTestId('barra-equipo').map((b) => b.style.background)).toEqual(['var(--copa-a)', 'var(--copa-b)'])
    const nombre = screen.getByText('Bartolomé Fernández-Valdivieso de la Fuente')
    expect(nombre.style.whiteSpace).not.toBe('nowrap')
    expect(nombre.style.textOverflow).not.toBe('ellipsis')
    const sacar = screen.getByRole('button', { name: 'Sacar a Bartolomé Fernández-Valdivieso de la Fuente de Match 2' })
    expect([sacar.style.minWidth, sacar.style.minHeight, sacar.style.flexShrink]).toEqual(['44px', '44px', '0'])
    const sacarOtro = screen.getByRole('button', { name: 'Sacar a J b de Match 2' })
    expect(sacarOtro.compareDocumentPosition(sacar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('match play neto: HCP de juego de cada uno y quién da / recibe golpes, cada dato en su línea; con el mismo HCP, sin golpes', () => {
    const juega = (hcp: number, sinIndice = false) => ({ hcp, sinIndice })
    const hcp = new Map([['2-a', juega(12)], ['2-b', juega(9)]])
    const textos = (id: string) => screen.queryAllByTestId(id).map((d) => d.textContent)
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a', 'b'])], capacidadDelGrupo: () => 2, hcpDeJuego: (id) => hcp.get(id) ?? null })} />)
    expect(textos('hcp-del-match')).toEqual(['HCP 12', 'HCP 9'])
    // La ventaja en su propia línea, sin «· » colgando al saltar de línea (Fable #1084).
    expect(textos('ventaja-del-match')).toEqual(['Recibe 3 golpes', 'Da 3 golpes'])
    // Lo que el comité busca se lee: 15 px en el color de texto principal.
    for (const el of [...screen.getAllByTestId('hcp-del-match'), ...screen.getAllByTestId('ventaja-del-match')]) {
      expect([el.style.fontSize, el.style.color]).toEqual(['15px', 'var(--text)'])
    }
    cleanup()
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a', 'b'])], capacidadDelGrupo: () => 2, hcpDeJuego: () => juega(7) })} />)
    expect(textos('hcp-del-match')).toEqual(['HCP 7', 'HCP 7'])
    expect(textos('ventaja-del-match')).toEqual([])
    expect(screen.getByText('Mismo HCP: juegan sin golpes.')).toBeTruthy()
    cleanup()
    // Sin índice: ni HCP ni ventaja inventados; se dice que falta.
    const sinIndice = new Map([['2-a', juega(5)], ['2-b', juega(-1, true)]])
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a', 'b'])], capacidadDelGrupo: () => 2, hcpDeJuego: (id) => sinIndice.get(id) ?? null })} />)
    expect(textos('hcp-del-match')).toEqual(['HCP 5', 'Falta índice'])
    expect(textos('ventaja-del-match')).toEqual([])
    expect(screen.queryByRole('button', { name: /^Falta índice/ })).toBeNull()
    cleanup()
    // Con adónde ir, «Falta índice» se toca, y no está dentro del botón que cambia al jugador.
    const onFaltaIndice = vi.fn()
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a', 'b'])], capacidadDelGrupo: () => 2, hcpDeJuego: (id) => sinIndice.get(id) ?? null, onFaltaIndice })} />)
    const falta = screen.getByRole('button', { name: /^Falta índice de .*: escribirlo$/ })
    expect(falta.parentElement?.closest('button')).toBeNull()
    fireEvent.click(falta)
    expect(onFaltaIndice).toHaveBeenCalledWith('2-b')
    cleanup()
    // Aún sin leer (o la lectura falló): no se muestra nada, ni «Sin HCP» ni golpes.
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a', 'b'])], capacidadDelGrupo: () => 2, hcpDeJuego: () => null })} />)
    expect(screen.queryByTestId('detalle-jugador')).toBeNull()
    expect(screen.queryByText(/golpes|Sin HCP/)).toBeNull()
  })

  it('un pendiente en el match no entra en la ventaja: la tarjeta se arma solo con los aprobados', () => {
    const hcpDeJuego = (id: string) => ({ '1-a': { hcp: 10, sinIndice: false }, '1-b': { hcp: 2, sinIndice: false } })[id] ?? null
    render(<GroupsSection {...props({ groups: [grupo('1', null)], aprobados: new Set(['1-a']), capacidadDelGrupo: () => 2, hcpDeJuego })} />)
    expect(screen.getAllByTestId('hcp-del-match').map((d) => d.textContent)).toEqual(['HCP 10'])
    expect(screen.queryByText(/golpes/)).toBeNull()
    expect(screen.getAllByText('Pendiente')).toHaveLength(1)
  })

  it('fuera de una copa y sin match play neto la fila es solo el nombre', () => {
    render(<GroupsSection {...props({ groups: [grupo('2', null, ['a'])] })} />)
    expect(screen.queryByTestId('chip-equipo')).toBeNull()
    expect(screen.queryByTestId('detalle-jugador')).toBeNull()
    expect(screen.queryByTestId('barra-equipo')).toBeNull()
  })

  it('un pendiente en el match se marca «Pendiente»', () => {
    render(<GroupsSection {...props({ groups: [grupo('1', null)], aprobados: new Set(['1-a']) })} />)
    expect(screen.getAllByText('Pendiente')).toHaveLength(1)
  })

  it('se renombra tocando el nombre (encabezado); «Eliminar» va aparte, detrás de «⋯» de 44 px, sin basurero suelto', () => {
    render(<GroupsSection {...props({ groups: [{ ...grupo('1', null), name: 'Lamarca / Undurraga' }] })} />)
    const h = screen.getByRole('heading', { name: 'Lamarca / Undurraga' })
    const nombre = screen.getByRole('button', { name: 'Cambiar el nombre de Lamarca / Undurraga' }) as HTMLButtonElement
    expect(h.contains(nombre)).toBe(true)
    expect(nombre.style.minWidth).toBe('44px')
    expect(screen.queryByLabelText('Eliminar match Lamarca / Undurraga')).toBeNull()
    const mas = screen.getByRole('button', { name: 'Más opciones de Lamarca / Undurraga' }) as HTMLButtonElement
    expect([mas.style.width, mas.style.height]).toEqual(['44px', '44px'])
    expect(h.contains(mas)).toBe(false)
    fireEvent.click(mas)
    const eliminar = screen.getByRole('button', { name: 'Eliminar match Lamarca / Undurraga' })
    expect(eliminar.style.background).toBe('transparent')
    expect(eliminar.style.minHeight).toBe('44px')
    fireEvent.click(nombre)
    expect(screen.getByRole('textbox', { name: 'Nombre de Lamarca / Undurraga' })).toBeTruthy()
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
    render(<GroupsSection {...props({ groups: [grupo('1', null, ['a']), grupo('2', null, ['a'])], capacidadDelGrupo: () => 2, asignacion })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de Match 2' }))
    fireEvent.change(screen.getByLabelText('Agregar jugador a Match 1'), { target: { value: 'x' } })
    await waitFor(() => expect((screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement).disabled).toBe(true))
    expect((screen.getByRole('button', { name: 'Sacar a J a de Match 2' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Eliminar match Match 2' }) as HTMLButtonElement).disabled).toBe(true)
    soltar()
    await waitFor(() => expect((screen.getByLabelText('Agregar jugador a Match 2') as HTMLSelectElement).disabled).toBe(false))
  })

  it('con el cambio de dos toques, la pista «Toca un nombre…» queda fija sobre la grilla y en texto legible', () => {
    const cambio = { candidatos: () => [], onCambiar: vi.fn(async () => true), guardando: false }
    render(<GroupsSection {...props({ groups: [grupo('1', null, ['a'])], cambio })} />)
    const pista = screen.getByText('Toca un nombre para cambiarlo por otro')
    expect(pista.style.color).toBe('var(--text-2)')
  })

  it('sin cambio (torneo iniciado) no hay pista', () => {
    render(<GroupsSection {...props({ groups: [grupo('1', null, ['a'])] })} />)
    expect(screen.queryByText('Toca un nombre para cambiarlo por otro')).toBeNull()
  })

  it('eliminar un match pide confirmación en el modal de la app; cancelar no borra nada', () => {
    const onDeleteGroup = vi.fn()
    render(<GroupsSection {...props({ onDeleteGroup })} />)
    fireEvent.click(screen.getAllByRole('button', { name: /^Más opciones de / })[0])
    fireEvent.click(screen.getAllByRole('button', { name: /^Eliminar match / })[0])
    const dialogo = screen.getByRole('dialog')
    expect(dialogo.textContent).toMatch(/jugador.*quedará.*sin match|está vacío/)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onDeleteGroup).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /^Más opciones de / })[0])
    fireEvent.click(screen.getAllByRole('button', { name: /^Eliminar match / })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(onDeleteGroup).toHaveBeenCalledTimes(1)
  })
})

describe('GroupsSection · trío de un scramble de parejas', () => {
  const equipos = () => [grupo('1', null), grupo('2', null, ['a', 'b', 'c'])]
  const aprobados = new Set(['1-a', '1-b', '2-a', '2-b', '2-c'])

  it('con el trío, el encabezado dice que una pareja puede ser de 3 y su tarjeta va 3/3', () => {
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2, groups: equipos(), aprobados, capacidadDelGrupo: (g) => (g.id === '2' ? 3 : 2), trioDelGrupo: (g) => (g.id === '2' ? 'con_hcp' : null) })} />)
    expect(screen.getByText('Cada pareja es de 2 jugadores; una puede ser de 3.')).toBeTruthy()
    expect(screen.getByText('3/3')).toBeTruthy()
  })

  it('trío sin HCP (personalizado): su tarjeta dice que falta el HCP, no «debería tener 2»', () => {
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2, groups: equipos(), aprobados, capacidadDelGrupo: () => 2, trioDelGrupo: (g) => (g.id === '2' ? 'sin_hcp' : null) })} />)
    const marca = screen.getByText('3/3 · falta HCP')
    expect(marca.getAttribute('title')).toBe('Falta el HCP del equipo: fíjalo a mano')
    expect(screen.queryByTitle('Debería tener 2 jugadores')).toBeNull()
  })

  it('sin trío, el encabezado de siempre', () => {
    render(<GroupsSection {...props({ esMatchPlay: false, isTeam: true, teamSize: 2, groups: [grupo('1', null)], aprobados: new Set(['1-a', '1-b']), capacidadDelGrupo: () => 2 })} />)
    expect(screen.getByText('Cada pareja es de 2 jugadores.')).toBeTruthy()
  })
})
