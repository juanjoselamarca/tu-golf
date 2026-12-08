import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PestanasDelPanel, idDelPanelDePestana } from './PestanasDelPanel'
import { EncabezadoDelPanel } from './EncabezadoDelPanel'

describe('PestanasDelPanel', () => {
  it('marca la vigente y apunta a su panel', () => {
    render(<PestanasDelPanel vigente="grupos" onCambiar={() => {}} />)
    const grupos = screen.getByRole('tab', { name: 'Grupos' })
    expect(grupos.getAttribute('aria-selected')).toBe('true')
    expect(grupos.getAttribute('aria-controls')).toBe(idDelPanelDePestana('grupos'))
    expect(screen.getByRole('tab', { name: 'Preparar' }).getAttribute('aria-selected')).toBe('false')
    // Solo la vigente entra en el orden de Tab (patrón tablist).
    expect(grupos.tabIndex).toBe(0)
    expect(screen.getByRole('tab', { name: 'Cierre' }).tabIndex).toBe(-1)
  })

  it('tocar una pestaña la pide', () => {
    const onCambiar = vi.fn()
    render(<PestanasDelPanel vigente="preparar" onCambiar={onCambiar} />)
    fireEvent.click(screen.getByRole('tab', { name: 'En juego' }))
    expect(onCambiar).toHaveBeenCalledWith('en_juego')
  })

  it('las flechas recorren y dan la vuelta', () => {
    const onCambiar = vi.fn()
    render(<PestanasDelPanel vigente="preparar" onCambiar={onCambiar} />)
    const lista = screen.getByRole('tablist')
    fireEvent.keyDown(lista, { key: 'ArrowLeft' })
    expect(onCambiar).toHaveBeenLastCalledWith('cierre')
    fireEvent.keyDown(lista, { key: 'ArrowRight' })
    expect(onCambiar).toHaveBeenLastCalledWith('inscritos')
    fireEvent.keyDown(lista, { key: 'End' })
    expect(onCambiar).toHaveBeenLastCalledWith('cierre')
  })

  it('cada pestaña mide al menos 44 px de alto (uso con guante)', () => {
    render(<PestanasDelPanel vigente="preparar" onCambiar={() => {}} />)
    for (const tab of screen.getAllByRole('tab')) expect(tab.style.minHeight).toBe('44px')
  })
})

describe('EncabezadoDelPanel', () => {
  it('vuelve a Mis torneos y muestra cancha y estado', () => {
    render(<EncabezadoDelPanel nombre="LB Open 2026" cancha="Los Leones" status="draft" compartir={null} />)
    expect(screen.getByRole('link', { name: /Mis torneos/ }).getAttribute('href')).toBe('/organizador')
    expect(screen.getByRole('heading', { level: 1, name: 'LB Open 2026' })).toBeTruthy()
    expect(screen.getByText('Los Leones')).toBeTruthy()
  })

  it('sin cancha no pinta el chip', () => {
    render(<EncabezadoDelPanel nombre="X" cancha={null} status="open" compartir={null} />)
    expect(screen.queryByText('Cancha')).toBeNull()
  })
})
