// @vitest-environment jsdom
// Pestaña Inscritos v26: una fila por inscrito con su tee, su índice y su HCP (reemplaza PlayersTable y
// TeesAssignmentSection). Casos portados de ambos más los nuevos (HCP, conteo por lado, «Falta índice»).
import { ESCALA_DE_18 } from '@/golf/torneo/hcp-visible-del-torneo'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ListaDeInscritos } from './ListaDeInscritos'
import { motivoGrupoNoDisponible } from '../hooks/candidatosPorEquipo'
import type { ContextoDeFila } from './FilaDeInscrito'
import type { Player } from '../types'
import type { UseHcpEditorReturn } from '../../scoring/hooks/useHcpEditor'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { hcpVisibleDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import type { ConfirmacionDeTees } from '../hooks/useConfirmarTeesSugeridos'

const TEES: CourseTeeRow[] = [
  { id: 'azul', nombre: 'Azul', rating: 72.4, slope: 131, yardaje_total: 6600, genero: 'M' },
  // Sin género: un rojo/M no existe (tee-solo-damas.ts) y no se ofrecería.
  { id: 'rojo', nombre: 'Rojo', rating: 69.8, slope: 115, yardaje_total: 5240, genero: null },
]
const TORNEO = { tees: 'Azul', courses: { par_total: 72, slope_rating: 125, course_rating: 71 }, escala: ESCALA_DE_18 }

const jugador = (over: Partial<Player> = {}): Player => ({
  id: 'p1', player_name: 'Ana', handicap_at_registration: 20.4, status: 'approved', profiles: null, categories: null,
  tee_id: 'azul', genero: 'M', ...over,
})

const sinSugeridos: ConfirmacionDeTees = { pendientes: [], confirmar: vi.fn(async () => {}), confirmando: false, error: null, enPausa: false }
const conSugeridos = (o: Partial<ConfirmacionDeTees> = {}): ConfirmacionDeTees => ({
  ...sinSugeridos, pendientes: [{ playerId: 'a', teeId: 'rojo' }, { playerId: 'b', teeId: 'azul' }], ...o,
})

function pintar({ status = 'open', editor = {}, players = [jugador()], over = {} }: {
  status?: string; editor?: Partial<UseHcpEditorReturn>; players?: Player[]; over?: Partial<ContextoDeFila>
} = {}) {
  const e: UseHcpEditorReturn = {
    editingId: null, campo: 'inscrito', editValue: '', setEditValue: vi.fn(), startEdit: vi.fn(), cancel: vi.fn(),
    save: vi.fn(), salir: vi.fn(), guardando: new Set(), ...editor,
  }
  const c: ContextoDeFila = {
    tournamentStatus: status, hcpCalcMode: 'whs', sinTeeSoloInforma: false, esNeto: true, editor: e, torneoHcp: TORNEO, courseTees: TEES, catalogo: [], teesCargados: true,
    teeEditable: true, teesGuardando: new Set(), teesErrores: new Map(), onTee: vi.fn(), sugeridos: sinSugeridos, altoBarra: 0, lados: null, categories: [],
    rotuloCategoria: 'Categoría', onCategoria: vi.fn(), guardandoCategoriaIds: new Set(), groups: [], notaGruposFijos: null,
    grupoDe: () => '', grupoNoDisponible: () => null, onGrupo: vi.fn(), onWithdraw: vi.fn(), onDisqualify: vi.fn(), ...over,
  }
  render(<ListaDeInscritos players={players} contexto={c} />)
  return { e, c }
}

describe('ListaDeInscritos — índice editable', () => {
  it.each(['draft', 'open', 'in_progress'])('%s: tocar el índice abre el editor con lo inscrito', (status) => {
    const { e } = pintar({ status })
    fireEvent.click(screen.getByRole('button', { name: /^Editar índice de Ana: / }))
    expect(e.startEdit).toHaveBeenCalledWith('p1', 20.4)
  })

  it('un invitado sin índice también se puede completar, y la fila avisa que le falta', () => {
    const { e } = pintar({ players: [jugador({ handicap_at_registration: null })] })
    fireEvent.click(screen.getByRole('button', { name: 'Falta índice de Ana: escribirlo' }))
    expect(e.startEdit).toHaveBeenCalledWith('p1', null)
    fireEvent.click(screen.getByRole('button', { name: /^Editar índice de Ana: / }))
    expect(e.startEdit).toHaveBeenCalledWith('p1', null)
  })

  it('con el índice del perfil no falta nada', () => {
    pintar({ players: [jugador({ handicap_at_registration: null, profiles: { name: 'Ana', indice: 12 } })] })
    expect(screen.queryByText('Falta índice')).toBeNull()
  })

  it('torneo gross: no se pide el índice; un 0 escrito tampoco falta en neto', () => {
    pintar({ players: [jugador({ handicap_at_registration: null })], over: { esNeto: false } })
    pintar({ players: [jugador({ handicap_at_registration: 0 })] })
    expect(screen.queryByText('Falta índice')).toBeNull()
  })

  it('en edición, Enter guarda a ese jugador', () => {
    const { e } = pintar({ editor: { editingId: 'p1', editValue: '10' } })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Índice de inscripción' }), { key: 'Enter' })
    expect(e.save).toHaveBeenCalledWith('p1', 'inscrito')
  })

  it.each(['withdrawn', 'disqualified'])('%s: es texto (no mueve el hándicap del equipo)', (st) => {
    pintar({ status: 'in_progress', players: [jugador({ status: st })] })
    expect(screen.queryByRole('button', { name: /Editar (índice|HCP)/ })).toBeNull()
  })

  it('torneo cerrado: es texto', () => {
    pintar({ status: 'closed' })
    expect(screen.queryByRole('button', { name: /Editar (índice|HCP)/ })).toBeNull()
    expect(screen.getByText('20.4')).toBeTruthy()
  })

  it.each([['whs', '+2.0'], ['raw', '+2']])('torneo cerrado (%s): un plus se lee con su «+», nunca «-2»', (modo, texto) => {
    pintar({ status: 'closed', players: [jugador({ handicap_at_registration: -2 })], over: { hcpCalcMode: modo } })
    expect(screen.getByText(texto)).toBeTruthy()
    expect(screen.queryByText(/^-2/)).toBeNull()
  })

  it('buscar o filtrar sale de la casilla abierta (guarda lo escrito)', () => {
    const muchos = Array.from({ length: 13 }, (_, i) => jugador({ id: `p${i}`, player_name: `J${i}` }))
    const { e } = pintar({ editor: { editingId: 'p1', editValue: '10' }, players: [...muchos, jugador({ id: 'w', player_name: 'W', status: 'withdrawn' })] })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar jugador' }), { target: { value: 'x' } })
    expect(e.salir).toHaveBeenCalledWith('p1', 'inscrito')
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
    expect(e.salir).toHaveBeenCalledTimes(2)
  })
})

describe('ListaDeInscritos — título', () => {
  it('cuenta los aprobados, no los retirados ni descalificados (igual que la hoja «Revisar e iniciar»)', () => {
    pintar({ players: [jugador(), jugador({ id: 'p2', player_name: 'Beto' }), jugador({ id: 'w', player_name: 'W', status: 'withdrawn' }), jugador({ id: 'd', player_name: 'D', status: 'disqualified' })] })
    expect(screen.getByRole('heading', { name: '2 inscritos' })).toBeTruthy()
  })
})

describe('ListaDeInscritos — HCP de juego (escribes uno, sale el otro)', () => {
  it('muestra el HCP a 18 con su tee, el mismo del motor', () => {
    pintar()
    const hcp = hcpVisibleDelInscrito(20.4, { tee_id: 'azul', categories: null, genero: 'M' }, TORNEO, TEES, [])
    expect(screen.getByRole('button', { name: `Editar HCP de Ana: ${hcp}` })).toBeTruthy()
  })

  it('tocar el HCP abre el editor en modo HCP, con la conversión al índice', () => {
    const { e } = pintar()
    fireEvent.click(screen.getByRole('button', { name: /^Editar HCP de Ana: / }))
    const [, , porHcp] = (e.startEdit as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(porHcp.actual).toBe(24)
    expect(porHcp.aIndice(24)).toBe(20.4)
  })

  it('sin los tees leídos no muestra un HCP (caería a la cancha)', () => {
    pintar({ over: { teesCargados: false } })
    expect(screen.queryByRole('button', { name: /^Editar HCP/ })).toBeNull()
  })

  it('torneo raw: una sola casilla, sin HCP derivado', () => {
    // Raw guarda el HCP mismo: la única casilla es la inscrita (y se llama HCP).
    pintar({ over: { hcpCalcMode: 'raw' } })
    expect(screen.getAllByRole('button', { name: /^Editar (índice|HCP)/ })).toHaveLength(1)
  })
})

describe('ListaDeInscritos — tee en la fila', () => {
  it('muestra el tee asignado y cambiarlo llama onTee', () => {
    const { c } = pintar()
    expect(screen.getByText('Azul', { selector: 'span' })).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: 'Tee de Ana' }), { target: { value: 'rojo' } })
    expect(c.onTee).toHaveBeenCalledWith('p1', 'rojo')
  })

  it('las opciones: primero cuál se aplica sin tee propio, después los tees de largo a corto, sin yardas ni slope', () => {
    pintar()
    const opciones = [...(screen.getByRole('combobox', { name: 'Tee de Ana' }) as HTMLSelectElement).options].map((o) => o.text)
    expect(opciones).toEqual(['El del torneo (Azul)', 'Azul', 'Rojo'])
  })

  it('un tee sin rating o slope se ve deshabilitado con su motivo (contaría como «sin tee»)', () => {
    pintar({ over: { courseTees: [...TEES, { id: 'blanco', nombre: 'Blanco', rating: null, slope: null, yardaje_total: 5900, genero: 'M' }] } })
    const opciones = [...(screen.getByRole('combobox', { name: 'Tee de Ana' }) as HTMLSelectElement).options]
    const blanco = opciones.find((o) => o.value === 'blanco')!
    expect(blanco.disabled).toBe(true)
    expect(blanco.text).toBe('Blanco · sin rating')
    expect(opciones.find((o) => o.value === 'rojo')!.disabled).toBe(false)
  })

  it('volver a la opción por defecto manda null (sin tee propio)', () => {
    const { c } = pintar()
    fireEvent.change(screen.getByRole('combobox', { name: 'Tee de Ana' }), { target: { value: '' } })
    expect(c.onTee).toHaveBeenCalledWith('p1', null)
  })

  it('sin tee propio muestra el heredado de su categoría', () => {
    pintar({ players: [jugador({ tee_id: null, genero: 'F', categories: { name: 'Damas', default_tee_color: 'Rojo', gender: null } })] })
    expect(screen.getByText('Rojo', { selector: 'span' })).toBeTruthy()
    expect((screen.getByRole('combobox', { name: 'Tee de Ana (sugerido)' }) as HTMLSelectElement).options[0].text).toBe('El de su categoría (Rojo)')
  })

  // Diseño v4 · 6: borde punteado = sugerido; lleno = elegido; «Elegir tee» en rojo y HCP «—» = ninguno le calza.
  it('sugerido, confirmado y sin tee se distinguen en el chip', () => {
    pintar({ players: [
      jugador({ id: 'a', player_name: 'Ana', tee_id: null, genero: 'F', categories: { name: 'Damas', default_tee_color: 'Rojo', gender: null } }),
      jugador({ id: 'b', player_name: 'Bea', tee_id: 'azul' }),
      jugador({ id: 'c', player_name: 'Caro', tee_id: null }),
    ], over: { torneoHcp: { ...TORNEO, tees: 'manual' } } })
    const chip = (n: string) => screen.getByRole('combobox', { name: new RegExp(`^Tee de ${n}`) }).closest('label') as HTMLElement
    expect(chip('Ana').dataset.tee).toBe('sugerido')
    expect(chip('Ana').style.border).toContain('dashed')
    expect(chip('Bea').dataset.tee).toBe('confirmado')
    expect(chip('Bea').style.border).toContain('solid')
    expect(chip('Caro').dataset.tee).toBe('sin_tee')
    expect(chip('Caro').textContent).toContain('Elegir tee')
    expect(chip('Caro').style.color).toBe('var(--error-fg)')
  })

  it('gross: el sin tee se ve en gris, no en rojo', () => {
    pintar({ players: [jugador({ tee_id: null })], over: { torneoHcp: { ...TORNEO, tees: 'manual' }, sinTeeSoloInforma: true } })
    const chip = screen.getByRole('combobox', { name: /^Tee de Ana/ }).closest('label') as HTMLElement
    expect(chip.dataset.tee).toBe('sin_tee')
    expect(chip.style.color).toBe('var(--text-2)')
    expect(chip.style.border).not.toContain('error')
  })

  it('«Confirmar los N sugeridos»: cuenta los pendientes que le pasa el panel y confirma en un toque', () => {
    const sugeridos = conSugeridos()
    pintar({ over: { sugeridos } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar los 2 sugeridos' }))
    expect(sugeridos.confirmar).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sin pendientes (nada sugerido, en juego o la inscripción esperando su cierre) no hay botón', () => {
    pintar()
    expect(screen.queryByRole('button', { name: /^Confirmar/ })).toBeNull()
  })

  it('rechazo: el mensaje real; tras un tope agotado, el botón queda deshabilitado (no se reintenta al tiro)', () => {
    pintar({ over: { sugeridos: conSugeridos({ error: 'Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.', enPausa: true }) } })
    expect(screen.getByRole('alert').textContent).toBe('Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.')
    expect((screen.getByRole('button', { name: 'Confirmar los 2 sugeridos' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('el torneo ya empezó (terminal): el botón se va pero el aviso queda a la vista', () => {
    pintar({ over: { sugeridos: { ...sinSugeridos, error: 'El torneo ya empezó. Recarga la página para ver los tees de cada jugador.' } } })
    expect(screen.queryByRole('button', { name: /^Confirmar/ })).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe('El torneo ya empezó. Recarga la página para ver los tees de cada jugador.')
  })

  it('mientras confirma: «Confirmando…» y los chips de tee no se tocan', () => {
    pintar({ over: { sugeridos: conSugeridos({ confirmando: true }) } })
    expect((screen.getByRole('button', { name: 'Confirmando…' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('combobox', { name: /^Tee de Ana/ }) as HTMLSelectElement).disabled).toBe(true)
  })

  it('sin tees editables (en juego, sin modo manual) no hay selector', () => {
    pintar({ over: { teeEditable: false } })
    expect(screen.queryByRole('combobox', { name: 'Tee de Ana' })).toBeNull()
  })
})

describe('ListaDeInscritos — copa', () => {
  // Inbox Juanjo 09-dic: el conteo por lado era información inútil (cada fila ya dice su equipo).
  it('no repite el conteo por lado («1 Junior · 1 Senior») junto al total', () => {
    const lados = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
    pintar({
      over: { lados },
      players: [jugador({ id: 'a', category_id: 'j' }), jugador({ id: 'b', category_id: 's' }), jugador({ id: 'c', category_id: 's', status: 'withdrawn' })],
    })
    expect(screen.queryByText(/1 Junior · 1 Senior/)).toBeNull()
    expect(screen.getByRole('heading', { name: '2 inscritos' })).toBeTruthy()
  })

  // Ensayo LB Open (7-dic): solo se veía el conteo; para saber de qué equipo era cada uno había que abrir la fila.
  // Diseño v4 · 6: la lista va agrupada por equipo (cuadrado, nombre y cuántos); los sin equipo, al final.
  it('agrupa por equipo con su color; sin equipo, al final', () => {
    const lados = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
    pintar({
      over: { lados },
      players: [
        jugador({ id: 'b', player_name: 'Bea', category_id: 's' }),
        jugador({ id: 'a', player_name: 'Ana', category_id: 'j' }),
        jugador({ id: 'c', player_name: 'Caro', category_id: null }),
      ],
    })
    const cabezas = screen.getAllByRole('rowheader')
    expect(cabezas.map((h) => h.textContent)).toEqual(['Junior', 'Senior', 'Sin equipo'])
    expect(cabezas[0].style.color).toBe('var(--copa-a-texto)')
    expect(cabezas[1].style.color).toBe('var(--copa-b-texto)')
    const nombres = screen.getAllByRole('button', { name: /^Opciones de/ }).map((b) => b.getAttribute('aria-label'))
    expect(nombres).toEqual(['Opciones de Ana', 'Opciones de Bea', 'Opciones de Caro'])
    expect(screen.queryByRole('button', { name: 'Opciones de Ana' })?.getAttribute('aria-expanded')).toBe('false')
  })

  it('fuera de una copa no hay chip de equipo', () => {
    pintar()
    expect(screen.queryByTestId('chip-equipo')).toBeNull()
  })

  it('el equipo se elige al abrir la fila', () => {
    const cats = [{ id: 'j', name: 'Junior' }, { id: 's', name: 'Senior' }] as ContextoDeFila['categories']
    const { c } = pintar({ over: { categories: cats, rotuloCategoria: 'Equipo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Opciones de Ana' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Equipo de Ana' }), { target: { value: 's' } })
    expect(c.onCategoria).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 's')
  })
})

// Revisión #1012: el select «Grupo» ofrecía matches llenos o con el equipo del inscrito ya puesto (el inicio los rechaza).
describe('ListaDeInscritos — select «Grupo» de la fila', () => {
  const lados = { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } }
  const grupo = (id: string, name: string, ids: string[]) => ({
    id, name, tee_time: null, sort_order: 0, ronda_libre_id: null,
    players: ids.map((player_id) => ({ id: `gp-${player_id}`, player_id, playerName: player_id })),
  })
  it('los grupos llenos o con su equipo ya puesto se ven, marcados y deshabilitados', () => {
    const players = [
      jugador({ id: 'a', player_name: 'Ana', category_id: 'j' }),
      jugador({ id: 'j2', category_id: 'j' }), jugador({ id: 's1', category_id: 's' }), jugador({ id: 's2', category_id: 's' }),
      jugador({ id: 'jp', category_id: 'j', status: 'pending' }),
    ]
    const groups = [grupo('m1', 'Match 1', ['j2']), grupo('m2', 'Match 2', ['s1', 's2']), grupo('m3', 'Match 3', ['s1']), grupo('m4', 'Match 4', ['jp'])]
    pintar({
      players: [players[0]],
      over: {
        lados, groups,
        grupoNoDisponible: (id, g) => motivoGrupoNoDisponible(players.find((p) => p.id === id)!, g, players, 2, lados),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Opciones de Ana' }))
    const opciones = [...(screen.getByRole('combobox', { name: 'Grupo de Ana' }) as HTMLSelectElement).options]
    expect(opciones.map((o) => [o.textContent, o.disabled])).toEqual([
      ['Sin grupo', false],
      ['Match 1 (ya tiene Junior)', true],
      ['Match 2 (lleno)', true],
      ['Match 3', false],
      // Un Junior pendiente no juega: no le quita el lugar a Ana.
      ['Match 4', false],
    ])
  })
})

// Inbox Juanjo 09-dic: el nueve va bajo la casilla del HCP de cada inscrito, en cursiva, y no en el rótulo de la columna.
describe('ListaDeInscritos — el nueve del HCP (copa de 9)', () => {
  const FRONT = { ...TORNEO, escala: { hoyos: 9 as const, hoyoInicio: 1 as const } }
  const BACK = { ...TORNEO, escala: { hoyos: 9 as const, hoyoInicio: 10 as const } }
  const dos = [jugador({ id: 'a', player_name: 'Ana' }), jugador({ id: 'b', player_name: 'Bea' })]

  it('WHS del 1 al 9: «Front 9» en cursiva bajo cada casilla HCP, no en el rótulo de la columna', () => {
    pintar({ over: { torneoHcp: FRONT }, players: dos })
    const marcas = screen.getAllByTestId('escala-del-hcp')
    expect(marcas.map((m) => m.textContent)).toEqual(['Front 9', 'Front 9'])
    expect(marcas[0].style.fontStyle).toBe('italic')
    expect(screen.queryByText(/9 hoyos/)).toBeNull()
  })

  it('WHS del 10 al 18: «Back 9»', () => {
    pintar({ over: { torneoHcp: BACK }, players: dos })
    expect(screen.getAllByTestId('escala-del-hcp').map((m) => m.textContent)).toEqual(['Back 9', 'Back 9'])
  })

  it('raw: no hay HCP de los 9 hoyos, así que no se nombra el nueve', () => {
    pintar({ over: { torneoHcp: FRONT, hcpCalcMode: 'raw' }, players: dos })
    expect(screen.queryByTestId('escala-del-hcp')).toBeNull()
    expect(screen.queryByText(/Front 9|Back 9|9 hoyos/)).toBeNull()
  })

  it('a 18 hoyos no hay aclaración', () => {
    pintar({ players: dos })
    expect(screen.queryByTestId('escala-del-hcp')).toBeNull()
    expect(screen.queryByText(/Front 9|Back 9|9 hoyos/)).toBeNull()
  })
})
