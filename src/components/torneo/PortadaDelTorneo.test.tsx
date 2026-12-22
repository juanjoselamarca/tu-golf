import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PortadaDelTorneo } from './PortadaDelTorneo'
import { VistaPreviaDeLaPortada, NOMBRE_DE_EJEMPLO, canchaDeLaOpcion, AVISO_FOTO_NO_CARGA } from '../tournament-draft/VistaPreviaDeLaPortada'
import { esPortadaMostrable, GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'
import { canchaDeLaFila } from '@/golf/courses/club-oficial'

const URL_FOTO = 'https://ejemplo.cl/afiche.jpg'

afterEach(() => { cleanup(); document.documentElement.style.overflow = '' })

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
    portada.focus()
    fireEvent.click(portada)
    const dialogo = screen.getByRole('dialog', { name: 'Portada de LB Ryder Cup 2026' })
    const entera = dialogo.querySelector('img')!
    expect(entera.getAttribute('src')).toBe(URL_FOTO)
    expect(entera.style.objectFit).toBe('contain')
    // Bloqueo en <html> (como BottomSheet): en body soltaría las barras sticky.
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(dialogo)
    // Escala canónica de overlays: bajo los toasts, sobre la barra inferior.
    expect(dialogo.style.zIndex).toBe('250')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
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
    rerender(<VistaPreviaDeLaPortada url={URL_FOTO} nombreDelTorneo="Copa" cancha="C.G. Los Leones" />)
    expect(container.textContent).toContain('C.G. Los Leones')
  })

  it('la cancha de la vista previa sale con el nombre de la ficha (club oficial, sin género)', () => {
    const cursos = [{ id: 'c1', nombre: 'C.G. Los Leones - Los Leones (VARONES)' }]
    expect(canchaDeLaOpcion(cursos, 'c1')).toBe('C.G. Los Leones')
    expect(canchaDeLaOpcion(cursos, 'otra')).toBeNull()
    expect(canchaDeLaOpcion(cursos, null)).toBeNull()
    // El catálogo real trae el club FedeGolf: manda sobre el nombre literal, como en la ficha (`canchaDeLaFila`).
    const conClub = [{ id: 'c2', nombre: 'Leones 9 hoyos', fedegolfClubId: 7 }]
    expect(canchaDeLaOpcion(conClub, 'c2')).toBe(canchaDeLaFila({ nombre: 'Leones 9 hoyos', fedegolf_club_id: 7 }))
  })

  it('una foto que no carga: la ficha no pinta la portada y el organizador ve el aviso', () => {
    const { container } = render(<PortadaDelTorneo url={URL_FOTO} nombre="Copa" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.innerHTML).toBe('')
    render(<VistaPreviaDeLaPortada url="https://drive.google.com/file/d/x/view" nombreDelTorneo="Copa" />)
    fireEvent.error(document.querySelector('img[src^="https://drive"]')!)
    expect(screen.getByRole('status').textContent).toBe(AVISO_FOTO_NO_CARGA)
  })

  it('si la foto ya había fallado antes de hidratar (ficha del servidor), igual se oculta', () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete')
    const ancho = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth')
    Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true })
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 0 })
    try {
      const { container } = render(<PortadaDelTorneo url={URL_FOTO} nombre="Copa" />)
      expect(container.innerHTML).toBe('')
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, 'complete', complete)
      if (ancho) Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', ancho)
    }
  })

  it('se pinta una URL http(s) o una foto de la galería, nada más', () => {
    expect(esPortadaMostrable(URL_FOTO)).toBe(true)
    expect(esPortadaMostrable(' http://x.cl/a.png ')).toBe(true)
    expect(esPortadaMostrable(GALERIA_DE_PORTADA[0].src)).toBe(true)
    expect(esPortadaMostrable('javascript:alert(1)')).toBe(false)
    expect(esPortadaMostrable('foto.jpg')).toBe(false)
    expect(esPortadaMostrable('')).toBe(false)
    expect(esPortadaMostrable(null)).toBe(false)
  })

  // Un solo dibujo de la portada: la ficha y la vista previa usan PortadaDelTorneo, nadie la vuelve a dibujar.
  it('la ficha y la vista previa usan PortadaDelTorneo y el mismo predicado', () => {
    const src = join(__dirname, '..', '..')
    for (const archivo of ['app/torneo/[slug]/components/TournamentHeader.tsx', 'components/tournament-draft/VistaPreviaDeLaPortada.tsx']) {
      expect(readFileSync(join(src, archivo), 'utf8')).toContain('<PortadaDelTorneo')
    }
    for (const archivo of ['app/torneo/[slug]/components/TournamentHeader.tsx', 'app/organizador/[slug]/editar/EditTorneoForm.tsx']) {
      expect(readFileSync(join(src, archivo), 'utf8')).toContain('esPortadaMostrable(')
    }
    const uploader = readFileSync(join(src, 'components/tournament-draft/CoverUploader.tsx'), 'utf8')
    expect(uploader).toContain('<VistaPreviaDeLaPortada')
    expect(uploader).not.toMatch(/<img\b/)
  })
})
