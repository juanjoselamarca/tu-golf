// La vista de la llave en pantalla: abre en la ronda en juego, el botón de cada cruce lleva a la ronda siguiente y
// tocar un cruce con hoyos abre su tira. Los textos de cada fila los fija `llave-texto.test.ts`.
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { CruceEnVivo, LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { llaveDeEjemplo } from '@/lib/torneo/datos-de-ejemplo'
import { armarLlave, filasDeLaLlave } from '@/golf/torneo/llave'
import { llaveEnVivoDesdeLosCruces } from '@/lib/data/tournaments/llave-en-vivo'
import LlaveDeMatchPlay, { COPY_LLAVE_SIN_ARMAR, LlaveSinArmar } from './LlaveDeMatchPlay'

const ANA = { id: 'p1', nombre: 'Ana Rojas', siembra: 1 }
const BEA = { id: 'p2', nombre: 'Bea Soto', siembra: 2 }
const base = (c: Partial<CruceEnVivo>): CruceEnVivo => ({ ronda: 1, posicion: 0, a: ANA, b: BEA, ganador: null, decision: null, resultado: null, groupId: `g${c.posicion ?? 0}`, estado: 'sin_empezar', match: null, ...c })

const EN_JUEGO: LlaveEnVivo = {
  tamano: 4, campeon: null,
  rondas: [
    { ronda: 1, nombre: 'Semifinal', cruces: [
      base({ groupId: 'g1', estado: 'en_juego', match: { a: 'p1', b: 'p2', marcador: '1 UP', lider: 'a', jugados: 1, alCerrar: null, hoyos: [
        { numero: 1, par: 4, golpesA: 4, golpesB: 5, recibeA: 0, recibeB: 0, resultado: 'won_a', estado: 1, trasElCierre: false },
        { numero: 2, par: 4, golpesA: null, golpesB: null, recibeA: 0, recibeB: 0, resultado: 'not_played', estado: 1, trasElCierre: false },
      ] } }),
      base({ posicion: 1, a: { id: 'p3', nombre: 'Cata Díaz', siembra: 3 }, b: { id: 'p4', nombre: 'Dani Paz', siembra: 4 } }),
    ] },
    { ronda: 2, nombre: 'Final', cruces: [base({ ronda: 2, a: null, b: null, groupId: null, estado: 'por_definir' })] },
  ],
}

describe('LlaveDeMatchPlay', () => {
  it('abre en la ronda en juego, con su punto en vivo', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    expect(screen.getByTestId('llave-pestana-1').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('llave-en-juego-1')).toBeTruthy()
    expect(screen.getByTestId('llave-resumen').textContent).toBe('0 de 2 terminados · 1 en juego')
  })
  it('tocar el cruce en juego abre y cierra su tira hoyo a hoyo', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    const fila = screen.getAllByTestId('fila-del-cruce')[0]
    fireEvent.click(fila)
    expect(screen.getByTestId('tira-del-cruce')).toBeTruthy()
    expect(fila.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(fila)
    expect(screen.queryByTestId('tira-del-cruce')).toBeNull()
  })
  it('el botón del cruce lleva a la ronda siguiente', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    fireEvent.click(screen.getAllByTestId('cruce-siguiente')[0])
    expect(screen.getByTestId('llave-pestana-2').getAttribute('aria-selected')).toBe('true')
    expect(screen.getAllByTestId('cruce-por-definir')[0].textContent).toBe('A. Rojas o B. Soto')
  })
  it('sin campeón no hay bloque de campeón; antes de iniciar no hay resumen ni cruces que se abran', () => {
    render(<LlaveDeMatchPlay llave={llaveDeEjemplo()} />)
    expect(screen.queryByTestId('llave-campeon')).toBeNull()
    expect(screen.queryByTestId('llave-resumen')).toBeNull()
    expect(screen.getAllByTestId('fila-del-cruce').every((f) => f.tagName !== 'BUTTON')).toBe(true)
  })
  it('?match=: llega a la ronda del cruce con el cruce abierto y «Ver la tarjeta»', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} matchInicial="g1" tarjetaDelMatch="ABCD12" />)
    expect(screen.getByTestId('llave-pestana-1').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('tira-del-cruce')).toBeTruthy()
    expect(screen.getByTestId('cruce-ver-tarjeta').getAttribute('href')).toBe('/ronda-libre/ABCD12')
  })
  it('?match= de un grupo que no está en la llave: se ignora', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} matchInicial="otro" tarjetaDelMatch="ABCD12" />)
    expect(screen.queryByTestId('tira-del-cruce')).toBeNull()
  })
  it('con una tira abierta la vista no salta de ronda cuando el polling mueve la ronda en juego', () => {
    const { rerender } = render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    fireEvent.click(screen.getAllByTestId('fila-del-cruce')[0])
    const avanzada: LlaveEnVivo = {
      ...EN_JUEGO,
      rondas: [
        { ...EN_JUEGO.rondas[0], cruces: EN_JUEGO.rondas[0].cruces.map((c) => (c.posicion === 0 ? c : { ...c, estado: 'decidido', ganador: 'p3', decision: 'jugado' })) },
        { ...EN_JUEGO.rondas[1], cruces: [{ ...EN_JUEGO.rondas[1].cruces[0], a: { id: 'p5', nombre: 'Eva Luna', siembra: 5 }, b: { id: 'p3', nombre: 'Cata Díaz', siembra: 3 }, estado: 'en_juego' }] },
      ],
    }
    rerender(<LlaveDeMatchPlay llave={avanzada} />)
    expect(screen.getByTestId('llave-pestana-1').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('tira-del-cruce')).toBeTruthy()
  })
  it('una sola ronda (la Final): sin pestañas', () => {
    const final: LlaveEnVivo = { tamano: 2, campeon: null, rondas: [{ ronda: 1, nombre: 'Final', cruces: [base({})] }] }
    render(<LlaveDeMatchPlay llave={final} />)
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByRole('region', { name: 'Final' })).toBeTruthy()
  })
  it('el bye es una línea: nombre a la izquierda, «bye» a la derecha, sin lado vacío', () => {
    render(<LlaveDeMatchPlay llave={llaveDeEjemplo()} />)
    const bye = screen.getAllByTestId('fila-del-cruce').find((f) => f.dataset.estado === 'bye')!
    expect(bye.querySelector('[data-testid^="cruce-lado-"]')).toBeNull()
    expect(bye.textContent).toMatch(/bye$/)
  })
  it('?match= de un cruce que la llave ya avanzó (decidido, sin tira): «Ver la tarjeta» igual está', () => {
    const decidida: LlaveEnVivo = { ...EN_JUEGO, rondas: [{ ...EN_JUEGO.rondas[0], cruces: EN_JUEGO.rondas[0].cruces.map((c) => (c.groupId === 'g1' ? { ...c, estado: 'decidido', ganador: c.a?.id ?? null, decision: 'jugado', match: null } : c)) }, EN_JUEGO.rondas[1]] }
    render(<LlaveDeMatchPlay llave={decidida} matchInicial="g1" tarjetaDelMatch="ABCD12" />)
    expect(screen.queryByTestId('tira-del-cruce')).toBeNull()
    expect(screen.getByTestId('cruce-ver-tarjeta').getAttribute('href')).toBe('/ronda-libre/ABCD12')
  })
  it('accion: lo que el panel pone bajo cada cruce', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} accion={(f) => <span data-testid="accion">{f.clave}</span>} />)
    expect(screen.getAllByTestId('accion').length).toBeGreaterThan(0)
  })
  it('?match= que llega tarde no pisa lo que quien mira ya eligió', () => {
    const sinPedido: LlaveEnVivo = { ...EN_JUEGO, rondas: [{ ...EN_JUEGO.rondas[0], cruces: EN_JUEGO.rondas[0].cruces.map((c) => ({ ...c, groupId: c.groupId === 'g1' ? 'gx' : c.groupId })) }, EN_JUEGO.rondas[1]] }
    const { rerender } = render(<LlaveDeMatchPlay llave={sinPedido} matchInicial="g1" />)
    fireEvent.click(screen.getByTestId('llave-pestana-2'))
    rerender(<LlaveDeMatchPlay llave={EN_JUEGO} matchInicial="g1" tarjetaDelMatch="T1" />)
    expect(screen.getByTestId('llave-pestana-2').getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByTestId('tira-del-cruce')).toBeNull()
    fireEvent.click(screen.getByTestId('llave-pestana-1'))
    fireEvent.click(screen.getAllByTestId('fila-del-cruce').find((f) => f.getAttribute('aria-expanded') != null)!)
    // Si lo abre a mano, el botón de la tarjeta del cruce pedido sí está.
    expect(screen.getByTestId('cruce-ver-tarjeta')).toBeTruthy()
  })
  it('?match= que llega tarde sin que se haya tocado nada: abre el cruce', () => {
    const sinPedido: LlaveEnVivo = { ...EN_JUEGO, rondas: [{ ...EN_JUEGO.rondas[0], cruces: EN_JUEGO.rondas[0].cruces.map((c) => ({ ...c, groupId: c.groupId === 'g1' ? 'gx' : c.groupId })) }, EN_JUEGO.rondas[1]] }
    const { rerender } = render(<LlaveDeMatchPlay llave={sinPedido} matchInicial="g1" />)
    rerender(<LlaveDeMatchPlay llave={EN_JUEGO} matchInicial="g1" />)
    expect(screen.getByTestId('tira-del-cruce')).toBeTruthy()
  })
  it('llave de 64 con 40 inscritos: los 24 bye en una fila que se despliega', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `j${i + 1}`)
    const cruces = filasDeLaLlave(armarLlave(ids)).map((f) => ({ ...f, id: `c-${f.ronda}-${f.posicion}`, resultado: null, groupId: null }))
    const l = llaveEnVivoDesdeLosCruces({ cruces, nombres: new Map(ids.map((id, i) => [id, `Jugador ${i + 1}`])), matches: new Map(), conDetalle: true })
    render(<LlaveDeMatchPlay llave={l} />)
    const boton = screen.getByTestId('llave-byes')
    expect(boton.textContent).toBe('24 pasan con bye')
    expect(screen.getAllByTestId('fila-del-cruce')).toHaveLength(8)
    fireEvent.click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByTestId('fila-del-cruce')).toHaveLength(32)
  })
  it('llave de 12: los 4 bye a la vista, sin fila colapsada', () => {
    render(<LlaveDeMatchPlay llave={llaveDeEjemplo()} />)
    expect(screen.queryByTestId('llave-byes')).toBeNull()
  })
  it('llave sin armar: el estado vacío', () => {
    render(<LlaveSinArmar />)
    expect(screen.getByTestId('llave-sin-armar').textContent).toBe(COPY_LLAVE_SIN_ARMAR)
  })
})
