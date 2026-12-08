import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ConexionScorerBanner, textoConexionScorer } from './ConexionScorerBanner'
import { avisoSesionCerrada } from '@/lib/auth/aviso-sesion-cerrada'
import { loginUrl } from '@/lib/auth/login-url'

describe('ConexionScorerBanner (score-grupo)', () => {
  it('sin sesión: el copy canónico de los scorers ("Inicia sesión para guardar"), no uno propio', () => {
    const aviso = avisoSesionCerrada('/ronda-libre/ABC123/score-grupo', { habiaSesion: false })
    expect(textoConexionScorer('sin_sesion', 'ABC123', false)).toBe(`${aviso.titulo}. ${aviso.detalle}`)
    expect(aviso.titulo).toBe('Inicia sesión para guardar')
  })

  it('sin sesión: botón "Iniciar sesión" que vuelve al scorer de grupo', () => {
    render(<ConexionScorerBanner conexion="sin_sesion" codigo="ABC123" />)
    const cta = screen.getByRole('link', { name: 'Iniciar sesión' })
    expect(cta.getAttribute('href')).toBe(loginUrl('/ronda-libre/ABC123/score-grupo'))
  })

  it('sesión perdida en plena ronda: "Tu sesión se cerró" con el botón, aunque haya pendientes (no "Sin conexión")', () => {
    render(<ConexionScorerBanner conexion="ok" codigo="ABC123" sesionPerdida />)
    expect(screen.getByRole('status').textContent).toMatch(/^Tu sesión se cerró\./)
    expect(screen.getByRole('status').textContent).not.toContain('Sin conexión')
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe(loginUrl('/ronda-libre/ABC123/score-grupo'))
  })

  it('en el scorer, sin señal no hay texto de franja (lo dice el ícono); sin sesión y sin red, sin la promesa del botón', () => {
    expect(textoConexionScorer('sin_conexion', 'ABC123', true)).toBeNull()
    expect(textoConexionScorer('ok', 'ABC123', false)).toBeNull()
    expect(textoConexionScorer('sin_sesion', 'ABC123', true)).toMatch(/^Sin conexión\. Inicia sesión para guardar: cuando vuelva la señal/)
  })

  it('en «Elige tu equipo» sin conexión habla de la lista de equipos, no de golpes; sin sesión, el copy canónico', () => {
    const t = textoConexionScorer('sin_conexion', 'ABC123', false, false, true)
    expect(t).toBe('Sin conexión con el servidor. La lista de equipos se actualiza sola cuando vuelva la señal.')
    expect(t).not.toContain('golpes')
    render(<ConexionScorerBanner conexion="sin_conexion" codigo="ABC123" eleccion />)
    expect(screen.getByRole('status').textContent).toContain('La lista de equipos se actualiza sola')
    expect(textoConexionScorer('sin_sesion', 'ABC123', false, false, true)).toMatch(/^Inicia sesión para guardar/)
    expect(textoConexionScorer('ok', 'ABC123', false, false, true)).toBeNull()
    // Con el teléfono sin red, aunque ningún pedido haya fallado todavía: el `sinRed` entra explícito.
    expect(textoConexionScorer('ok', 'ABC123', true, false, true)).toMatch(/La lista de equipos/)
  })

  it('en «Elige tu equipo» va como tarjeta (radio y borde completo); en el scorer «sin señal» NO es franja (lo dice el ícono del encabezado)', () => {
    const { unmount } = render(<ConexionScorerBanner conexion="sin_conexion" codigo="ABC123" eleccion />)
    const tarjeta = screen.getByRole('status').style
    expect(tarjeta.borderRadius).toBe('12px')
    expect(tarjeta.border).toBe('1px solid var(--status-warn-border)')
    unmount()
    const { container } = render(<ConexionScorerBanner conexion="sin_conexion" codigo="ABC123" />)
    expect(screen.queryByRole('status')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('sin sesión en el scorer: sigue la franja con «Iniciar sesión», sobre la barra de abajo (borde arriba)', () => {
    render(<ConexionScorerBanner conexion="sin_sesion" codigo="ABC123" />)
    const franja = screen.getByRole('status').style
    expect(franja.borderRadius).toBe('')
    expect(franja.borderTop).toBe('1px solid var(--status-warn-border)')
  })
})
