import { describe, expect, it } from 'vitest'
import { hcpVigentePorInscrito } from './useHcpDeJuegoDelMatch'

const torneo = { tees: 'azul', hcp_pct: 100, modo_juego: 'neto' }
const ana = { id: 'a', tee_id: 't1', handicap_at_registration: 10 }
const beto = { id: 'b', tee_id: 't1', handicap_at_registration: 20 }
const clave = (t: object, ins: object[]) => JSON.stringify([t, ins])
const mapa = new Map([['a', { hcp: 11 }], ['b', { hcp: 22 }]]) as never

describe('hcpVigentePorInscrito: mientras se relee, no salta el alto de las tarjetas', () => {
  it('con la lectura de esta misma clave muestra el mapa', () => {
    const k = clave(torneo, [ana, beto])
    expect(hcpVigentePorInscrito(k, { clave: k, mapa })('a')).toEqual({ hcp: 11 })
  })

  it('si cambia el tee de uno, solo ese queda sin HCP; el otro conserva el suyo', () => {
    const vieja = clave(torneo, [ana, beto])
    const nueva = clave(torneo, [ana, { ...beto, tee_id: 't2' }])
    const hcp = hcpVigentePorInscrito(nueva, { clave: vieja, mapa })
    expect(hcp('a')).toEqual({ hcp: 11 })
    expect(hcp('b')).toBeNull()
  })

  it('un aprobado nuevo queda sin HCP hasta leerse; los demás lo conservan', () => {
    const hcp = hcpVigentePorInscrito(clave(torneo, [ana, beto, { id: 'c' }]), { clave: clave(torneo, [ana, beto]), mapa })
    expect(hcp('a')).toEqual({ hcp: 11 })
    expect(hcp('c')).toBeNull()
  })

  it('si cambia el torneo (p. ej. el %), nadie conserva un HCP viejo', () => {
    const hcp = hcpVigentePorInscrito(clave({ ...torneo, hcp_pct: 85 }, [ana, beto]), { clave: clave(torneo, [ana, beto]), mapa })
    expect(hcp('a')).toBeNull()
    expect(hcp('b')).toBeNull()
  })

  it('si la lectura falló o aún no hay, nadie muestra HCP', () => {
    const k = clave(torneo, [ana])
    expect(hcpVigentePorInscrito(k, { clave: k, mapa: null })('a')).toBeNull()
    expect(hcpVigentePorInscrito(k, null)('a')).toBeNull()
  })
})
