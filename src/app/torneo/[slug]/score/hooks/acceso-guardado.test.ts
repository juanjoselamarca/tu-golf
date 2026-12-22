import { describe, expect, it } from 'vitest'
import { avisoSinAcceso, avisoSinTarjeta, clasificarRespuestaScore, esSinAcceso, avisoTorneoSinScores } from './acceso-guardado'
import { buscarVoseo } from '../../../../../../scripts/lib/voseo.mjs'

const PROMESA_VACIA = /sincroniz|guardado localmente|reintent|anótalos de nuevo/i

describe('clasificarRespuestaScore — token roto ≠ tarjeta ajena', () => {
  it('403 guest_token_invalid y 403 guest_not_owner se leen distinto', () => {
    expect(clasificarRespuestaScore(403, 'guest_token_invalid')).toBe('invitado_token_invalido')
    expect(clasificarRespuestaScore(403, 'guest_not_owner')).toBe('invitado_no_dueno')
  })
})

describe('clasificarRespuestaScore (scorer del torneo)', () => {
  it('2xx es ok', () => {
    expect(clasificarRespuestaScore(200)).toBe('ok')
    expect(clasificarRespuestaScore(201)).toBe('ok')
  })

  it('409 distingue ronda cerrada de torneo inactivo', () => {
    expect(clasificarRespuestaScore(409, 'round_closed')).toBe('closed')
    expect(clasificarRespuestaScore(409, 'tournament_inactive')).toBe('inactive')
    expect(clasificarRespuestaScore(409)).toBe('inactive')
    // Torneo por grupos (LB-11): no es «torneo cerrado»; el aviso dice dónde se anota.
    expect(clasificarRespuestaScore(409, 'torneo_por_grupos')).toBe('por_grupos')
  })

  it('401 es sin sesión y 403 sin permiso: ninguno se reintenta', () => {
    expect(clasificarRespuestaScore(401)).toBe('sin_sesion')
    expect(clasificarRespuestaScore(403)).toBe('sin_permiso')
    expect(esSinAcceso(clasificarRespuestaScore(401))).toBe(true)
    expect(esSinAcceso(clasificarRespuestaScore(403))).toBe(true)
  })

  it('red, 5xx y 429 siguen siendo transitorios (cola local)', () => {
    for (const s of [500, 502, 503, 429, 0]) expect(clasificarRespuestaScore(s)).toBe('reintentar')
    expect(esSinAcceso('reintentar')).toBe(false)
    expect(esSinAcceso('ok')).toBe(false)
  })
})

describe('clasificarRespuestaScore — code de los 403 (PR #754 vuelta 2)', () => {
  it('retirado e invitado no dueño se distinguen del 403 genérico', () => {
    expect(clasificarRespuestaScore(403, 'player_withdrawn')).toBe('retirado')
    expect(clasificarRespuestaScore(403, 'guest_not_owner')).toBe('invitado_no_dueno')
    expect(clasificarRespuestaScore(403, 'otra_cosa')).toBe('sin_permiso')
    expect(esSinAcceso('retirado')).toBe(true)
    // No es final: el scorer reintenta sin headers de invitado.
    expect(esSinAcceso('invitado_no_dueno')).toBe(false)
  })
})

describe('avisoSinAcceso', () => {
  it('sin sesión: vuelve a esta tarjeta con el jugador elegido, y el título vale aunque nunca haya iniciado sesión', () => {
    const a = avisoSinAcceso({ slug: 'copa-abc', motivo: 'sin_sesion', jugadorId: 'p-1' })
    expect(a.href).toBe(`/login?next=${encodeURIComponent('/torneo/copa-abc/score?jugador=p-1')}`)
    expect(a.titulo).toBe('Inicia sesión para guardar')
    expect(a.titulo).not.toMatch(/se cerró|venció/i)
    expect(a.detalle).toMatch(/quedaron en este teléfono/)
  })

  it('sin permiso: no habla de la sesión y manda al torneo', () => {
    const a = avisoSinAcceso({ slug: 'copa-abc', motivo: 'sin_permiso' })
    expect(a.href).toBe('/torneo/copa-abc')
    expect(a.titulo).not.toMatch(/sesión/i)
    expect(a.detalle).toMatch(/Cambiar jugador|organizador/)
  })

  it('retirado: copy propio, sin invitar a reinscribirse', () => {
    const a = avisoSinAcceso({ slug: 'copa-abc', motivo: 'retirado' })
    expect(a.titulo).toMatch(/ya no compites/i)
    expect(a.href).toBe('/torneo/copa-abc')
    expect(`${a.cta} ${a.detalle}`).not.toMatch(/inscrib/i)
  })

  it('invitado sin acceso y SIN prueba: nunca a /unirse (crearía un jugador duplicado), sí al organizador', () => {
    const a = avisoSinAcceso({ slug: 'copa-abc', motivo: 'invitado_sin_acceso', conPruebaDeInvitado: false })
    expect(a.href).toBe('/torneo/copa-abc')
    expect(a.detalle).toMatch(/organizador/)
    expect(a.detalle).not.toMatch(/ él\b/)
  })

  // Fable #833 P2-c: con la prueba, /guest-join reemite el token del MISMO jugador: volver a entrar lo recupera.
  // v2: no a /unirse (con el torneo en juego dice "Inscripciones cerradas"): se recupera en el scorer.
  it('invitado sin acceso CON prueba: "Recuperar mi tarjeta" en el lugar; la salida (si falla) es el torneo', () => {
    const a = avisoSinAcceso({ slug: 'copa-abc', motivo: 'invitado_sin_acceso', conPruebaDeInvitado: true })
    expect(a.accion).toBe('recuperar_invitado')
    expect(a.href).toBe('/torneo/copa-abc')
    expect(a.cta).toBe('Recuperar mi tarjeta')
    expect(a.detalle).toMatch(/quedaron en este teléfono/)
    expect(a.detalle.length).toBeLessThanOrEqual(80)
    expect(`${a.titulo} ${a.detalle} ${a.cta}`).not.toMatch(PROMESA_VACIA)
    expect(buscarVoseo(`${a.titulo} ${a.detalle} ${a.cta}`)).toEqual([])
  })

  it('ningún aviso promete sincronizar ni pide anotar de nuevo (los golpes siguen en el teléfono)', () => {
    for (const motivo of ['sin_sesion', 'sin_permiso', 'retirado', 'invitado_sin_acceso'] as const) {
      const a = avisoSinAcceso({ slug: 'x', motivo, conPruebaDeInvitado: false })
      expect(`${a.titulo} ${a.detalle} ${a.cta}`).not.toMatch(PROMESA_VACIA)
      expect(a.detalle).toMatch(/en este teléfono, no en el torneo/)
      expect(a.href).not.toMatch(/unirse/)
      expect(buscarVoseo(`${a.titulo} ${a.detalle} ${a.cta}`)).toEqual([])
    }
  })
})

describe('avisoSinTarjeta (jugador del torneo sin fila en rounds)', () => {
  const a = avisoSinTarjeta('copa-cabros-mo7nce53')
  it('dice que no se guardaría y manda a papel + organizador, sin prometer sincronizar', () => {
    expect(a.detalle).toMatch(/no se guardaría/)
    expect(a.detalle).toMatch(/papel/)
    expect(a.detalle).toMatch(/organizador/)
    expect(`${a.titulo} ${a.detalle}`).not.toMatch(PROMESA_VACIA)
  })
  it('no manda al organizador a una acción que no existe (crear tarjeta con el torneo en juego)', () => {
    expect(a.detalle).not.toMatch(/inscripci/)
  })
  it('sale al torneo, nunca a reinscribirse', () => {
    expect(a.href).toBe('/torneo/copa-cabros-mo7nce53')
    expect(a.href).not.toMatch(/unirse/)
  })
  it('sin voseo', () => {
    expect(buscarVoseo(`${a.titulo} ${a.detalle} ${a.cta}`)).toEqual([])
  })
})

describe('avisoSinAcceso(retirado) — título neutro (Fable #829 v2)', () => {
  it('sirve igual para un retirado y un descalificado: no dice "retirado"', () => {
    const a = avisoSinAcceso({ slug: 'copa', motivo: 'retirado' })
    expect(a.titulo).toBe('Ya no compites en este torneo')
    expect(a.titulo.toLowerCase()).not.toContain('retirad')
  })
})

describe('avisoTorneoSinScores', () => {
  it('por grupos dice dónde se anota; inactivo, que el torneo se cerró', () => {
    expect(avisoTorneoSinScores('por_grupos', 'El score no se guardó.').title).toBe('Se anota en tu grupo')
    expect(avisoTorneoSinScores('inactive', 'El score no se guardó.').title).toBe('Torneo cerrado')
  })
})
