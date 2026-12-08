// Edición inline del handicap de inscripción (tab Resumen del organizador).
//
// El rango lo decide la fuente única `@/golf/handicap-index-range`: índice
// (−10..54) en WHS; en los torneos raw, la imagen de ese rango por la fórmula
// de la cancha (ahí la columna guarda un course handicap). El `value < 0` que
// estaba a mano en el hook rechazaba a los jugadores PLUS: a un índice +2 (−2)
// el organizador no podía asignarle su handicap, y el toast le decía "entre 0 y
// 54" — un rango que la app no usa en ninguna otra puerta.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { renderHook } from '@testing-library/react'
import { MENSAJE_INDICE_FUERA_DE_RANGO } from '@/golf/handicap-index-range'
import { HandicapCambiadoError, HandicapNoGuardadoError, type ScoringCourse } from '@/lib/data/tournaments/scoring'

const updatePlayerHandicap = vi.fn(async (...args: unknown[]) => ({ value: args[2] as number, tarjetaPendiente: false }))
const showWarning = vi.fn()
const showError = vi.fn()
const showSuccess = vi.fn()

vi.mock('@/lib/data/tournaments/scoring', async (orig) => ({
  HandicapCambiadoError: (await orig<typeof import('@/lib/data/tournaments/scoring')>()).HandicapCambiadoError,
  HandicapNoGuardadoError: (await orig<typeof import('@/lib/data/tournaments/scoring')>()).HandicapNoGuardadoError,
  updatePlayerHandicap: (...args: unknown[]) => updatePlayerHandicap(...(args as [])),
}))
vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ showWarning, showError, showSuccess }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useHcpEditor } from './useHcpEditor'

const CANCHA: ScoringCourse = { id: 'c1', nombre: 'Cancha', par_total: 72, slope_rating: 130, course_rating: 73.5 }

interface Torneo {
  hcpCalcMode?: string | null
  course?: ScoringCourse | null
}

/** Edita el handicap del jugador `p1` con el texto `texto` y devuelve el hook. */
async function editar(texto: string, { hcpCalcMode = 'whs', course = null }: Torneo = {}, actual: number | null = null) {
  const onSaved = vi.fn()
  const onConflicto = vi.fn()
  const { result } = renderHook(() => useHcpEditor({ slug: 'mi-torneo', onSaved, hcpCalcMode, course, onConflicto }))
  act(() => result.current.startEdit('p1', actual))
  act(() => result.current.setEditValue(texto))
  await act(async () => {
    await result.current.save('p1')
  })
  return { onSaved, onConflicto, result }
}

beforeEach(() => {
  updatePlayerHandicap.mockClear()
  showWarning.mockClear()
  showError.mockClear()
  showSuccess.mockClear()
})

describe('useHcpEditor', () => {
  it.each([['12.4', 12.4], ['', null]])('salir sin cambiar nada (%j) cierra sin guardar ni avisar', async (texto, actual) => {
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', actual))
    expect(result.current.editValue).toBe(texto)
    act(() => result.current.salir('p1'))
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
    expect(result.current.editingId).toBeNull()
  })

  it.each(['--', '—'])('LB-41: casilla que abrió vacía y quedó con la marca %j: salir cierra sin guardar ni avisar', (marca) => {
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', null))
    act(() => result.current.setEditValue(marca))
    act(() => result.current.salir('p1'))
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
    expect(result.current.editingId).toBeNull()
  })

  // Copa de 9 (revisión #1024): el HCP de 9 se convierte a índice con la inversa redondeada. Enfocar la casilla del HCP y
  // salir sin tocar nada NO puede reescribir el índice (14,3 → HCP 8 → índice 14,2 sería un cambio silencioso).
  it('casilla del HCP: enfocar y salir sin cambiar nada no reescribe el índice inscrito', async () => {
    const aIndice = vi.fn((h: number) => h * 2 - 1.8)
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 14.3, { actual: 8, aIndice }))
    expect(result.current.editValue).toBe('8')
    await act(async () => { result.current.salir('p1', 'hcp') })
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(aIndice).not.toHaveBeenCalled()
    expect(result.current.editingId).toBeNull()
  })

  it('salir con el número cambiado guarda', async () => {
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 12.4))
    act(() => result.current.setEditValue('10'))
    await act(async () => { result.current.salir('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledWith('s', 'p1', 10, 12.4, expect.anything())
  })

  it('confirmar (Enter) el mismo número lo re-guarda: el servidor re-propaga a tarjeta y equipo', async () => {
    const { onSaved } = await editar('12.4', {}, 12.4)
    expect(updatePlayerHandicap).toHaveBeenCalledWith('mi-torneo', 'p1', 12.4, 12.4, expect.anything())
    expect(onSaved).toHaveBeenCalledWith('p1', 12.4)
  })

  it('tabla de SI pendiente: reintenta una vez con el valor guardado; si sale, avisa éxito', async () => {
    updatePlayerHandicap.mockResolvedValueOnce({ value: 10, tarjetaPendiente: true })
    await editar('10', {}, 12.4)
    expect(updatePlayerHandicap.mock.calls.map((c) => c.slice(2, 4))).toEqual([[10, 12.4], [10, 10]])
    expect(showSuccess).toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
  })

  it.each([
    ['sigue pendiente', () => updatePlayerHandicap.mockResolvedValueOnce({ value: 10, tarjetaPendiente: true })],
    ['el reintento falla', () => updatePlayerHandicap.mockRejectedValueOnce(new Error('red'))],
  ])('tabla de SI pendiente y %s: queda guardado y lo dice', async (_caso, segundo) => {
    updatePlayerHandicap.mockResolvedValueOnce({ value: 10, tarjetaPendiente: true })
    segundo()
    const { onSaved } = await editar('10', {}, 12.4)
    expect(onSaved).toHaveBeenCalledWith('p1', 10)
    expect(showWarning).toHaveBeenCalledWith('Índice guardado, falta su tarjeta', expect.any(String))
    expect(showSuccess).not.toHaveBeenCalled()
  })

  it.each([
    ['-2', -2],
    ['-2.4', -2.4],
    ['-10', -10],
    ['0', 0],
    ['12.4', 12.4],
    ['54', 54],
  ])('guarda %s como %p (incluye los PLUS, que el rango viejo 0..54 rechazaba)', async (texto, valor) => {
    const { onSaved } = await editar(texto)
    expect(updatePlayerHandicap).toHaveBeenCalledWith('mi-torneo', 'p1', valor, null, expect.objectContaining({ guarda: 'indice' }))
    expect(onSaved).toHaveBeenCalledWith('p1', valor)
    expect(showWarning).not.toHaveBeenCalled()
  })

  // Revisión del PR #720: el mensaje decía "+10 (plus)" y el hook rechazaba "+2".
  it.each([
    ['+2', -2],
    ['+2.4', -2.4],
    ['18,5', 18.5],
  ])('acepta la notación del golf y la coma: %s → %p', async (texto, valor) => {
    const { onSaved } = await editar(texto)
    expect(onSaved).toHaveBeenCalledWith('p1', valor)
    expect(showWarning).not.toHaveBeenCalled()
  })

  it.each(['55', '54.1', '-10.1', '-59', '60'])(
    'WHS: rechaza %p sin tocar la base, con el mensaje canónico',
    async (texto) => {
      const { onSaved } = await editar(texto, {}, 12.4)
      expect(updatePlayerHandicap).not.toHaveBeenCalled()
      expect(onSaved).not.toHaveBeenCalled()
      expect(showWarning).toHaveBeenCalledWith('Índice inválido', MENSAJE_INDICE_FUERA_DE_RANGO)
    },
  )

  it.each(['abc', ''])('WHS: %p no es un número: no toca la base y dice cómo se escribe', async (texto) => {
    const { onSaved } = await editar(texto, {}, 12.4)
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Índice inválido', 'Escribe un número (12.4, o +2 si es plus).')
  })

  // Revisión del PR #720 (P2): en raw la columna guarda el COURSE HANDICAP, que
  // con slope 130 y CR−par +1,5 llega a 64 para un índice 54. Rechazarlo con
  // "máximo 54" era rechazar a un jugador legítimo con el toast genérico.
  describe('torneo raw: la columna guarda el course handicap', () => {
    it('acepta un course handicap mayor que 54 dentro de la fórmula de la cancha', async () => {
      const { onSaved } = await editar('60', { hcpCalcMode: 'raw', course: CANCHA })
      expect(onSaved).toHaveBeenCalledWith('p1', 60)
      expect(updatePlayerHandicap).toHaveBeenCalledWith(
        'mi-torneo',
        'p1',
        60,
        null,
        expect.objectContaining({ guarda: 'course_handicap', max: 64 }),
      )
    })

    it('rechaza lo que ni un índice 54 produce en esa cancha, y el toast dice el rango real', async () => {
      await editar('65', { hcpCalcMode: 'raw', course: CANCHA })
      expect(updatePlayerHandicap).not.toHaveBeenCalled()
      const mensaje = showWarning.mock.calls[0][1] as string
      expect(mensaje).toContain('handicap de cancha')
      expect(mensaje).toContain('64')
    })

    it('sin cancha creíble vuelve al rango de índice', async () => {
      await editar('60', { hcpCalcMode: 'raw', course: null })
      expect(updatePlayerHandicap).not.toHaveBeenCalled()
      expect(showWarning).toHaveBeenCalled()
    })
  })

  // A los invitados la ruta de players les guarda el índice sin convertir: en una
  // cancha fácil la imagen del rango (−12..47) dejaba afuera a un índice 50.
  it('torneo raw en cancha fácil: acepta el índice que la ruta de invitados guarda sin convertir', async () => {
    const facil: ScoringCourse = { ...CANCHA, slope_rating: 105, course_rating: 69 }
    const { onSaved } = await editar('50', { hcpCalcMode: 'raw', course: facil })
    expect(onSaved).toHaveBeenCalledWith('p1', 50)
  })

  it('abre el editor con el plus como se muestra ("+2.0" en WHS, "+2" en raw), no como lo guarda la base', () => {
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', -2))
    expect(result.current.editValue).toBe('+2.0')
    act(() => result.current.startEdit('p1', null))
    expect(result.current.editValue).toBe('')
    const raw = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'raw', course: null, onConflicto: vi.fn() }))
    act(() => raw.result.current.startEdit('p1', -2))
    expect(raw.result.current.editValue).toBe('+2')
  })

  it('el mensaje del toast no promete un rango que la app no valida', async () => {
    await editar('99')
    expect(showWarning).toHaveBeenCalledWith(
      'Índice inválido',
      expect.stringContaining('54'),
    )
    // El rango viejo "entre 0 y 54" mentía: −10..54 es el que valida el resto.
    expect(showWarning.mock.calls[0][1]).not.toBe('Debe ser un número entre 0 y 54.')
  })

  it('un error de la base muestra el toast de error y no llama a onSaved', async () => {
    updatePlayerHandicap.mockRejectedValueOnce(new Error('rls'))
    const { onSaved } = await editar('12')
    expect(onSaved).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalled()
  })

  // Pieza C: la ruta exige el valor que el organizador vio; si otro cambio llegó primero, 409.
  // Revisión Fable P1-2: la columna es numeric(4,1).
  it('más de un decimal: aviso y no llama a la ruta', async () => {
    const { onSaved } = await editar('12.45')
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Índice inválido', expect.stringMatching(/un decimal/))
  })

  it('onSaved recibe el valor que devolvió la ruta, no el tipeado', async () => {
    updatePlayerHandicap.mockResolvedValueOnce({ value: 12.5, tarjetaPendiente: false })
    const { onSaved } = await editar('12.4')
    expect(onSaved).toHaveBeenCalledWith('p1', 12.5)
  })

  // Revisión Fable P2-2: el toast dice lo que dijo el servidor (rango, 429).
  it('rechazo con mensaje del servidor: ese mensaje en el toast', async () => {
    updatePlayerHandicap.mockRejectedValueOnce(new HandicapNoGuardadoError('Demasiados cambios seguidos.'))
    await editar('12')
    expect(showError).toHaveBeenCalledWith('No se guardó', 'Demasiados cambios seguidos.')
  })

  // Revisión Fable P1-1: blur + Enter = un solo PUT.
  it('dos save seguidos mientras el primero está en vuelo: una sola llamada', async () => {
    let soltar: (v: { value: number; tarjetaPendiente: boolean }) => void = () => {}
    updatePlayerHandicap.mockImplementationOnce(() => new Promise((r) => { soltar = r }))
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 10))
    act(() => result.current.setEditValue('12'))
    let primero: Promise<void> = Promise.resolve()
    act(() => { primero = result.current.save('p1') })
    expect(result.current.guardando.has('p1')).toBe(true)
    await act(async () => { await result.current.save('p1') })
    await act(async () => { soltar({ value: 12, tarjetaPendiente: false }); await primero })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(1)
    expect(result.current.guardando.size).toBe(0)
  })

  it('manda como esperado el valor con que se abrió el editor', async () => {
    await editar('12', {}, 9.5)
    expect(updatePlayerHandicap).toHaveBeenCalledWith('mi-torneo', 'p1', 12, 9.5, expect.anything())
  })

  it('409 (otro cambio llegó primero): toast de aviso, recarga y no llama a onSaved', async () => {
    updatePlayerHandicap.mockRejectedValueOnce(new HandicapCambiadoError('409'))
    const { onSaved, onConflicto } = await editar('12', {}, 9.5)
    expect(onSaved).not.toHaveBeenCalled()
    expect(onConflicto).toHaveBeenCalledTimes(1)
    expect(showWarning).toHaveBeenCalledWith('Otro cambio llegó primero', expect.any(String))
    expect(showError).not.toHaveBeenCalled()
  })

  it('índice → HCP del mismo jugador con el índice guardándose: el HCP manda como esperado lo recién guardado (sin 409 falso)', async () => {
    let soltar: (v: { value: number; tarjetaPendiente: boolean }) => void = () => {}
    updatePlayerHandicap.mockClear()
    updatePlayerHandicap.mockImplementationOnce(() => new Promise((r) => { soltar = r }))
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 10))
    act(() => result.current.setEditValue('12'))
    act(() => result.current.startEdit('p1', 10, { actual: 14, aIndice: (h) => h + 2 }))
    expect(result.current.campo).toBe('hcp')
    await act(async () => { soltar({ value: 12, tarjetaPendiente: false }) })
    act(() => result.current.setEditValue('15'))
    await act(async () => { await result.current.save('p1', 'hcp') })
    expect(updatePlayerHandicap).toHaveBeenLastCalledWith('s', 'p1', 17, 12, expect.anything())
  })

  it('abrir otra fila sin blur (iPhone) guarda la anterior una sola vez, aunque el blur llegue después', async () => {
    updatePlayerHandicap.mockClear()
    updatePlayerHandicap.mockResolvedValueOnce({ value: 12, tarjetaPendiente: false })
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 10))
    act(() => result.current.setEditValue('12'))
    const salirDeP1 = result.current.salir
    await act(async () => { result.current.startEdit('p2', 20); salirDeP1('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(1)
    expect(updatePlayerHandicap).toHaveBeenCalledWith('s', 'p1', 12, 10, expect.anything())
    expect(result.current.editingId).toBe('p2')
    // Con p1 ya guardado, un blur tardío suyo no puede guardarle el texto de p2.
    act(() => result.current.setEditValue('25'))
    await act(async () => { result.current.salir('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(1)
    expect(result.current.editingId).toBe('p2')
  })

  it('con la tarjeta pendiente, salir sin cambiar el texto reintenta; resuelta, solo cierra', async () => {
    updatePlayerHandicap
      .mockResolvedValueOnce({ value: 12, tarjetaPendiente: true })
      .mockResolvedValueOnce({ value: 12, tarjetaPendiente: true })
    const { result } = renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
    act(() => result.current.startEdit('p1', 10))
    act(() => result.current.setEditValue('12'))
    await act(async () => { await result.current.save('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(2)
    // El blur de la casilla que se desmonta al guardar no vuelve a guardar.
    await act(async () => { result.current.salir('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(2)
    act(() => result.current.startEdit('p1', 12))
    await act(async () => { result.current.salir('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(3)
    act(() => result.current.startEdit('p1', 12))
    await act(async () => { result.current.salir('p1') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(3)
  })
})

describe('useHcpEditor — dos casillas por jugador (índice y HCP)', () => {
  // HCP = índice + 4 (conversión de juguete): lo que importa es QUÉ conversión usa cada guardado.
  const porHcp = { actual: 14, aIndice: (h: number) => h - 4 }
  const editor = () => renderHook(() => useHcpEditor({ slug: 's', onSaved: vi.fn(), hcpCalcMode: 'whs', course: null, onConflicto: vi.fn() }))
  beforeEach(() => { updatePlayerHandicap.mockClear(); showWarning.mockClear() })

  it('escribir el índice y tocar su HCP sin blur (iPhone) guarda el índice escrito, una vez, tal cual', async () => {
    const { result } = editor()
    act(() => result.current.startEdit('p1', 10))
    act(() => result.current.setEditValue('12'))
    const blurDelIndice = result.current.salir
    await act(async () => { result.current.startEdit('p1', 10, porHcp) })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(1)
    // 12,0 y no «el índice que da HCP 12» (8): la conversión del HCP no se le aplica al índice.
    expect(updatePlayerHandicap).toHaveBeenCalledWith('s', 'p1', 12, 10, expect.anything())
    expect(result.current.campo).toBe('hcp')
    // El blur tardío de la casilla del índice (al desmontarse) no guarda la del HCP recién abierta.
    act(() => result.current.setEditValue('20'))
    await act(async () => { blurDelIndice('p1', 'inscrito') })
    expect(updatePlayerHandicap).toHaveBeenCalledTimes(1)
  })

  it('al abrir el HCP del mismo jugador sin haber escrito nada, no guarda nada', async () => {
    const { result } = editor()
    act(() => result.current.startEdit('p1', 10))
    await act(async () => { result.current.startEdit('p1', 10, porHcp) })
    expect(updatePlayerHandicap).not.toHaveBeenCalled()
    expect(result.current.editingId).toBe('p1')
    expect(result.current.campo).toBe('hcp')
  })

  it('el HCP guarda con SU conversión aunque después se abra la casilla del índice', async () => {
    const { result } = editor()
    act(() => result.current.startEdit('p1', 10, porHcp))
    act(() => result.current.setEditValue('16'))
    await act(async () => { result.current.startEdit('p1', 10) })
    expect(updatePlayerHandicap).toHaveBeenCalledWith('s', 'p1', 12, 10, expect.anything())
    expect(result.current.campo).toBe('inscrito')
    expect(result.current.editValue).toBe('10.0')
  })
})

// Ensayo LB Open (7-dic): editar el índice de alguien con «--» y escribir «12.0» dio «Índice inválido».
describe('useHcpEditor — índice vacío («--»)', () => {
  it.each(['12.0', '12,0', ' 12 '])('"%s" guarda 12', async (texto) => {
    const { onSaved } = await editar(texto)
    expect(showWarning).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalledWith('p1', 12)
  })

  it.each(['--2', '—2', '2 5'])('"%s" no se guarda (no se adivina un plus ni se juntan cifras)', async (texto) => {
    const { onSaved } = await editar(texto)
    expect(onSaved).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Índice inválido', 'Escribe un número (12.4, o +2 si es plus).')
  })

  it('lo que no es número dice cómo se escribe, no un rango', async () => {
    const { onSaved } = await editar('abc')
    expect(onSaved).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Índice inválido', 'Escribe un número (12.4, o +2 si es plus).')
  })
})
