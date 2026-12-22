import { describe, it, expect } from 'vitest'
import { cuerpoParaUnir, rutaApiDosFormatos, rutaDelPanelParaUnir, unionPendienteDeLaUrl } from './dos-formatos-cliente'

describe('dos-formatos-cliente', () => {
  it('ruta de la API con el slug escapado', () => {
    expect(rutaApiDosFormatos('lb ryder')).toBe('/api/torneos/lb%20ryder/dos-formatos')
  })

  it('el cuerpo para unir recorta el nombre', () => {
    expect(JSON.parse(cuerpoParaUnir({ otroTorneoId: 't1', nombre: '  LB Open ', esteArriba: false })))
      .toEqual({ otroTorneoId: 't1', nombre: 'LB Open', esteArriba: false })
  })

  it('la unión pendiente va y vuelve por la URL del panel', () => {
    const ruta = rutaDelPanelParaUnir('lb-padre-hijo', { otroTorneoId: 't-ryder', nombre: 'LB Open 2026' })
    expect(ruta.startsWith('/organizador/lb-padre-hijo/jugadores?paso=preparar&')).toBe(true)
    const params = new URL(ruta, 'http://x').searchParams
    expect(unionPendienteDeLaUrl(params)).toEqual({ otroTorneoId: 't-ryder', nombre: 'LB Open 2026' })
  })

  it('sin torneo o sin nombre válido no hay unión pendiente', () => {
    expect(unionPendienteDeLaUrl(new URLSearchParams('evento=LB'))).toBeNull()
    expect(unionPendienteDeLaUrl(new URLSearchParams('unirCon=t1'))).toBeNull()
    expect(unionPendienteDeLaUrl(new URLSearchParams(`unirCon=t1&evento=${'x'.repeat(81)}`))).toBeNull()
    expect(unionPendienteDeLaUrl(null)).toBeNull()
  })
})
