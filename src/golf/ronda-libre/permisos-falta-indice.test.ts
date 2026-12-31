// Cuándo el scorer sin sesión necesita los hándicaps de la respuesta pública (`faltaIndiceDePerfil`).
import { describe, it, expect } from 'vitest'
import { faltaIndiceDePerfil, type FilaIndice } from './permisos'

const conPerfil = { user_id: 'u1', handicap: null, handicap_de_inscripcion: false }
const invitado = { user_id: null, handicap: 12, handicap_de_inscripcion: false }
const conCuentaYTarjeta = { user_id: 'u2', handicap: 9.4, handicap_de_inscripcion: false }
const inscritoDeTorneo = { user_id: 'u3', handicap: 9.4, handicap_de_inscripcion: true }
const inscritoSinIndice = { user_id: 'u4', handicap: null, handicap_de_inscripcion: true }
const invitadoDeTorneo = { user_id: null, handicap: 15, handicap_de_inscripcion: true }
/** La ronda entera trae su formato; la regla no lo mira (ninguna tarjeta tiene neto distinto por formato). */
const conFormato = (formato_juego: string, ronda_libre_jugadores: FilaIndice[]) =>
  ({ modo_juego: 'neto', formato_juego, ronda_libre_jugadores })

describe('faltaIndiceDePerfil', () => {
  it('neto + sin sesión + jugador con índice en su perfil → true', () => {
    expect(faltaIndiceDePerfil({ modo_juego: 'neto', ronda_libre_jugadores: [invitado, conPerfil] }, false)).toBe(true)
  })
  it('con sesión → false (profiles es legible por authenticated)', () => {
    expect(faltaIndiceDePerfil({ modo_juego: 'neto', ronda_libre_jugadores: [conPerfil] }, true)).toBe(false)
  })
  it('gross → false (el hándicap no entra en juego)', () => {
    expect(faltaIndiceDePerfil({ modo_juego: 'gross', ronda_libre_jugadores: [conPerfil] }, false)).toBe(false)
  })
  it('todos con índice tipeado en la tarjeta (ronda libre) → false', () => {
    expect(faltaIndiceDePerfil({ modo_juego: 'neto', ronda_libre_jugadores: [invitado, conCuentaYTarjeta] }, false)).toBe(false)
  })
  // El hándicap inscrito viaja en la fila: este teléfono lo lee aunque no tenga sesión (antes el scorer lo daba por
  // oculto y anotaba en gross; el espectador ve todo desde el 28-dic). Sin hándicap inscrito juega con 0, no cae al perfil.
  it('tarjeta de torneo, en cualquier formato → false (el hándicap de la inscripción está en la fila)', () => {
    for (const formato_juego of ['stroke_play', 'match_play', 'scramble']) {
      expect(faltaIndiceDePerfil(conFormato(formato_juego, [invitadoDeTorneo, inscritoDeTorneo, inscritoSinIndice]), false)).toBe(false)
    }
  })
  it('tarjeta mixta (una fila cuyo índice sale del perfil) → true', () => {
    expect(faltaIndiceDePerfil(conFormato('match_play', [inscritoDeTorneo, conPerfil]), false)).toBe(true)
  })
})
