import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchTarjetasDeGrupo } from './tarjetas-de-grupo'

function clienteCon(resultado: { data: unknown; error: { message: string } | null }) {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order']) chain[m] = () => chain
  chain.then = (resolve: (v: unknown) => unknown) => resolve(resultado)
  return { from: () => chain } as unknown as SupabaseClient
}

describe('fetchTarjetasDeGrupo', () => {
  it('arma una tarjeta por grupo: código, si está cerrada y los nombres', async () => {
    const supabase = clienteCon({
      data: [
        { id: 'g1', name: 'Grupo 1', tee_time: '2026-12-10T11:30:00Z', sort_order: 0, ronda_libre_id: 'r1',
          rondas_libres: { codigo: 'ABC123', estado: 'en_curso', formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u1', ronda_libre_jugadores: [{ nombre: 'Juan', user_id: 'u1' }, { nombre: ' ', user_id: null }] } },
        { id: 'g2', name: '', tee_time: null, sort_order: 1, ronda_libre_id: 'r2',
          rondas_libres: { codigo: 'XYZ789', estado: 'finalizada', formato_juego: 'scramble', admin_mode: false, admin_user_id: 'u9', ronda_libre_jugadores: [] } },
        { id: 'g3', name: 'Grupo 3', tee_time: null, sort_order: 2, ronda_libre_id: null, rondas_libres: null },
      ],
      error: null,
    })
    const tarjetas = await fetchTarjetasDeGrupo(supabase, 't1')
    expect(tarjetas).toEqual([
      { grupoId: 'g1', nombre: 'Grupo 1', teeTime: '2026-12-10T11:30:00Z', rondaId: 'r1', codigo: 'ABC123', cerrada: false, jugadores: ['Juan', 'Jugador'], jugadoresUserIds: ['u1'], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u1', nombre: 'Juan' } },
      { grupoId: 'g2', nombre: 'Grupo', teeTime: null, rondaId: 'r2', codigo: 'XYZ789', cerrada: true, jugadores: [], jugadoresUserIds: [], formatoJuego: 'scramble', adminMode: false, anotador: null },
      { grupoId: 'g3', nombre: 'Grupo 3', teeTime: null, rondaId: null, codigo: null, cerrada: false, jugadores: [], jugadoresUserIds: [], formatoJuego: null, adminMode: false, anotador: null },
    ])
  })

  it('si la lectura falla, lanza (el panel muestra Reintentar, no un panel vacío)', async () => {
    await expect(fetchTarjetasDeGrupo(clienteCon({ data: null, error: { message: 'boom' } }), 't1')).rejects.toThrow('boom')
  })
})
