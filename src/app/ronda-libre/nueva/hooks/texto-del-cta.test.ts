import { describe, expect, it } from 'vitest'
import { textoDelCta } from './texto-del-cta'

describe('textoDelCta', () => {
  const base = { hayCancha: true, creando: false, problema: null, hoyoInicio: 1 }

  it('lista: dice a qué hoyo se va, también con salida simultánea o la 2ª vuelta', () => {
    expect(textoDelCta(base)).toEqual({ texto: 'Ir al hoyo 1', habilitado: true, problema: null })
    expect(textoDelCta({ ...base, hoyoInicio: 10 }).texto).toBe('Ir al hoyo 10')
  })

  it('sin cancha pide la cancha, antes que cualquier otro problema', () => {
    const r = textoDelCta({ ...base, hayCancha: false, problema: { titulo: 'Falta un nombre', detalle: 'x' } })
    expect(r).toMatchObject({ texto: 'Elige la cancha', habilitado: false })
  })

  it('con un problema, el botón lo nombra y queda deshabilitado', () => {
    const problema = { titulo: 'Falta un tee', detalle: 'Elige el tee de Diego.' }
    expect(textoDelCta({ ...base, problema })).toEqual({ texto: 'Falta un tee', habilitado: false, problema })
  })

  it('creando: no se puede tocar dos veces', () => {
    expect(textoDelCta({ ...base, creando: true })).toMatchObject({ habilitado: false, texto: 'Creando la ronda…' })
  })
})
