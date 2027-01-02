import { describe, expect, it } from 'vitest'
import type { FormatoJuego } from '@/golf/core/rules'
import { EQUIPOS_INCOMPLETOS, INDICE_FUERA_DE_RANGO, INDICE_REQUERIDO, requiereDosJugadores } from '@/golf/ronda-libre/validar-nueva-ronda'
import { CARGANDO_LA_CANCHA, TEES_SIN_CARGAR } from './bloqueo-de-nueva-ronda'
import { dondeSeResuelve } from './donde-se-resuelve'
import { FALTA_UN_TEE } from './useFormularioDeRonda'
import type { JugadorDelPaso2 } from './usePasoDeJugadores'

const j = (id: string, over: Partial<JugadorDelPaso2> = {}): JugadorDelPaso2 =>
  ({ id, nombre: id, esCreador: id === 'yo', conCuenta: true, genero: null, indice: 10, hcpManual: null, hcp: 11, sinHcp: false, tee: 'azul', telefono: null, ...over })
const donde = (titulo: string | null, lista = [j('yo'), j('r1')], over: Partial<Parameters<typeof dondeSeResuelve>[0]> = {}) =>
  dondeSeResuelve({
    cta: { texto: titulo ?? 'Ir al hoyo 1', habilitado: titulo == null, problema: titulo == null ? null : { titulo, detalle: '' } },
    neto: true, formato: 'match_play', lista, faltaGente: false, cupo: 2, hcpPorRevisar: null, ...over,
  })

describe('dondeSeResuelve', () => {
  it('un dato de un jugador abre la ficha del primero que lo tiene pendiente', () => {
    expect(donde(INDICE_REQUERIDO, [j('yo'), j('a', { indice: null, hcpManual: 9 }), j('b', { indice: null, sinHcp: true }), j('c', { indice: null }), j('d', { indice: null })])).toEqual({ abre: 'ficha', id: 'c' })
    expect(donde(FALTA_UN_TEE, [j('yo'), j('a', { tee: null }), j('b', { tee: null })])).toEqual({ abre: 'ficha', id: 'a' })
    expect(donde(INDICE_FUERA_DE_RANGO, [j('yo'), j('a', { indice: 99 })])).toEqual({ abre: 'ficha', id: 'a' })
    expect(donde('HCP 60 no existe con ese tee', undefined, { hcpPorRevisar: { id: 'r1', titulo: 'HCP 60 no existe con ese tee' } })).toEqual({ abre: 'ficha', id: 'r1' })
  })
  it('falta gente: agregar, mientras quepan; en un match con jugadores de más, no', () => {
    expect(donde('Faltan 2 jugadores', undefined, { faltaGente: true })).toEqual({ abre: 'agregar' })
    expect(donde('Faltan 2 jugadores', undefined, { faltaGente: true, cupo: 0 })).toBeNull()
    const titulo = requiereDosJugadores('match_play' as FormatoJuego)
    expect(donde(titulo, [j('yo')])).toEqual({ abre: 'agregar' })
    expect(donde(titulo, [j('yo'), j('a'), j('b')])).toBeNull()
  })
  it('equipos mal armados: la hoja de los equipos', () => {
    expect(donde(EQUIPOS_INCOMPLETOS)).toEqual({ abre: 'equipos' })
  })
  it('lista para crear, esperando o sin un lugar donde arreglarlo: nada', () => {
    for (const t of [null, TEES_SIN_CARGAR.titulo, CARGANDO_LA_CANCHA.titulo, 'Carta de damas', 'Falta quién anota']) expect(donde(t), String(t)).toBeNull()
  })
})
