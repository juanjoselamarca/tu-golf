import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PortadaDelTorneo } from './PortadaDelTorneo'
import { VistaPreviaDeLaPortada, esUrlDeFoto, NOMBRE_DE_EJEMPLO } from '../tournament-draft/VistaPreviaDeLaPortada'

const URL_FOTO = 'https://ejemplo.cl/afiche.jpg'

afterEach(() => { cleanup(); document.body.style.overflow = '' })

describe('PortadaDelTorneo', () => {
  it('se ve como hoy: foto recortada a 16:9 con el nombre y la cancha encima', () => {
    const { container } = render(<PortadaDelTorneo url={URL_FOTO} nombre="LB Ryder Cup 2026" cancha="C.G. Los Leones" />)
    const img = container.querySelector('img')!
    expect(img.style.aspectRatio).toBe('16 / 9')
    expect(img.style.objectFit).toBe('cover')
    expect(container.textContent).toContain('LB Ryder Cup 2026')
    expect(container.textContent).toContain('C.G. Los Leones')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('al tocarla se abre entera, sin recorte, y se cierra con la X devolviendo el foco', () => {
    render(<PortadaDelTorneo url={URL_FOTO} nombre="LB Ryder Cup 2026" />)
    const portada = screen.getByRole('button', { name: 'Ver la portada de LB Ryder Cup 2026 completa' })
    fireEvent.click(portada)
    const dialogo = screen.getByRole('dialog', { name: 'Portada de LB Ryder Cup 2026' })
    const entera = dialogo.querySelector('img')!
    expect(entera.getAttribute('src')).toBe(URL_FOTO)
    expect(entera.style.objectFit).toBe('contain')
    expect(document.body.style.overflow).toBe('hidden')
    const cerrar = screen.getByRole('button', { name: 'Cerrar' })
    expect(document.activeElement).toBe(cerrar)
    fireEvent.click(cerrar)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(portada)
  })

  it('se cierra con Escape y tocando el fondo', () => {
    render(<PortadaDelTorneo url={URL_FOTO} nombre="Copa" />)
    fireEvent.click(screen.getByRole('button', { name: /Ver la portada/ }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Ver la portada/ }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('VistaPreviaDeLaPortada', () => {
  it('el organizador ve la misma portada que el jugador, con su nombre o uno de ejemplo', () => {
    const { container, rerender } = render(<VistaPreviaDeLaPortada url={URL_FOTO} nombreDelTorneo="Abierto Marchant" />)
    expect(container.textContent).toContain('Abierto Marchant')
    expect(screen.getByRole('button', { name: /Ver la portada de Abierto Marchant/ })).toBeTruthy()
    rerender(<VistaPreviaDeLaPortada url={URL_FOTO} nombreDelTorneo="  " />)
    expect(container.textContent).toContain(NOMBRE_DE_EJEMPLO)
  })

  it('solo una URL http(s) es una foto', () => {
    expect(esUrlDeFoto(URL_FOTO)).toBe(true)
    expect(esUrlDeFoto(' http://x.cl/a.png ')).toBe(true)
    expect(esUrlDeFoto('javascript:alert(1)')).toBe(false)
    expect(esUrlDeFoto('foto.jpg')).toBe(false)
    expect(esUrlDeFoto('')).toBe(false)
    expect(esUrlDeFoto(null)).toBe(false)
  })

  // Un solo dibujo de la portada: la ficha y la vista previa usan PortadaDelTorneo, nadie la vuelve a dibujar.
  it('la ficha y la vista previa usan PortadaDelTorneo', () => {
    const src = join(__dirname, '..', '..')
    for (const archivo of ['app/torneo/[slug]/components/TournamentHeader.tsx', 'components/tournament-draft/VistaPreviaDeLaPortada.tsx']) {
      expect(readFileSync(join(src, archivo), 'utf8')).toContain('<PortadaDelTorneo')
    }
    const uploader = readFileSync(join(src, 'components/tournament-draft/CoverUploader.tsx'), 'utf8')
    expect(uploader).toContain('<VistaPreviaDeLaPortada')
    expect(uploader).not.toMatch(/<img\b/)
  })
})
