import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { RevisarEIniciarSheet } from './RevisarEIniciarSheet'
import type { ListaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'

const lista = (bloquea: boolean): ListaDeChequeoDeInicio => ({
  motivo: bloquea ? 'Falta el anotador de "Match 2".' : null,
  resumen: '12 jugadores · 6 matches',
  sinIndiceIds: [], unidad: { uno: 'match', varios: 'matches' },
  items: [
    { clave: 'indice_y_tee', ok: true, bloquea: false, titulo: 'Índice y tee de todos', detalle: null, pestana: 'inscritos' },
    { clave: 'todos_en_salida', ok: true, bloquea: false, titulo: 'Todos con salida', detalle: null, pestana: 'inscritos' },
    { clave: 'matches_completos', ok: true, bloquea: false, titulo: '6 matches completos', detalle: null, pestana: 'inscritos' },
    bloquea
      ? { clave: 'anotador', ok: false, bloquea: true, titulo: 'Falta anotador', detalle: 'Falta el anotador de "Match 2".', pestana: 'grupos' }
      : { clave: 'anotador', ok: true, bloquea: false, titulo: 'Anotador en cada grupo', detalle: null, pestana: 'grupos' },
  ],
})

const montar = (l: ListaDeChequeoDeInicio | null, extra: Partial<Parameters<typeof RevisarEIniciarSheet>[0]> = {}) => {
  const props = { abierto: true, onCerrar: vi.fn(), lista: l, ocupado: false, onElegir: vi.fn(), onIniciar: vi.fn(), ...extra }
  render(<RevisarEIniciarSheet {...props} />)
  return props
}
const botonIniciar = () => screen.getByRole('button', { name: 'Iniciar torneo' }) as HTMLButtonElement

describe('RevisarEIniciarSheet', () => {
  it('todo listo: resumen, ítems con check y el botón inicia', () => {
    const p = montar(lista(false))
    expect(screen.getByText('12 jugadores · 6 matches')).toBeTruthy()
    expect(screen.getAllByRole('img', { name: 'Listo' })).toHaveLength(4)
    expect(screen.queryByRole('button', { name: /^Elegir/ })).toBeNull()
    fireEvent.click(botonIniciar())
    expect(p.onIniciar).toHaveBeenCalled()
  })

  it('con algo que bloquea: el botón queda gris y «Elegir» lleva a la pestaña', () => {
    const p = montar(lista(true))
    expect(botonIniciar().disabled).toBe(true)
    expect(screen.getByRole('img', { name: 'Falta' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Elegir: Falta anotador' }))
    expect(p.onElegir).toHaveBeenCalledWith('grupos')
  })

  it('sin la lista (grupos sin leer) no deja iniciar', () => {
    montar(null)
    expect(screen.getByText('Revisando…')).toBeTruthy()
    expect(botonIniciar().disabled).toBe(true)
  })

  it('mientras inicia no se puede tocar dos veces', () => {
    montar(lista(false), { ocupado: true })
    expect((screen.getByRole('button', { name: 'Iniciando…' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('cerrar con la X', () => {
    const p = montar(lista(false))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(p.onCerrar).toHaveBeenCalled()
  })
})
