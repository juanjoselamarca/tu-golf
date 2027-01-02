import { describe, expect, it } from 'vitest'
import { loginUrl } from '@/lib/auth/login-url'
import { rutaDeNuevaRonda } from './ruta-de-nueva-ronda'

describe('rutaDeNuevaRonda — a dónde se vuelve después de iniciar sesión', () => {
  it.each([
    ['', '/ronda-libre/nueva'],
    ['?vista=ficha', '/ronda-libre/nueva'],
    ['?pantalla=dos-pasos&vista=ficha', '/ronda-libre/nueva?pantalla=dos-pasos'],
    ['?pantalla=clasica', '/ronda-libre/nueva?pantalla=clasica'],
  ])('desde «%s» vuelve a %s', (search, ruta) => {
    expect(rutaDeNuevaRonda(search)).toBe(ruta)
  })

  it('viaja entera dentro del enlace de iniciar sesión', () => {
    const enlace = new URL(loginUrl(rutaDeNuevaRonda('?pantalla=dos-pasos')), 'https://x.cl')
    expect([...enlace.searchParams.values()]).toContain('/ronda-libre/nueva?pantalla=dos-pasos')
  })
})
