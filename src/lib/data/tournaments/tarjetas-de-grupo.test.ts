import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { admiteCambioDeAnotador, anotadorDe, anotadoresSinNombre, conNombresDeFuera, cuentasPorSalida, fetchTarjetasDeGrupo, motivoParaNoAnotarLaTarjeta, tarjetaEnCurso, type TarjetaDeGrupo } from './tarjetas-de-grupo'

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
          rondas_libres: { codigo: 'ABC123', estado: 'en_curso', es_demo: false, formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u1', ronda_libre_jugadores: [{ nombre: 'Juan', user_id: 'u1' }, { nombre: ' ', user_id: null }, { nombre: ' ', user_id: 'u2' }, { nombre: 'Juan bis', user_id: 'u1' }] } },
        { id: 'g2', name: '', tee_time: null, sort_order: 1, ronda_libre_id: 'r2',
          rondas_libres: { codigo: 'XYZ789', estado: 'finalizada', es_demo: true, formato_juego: 'scramble', admin_mode: false, admin_user_id: 'u9', ronda_libre_jugadores: [] } },
        { id: 'g3', name: 'Grupo 3', tee_time: null, sort_order: 2, ronda_libre_id: null, rondas_libres: null },
      ],
      error: null,
    })
    const tarjetas = await fetchTarjetasDeGrupo(supabase, 't1')
    expect(tarjetas).toEqual([
      { grupoId: 'g1', nombre: 'Grupo 1', teeTime: '2026-12-10T11:30:00Z', rondaId: 'r1', codigo: 'ABC123', cerrada: false, jugadores: ['Juan', 'Jugador', 'Jugador', 'Juan bis'], esDemo: false, cuentas: [{ userId: 'u1', nombre: 'Juan' }, { userId: 'u2', nombre: 'Jugador' }], cuentasDeLaSalida: [{ userId: 'u1', nombre: 'Juan', grupo: null }, { userId: 'u2', nombre: 'Jugador', grupo: null }], sinCuenta: [], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u1', nombre: 'Juan' } },
      { grupoId: 'g2', nombre: 'Grupo', teeTime: null, rondaId: 'r2', codigo: 'XYZ789', cerrada: true, jugadores: [], esDemo: true, cuentas: [], cuentasDeLaSalida: [], sinCuenta: [], formatoJuego: 'scramble', adminMode: false, anotador: null },
      { grupoId: 'g3', nombre: 'Grupo 3', teeTime: null, rondaId: null, codigo: null, cerrada: false, jugadores: [], esDemo: false, cuentas: [], cuentasDeLaSalida: [], sinCuenta: [], formatoJuego: null, adminMode: false, anotador: null },
    ])
  })

  it('si la lectura falla, lanza (el panel muestra Reintentar, no un panel vacío)', async () => {
    await expect(fetchTarjetasDeGrupo(clienteCon({ data: null, error: { message: 'boom' } }), 't1')).rejects.toThrow('boom')
  })

  it('el anotador sale de la tarjeta (admin_user_id), no del grupo; sin admin_mode no hay anotador', async () => {
    const [con, sin] = await fetchTarjetasDeGrupo(clienteCon({
      data: [
        { id: 'g1', name: 'G1', tee_time: null, sort_order: 0, ronda_libre_id: 'r1', anotador_user_id: 'u-grupo',
          rondas_libres: { codigo: 'A', estado: 'en_curso', es_demo: false, formato_juego: 'scramble', admin_mode: true, admin_user_id: 'u-org', ronda_libre_jugadores: [] } },
        { id: 'g2', name: 'G2', tee_time: null, sort_order: 1, ronda_libre_id: 'r2', anotador_user_id: 'u-grupo',
          rondas_libres: { codigo: 'B', estado: 'en_curso', es_demo: false, formato_juego: 'scramble', admin_mode: false, admin_user_id: 'u-org', ronda_libre_jugadores: [] } },
      ],
      error: null,
    }), 't1')
    expect(con.anotador).toEqual({ userId: 'u-org', nombre: null })
    expect(sin.anotador).toBeNull()
  })
})

describe('la salida (Ryder: 2 matches salen juntos)', () => {
  const T = '2026-12-10T11:30:00Z'
  it('el anotador que juega en el OTRO match de la salida sale con su nombre, no «otra persona»', async () => {
    const [m1, m2, m3] = await fetchTarjetasDeGrupo(clienteCon({
      data: [
        { id: 'g1', name: 'Match 1', tee_time: T, sort_order: 0, ronda_libre_id: 'r1',
          rondas_libres: { codigo: 'A', estado: 'en_curso', es_demo: false, formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u-ana', ronda_libre_jugadores: [{ nombre: 'Juan', user_id: 'u-juan' }] } },
        { id: 'g2', name: 'Match 2', tee_time: T, sort_order: 1, ronda_libre_id: 'r2',
          rondas_libres: { codigo: 'B', estado: 'en_curso', es_demo: false, formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u-ana', ronda_libre_jugadores: [{ nombre: 'Ana', user_id: 'u-ana' }, { nombre: 'Juan', user_id: 'u-juan' }] } },
        { id: 'g3', name: 'Match 3', tee_time: '2026-12-10T11:40:00Z', sort_order: 2, ronda_libre_id: 'r3',
          rondas_libres: { codigo: 'C', estado: 'en_curso', es_demo: false, formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u-ana', ronda_libre_jugadores: [{ nombre: 'Pedro', user_id: 'u-pedro' }] } },
      ],
      error: null,
    }), 't1')
    expect(m1.anotador).toEqual({ userId: 'u-ana', nombre: 'Ana' })
    expect(m1.cuentasDeLaSalida).toEqual([
      { userId: 'u-juan', nombre: 'Juan', grupo: null },
      { userId: 'u-ana', nombre: 'Ana', grupo: 'Match 2' },
    ])
    expect(m2.cuentasDeLaSalida).toEqual([
      { userId: 'u-ana', nombre: 'Ana', grupo: null },
      { userId: 'u-juan', nombre: 'Juan', grupo: null },
    ])
    // Otra salida: no se mezcla; Ana no juega ahí.
    expect(m3.cuentasDeLaSalida).toEqual([{ userId: 'u-pedro', nombre: 'Pedro', grupo: null }])
    expect(m3.anotador).toEqual({ userId: 'u-ana', nombre: null })
  })

  it('sin tee_time: solo el grupo (dos grupos sin hora no son la misma salida)', () => {
    const s = cuentasPorSalida([
      { grupoId: 'g1', nombre: 'G1', teeTime: null, cuentas: [{ userId: 'a', nombre: 'A' }] },
      { grupoId: 'g2', nombre: 'G2', teeTime: null, cuentas: [{ userId: 'b', nombre: 'B' }] },
    ])
    expect(s.get('g1')).toEqual([{ userId: 'a', nombre: 'A', grupo: null }])
    expect(s.get('g2')).toEqual([{ userId: 'b', nombre: 'B', grupo: null }])
  })
})

describe('tarjetaEnCurso', () => {
  it('la tarjeta existe y no se cerró (la demo también: se anota y dice quién anota)', () => {
    expect(tarjetaEnCurso({ codigo: 'A', cerrada: false })).toBe(true)
    expect(tarjetaEnCurso({ codigo: null, cerrada: false })).toBe(false)
    expect(tarjetaEnCurso({ codigo: 'A', cerrada: true })).toBe(false)
  })
})

describe('admiteCambioDeAnotador (el grupo sin tarjeta, que la RPC acepta, el panel lo excluye a propósito)', () => {
  it('solo una tarjeta que existe, en curso y no demo', () => {
    expect(admiteCambioDeAnotador({ codigo: 'A', cerrada: false, esDemo: false })).toBe(true)
    expect(admiteCambioDeAnotador({ codigo: null, cerrada: false, esDemo: false })).toBe(false)
    expect(admiteCambioDeAnotador({ codigo: 'A', cerrada: true, esDemo: false })).toBe(false)
    expect(admiteCambioDeAnotador({ codigo: 'A', cerrada: false, esDemo: true })).toBe(false)
  })
})

describe('anotador que no juega (elegido con el buscador)', () => {
  const base: TarjetaDeGrupo = {
    grupoId: 'g1', nombre: 'Match 1', teeTime: null, rondaId: 'r1', codigo: 'A', cerrada: false, esDemo: false, jugadores: ['Juan', 'Pepe'],
    cuentas: [{ userId: 'u-juan', nombre: 'Juan' }], cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }], sinCuenta: ['Pepe'],
    formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-padre', nombre: null },
  }

  it('fetch lista a los jugadores sin cuenta de cada tarjeta (por nombre)', async () => {
    const [t] = await fetchTarjetasDeGrupo(clienteCon({
      data: [{ id: 'g1', name: 'Match 1', tee_time: null, sort_order: 0, ronda_libre_id: 'r1',
        rondas_libres: { codigo: 'A', estado: 'en_curso', es_demo: false, formato_juego: 'match_play', admin_mode: true, admin_user_id: 'u-padre', ronda_libre_jugadores: [{ nombre: 'Juan', user_id: 'u-juan' }, { nombre: ' Pepe ', user_id: null }] } }],
      error: null,
    }), 't1')
    expect(t.sinCuenta).toEqual(['Pepe'])
    expect(t.anotador).toEqual({ userId: 'u-padre', nombre: null })
  })

  it('anotadorDe usa el nombre de fuera si no juega en la salida; el de la salida manda', () => {
    expect(anotadorDe('u-padre', base.cuentasDeLaSalida, new Map([['u-padre', 'Rodrigo']]))).toEqual({ userId: 'u-padre', nombre: 'Rodrigo' })
    expect(anotadorDe('u-juan', base.cuentasDeLaSalida, new Map([['u-juan', 'Otro']]))).toEqual({ userId: 'u-juan', nombre: 'Juan' })
    expect(anotadorDe('u-padre', base.cuentasDeLaSalida)).toEqual({ userId: 'u-padre', nombre: null })
  })

  it('anotadoresSinNombre y conNombresDeFuera completan el nombre (y no tocan los que ya lo tienen)', () => {
    const conNombre = { ...base, grupoId: 'g2', anotador: { userId: 'u-juan', nombre: 'Juan' } }
    expect(anotadoresSinNombre([base, base, conNombre, { ...base, anotador: null }])).toEqual(['u-padre'])
    const [a, b] = conNombresDeFuera([base, conNombre], new Map([['u-padre', 'Rodrigo'], ['u-juan', 'X']]))
    expect(a.anotador).toEqual({ userId: 'u-padre', nombre: 'Rodrigo' })
    expect(b).toBe(conNombre)
  })

  it('motivoParaNoAnotarLaTarjeta: jugador de otra salida y homónimo de un sin cuenta de otra salida, no; quien no juega, sí', () => {
    const otra = { ...base, grupoId: 'g2', nombre: 'Match 2', teeTime: '2026-12-12T11:10:00.000Z', cuentas: [{ userId: 'u-ana', nombre: 'Ana' }], sinCuenta: ['José Pérez'] }
    const uno = { ...base, teeTime: '2026-12-12T11:00:00.000Z' }
    expect(motivoParaNoAnotarLaTarjeta(uno, [uno, otra], { id: 'u-ana', name: 'Ana' }, 'u-org')).toBe('Juega en otra salida')
    expect(motivoParaNoAnotarLaTarjeta(uno, [uno, otra], { id: 'u-jose', name: 'JOSE PÉREZ' }, 'u-org')).toBe('¿Es José Pérez? Juega en Match 2')
    expect(motivoParaNoAnotarLaTarjeta(uno, [uno, otra], { id: 'u-pepe', name: 'Pepe' }, 'u-org')).toBeNull()
    expect(motivoParaNoAnotarLaTarjeta(uno, [uno, otra], { id: 'u-padre', name: 'Rodrigo' }, 'u-org')).toBeNull()
  })

  it('motivoParaNoAnotarLaTarjeta: una tarjeta sin hora dice «Sin hora de salida», sin pedir ponerla (ya iniciado no se edita)', () => {
    const otra = { ...base, grupoId: 'g2', nombre: 'Match 2', teeTime: null, cuentas: [{ userId: 'u-ana', nombre: 'Ana' }] }
    const uno = { ...base, teeTime: '2026-12-12T11:00:00.000Z' }
    expect(motivoParaNoAnotarLaTarjeta(uno, [uno, otra], { id: 'u-ana', name: 'Ana' }, 'u-org')).toBe('Sin hora de salida')
  })
})
