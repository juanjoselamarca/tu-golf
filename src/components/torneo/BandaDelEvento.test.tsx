// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { BandaDelEvento, FOTO_DE_CANCHA } from './BandaDelEvento'
import { fotoDelEvento } from '@/lib/data/torneos-dos-formatos'

afterEach(cleanup)

describe('fotoDelEvento: la foto que subió el organizador', () => {
  it('la del primer torneo; si no tiene, la del segundo; sin ninguna, null', () => {
    expect(fotoDelEvento({ primero: { cover_image_url: 'a.jpg' }, segundo: { cover_image_url: 'b.jpg' } })).toBe('a.jpg')
    expect(fotoDelEvento({ primero: { cover_image_url: '  ' }, segundo: { cover_image_url: 'b.jpg' } })).toBe('b.jpg')
    expect(fotoDelEvento({ primero: {}, segundo: { cover_image_url: null } })).toBeNull()
  })
})

describe('BandaDelEvento', () => {
  it('pinta la foto como <img> decorativa, con el contenido encima', () => {
    render(<BandaDelEvento foto="https://cdn/x.jpg" minHeight={152} testId="banda"><h1>LB Open</h1></BandaDelEvento>)
    const img = screen.getByTestId('banda-del-evento-foto')
    expect(img.getAttribute('src')).toBe('https://cdn/x.jpg')
    expect(img.getAttribute('alt')).toBe('')
    expect(screen.getByRole('heading', { name: 'LB Open' })).toBeTruthy()
  })
  it('sin foto, la de cancha de la marca (nunca un ícono)', () => {
    render(<BandaDelEvento foto={null} minHeight={152}><span /></BandaDelEvento>)
    expect(screen.getByTestId('banda-del-evento-foto').getAttribute('src')).toBe(FOTO_DE_CANCHA)
  })
  it('si la foto del organizador no carga, debajo queda la de cancha (nunca navy liso, sin JS)', () => {
    render(<BandaDelEvento foto="https://cdn/rota.jpg" minHeight={152} testId="banda"><span /></BandaDelEvento>)
    expect(screen.getByTestId('banda').style.backgroundImage).toContain(FOTO_DE_CANCHA)
    expect(screen.getByTestId('banda-del-evento-foto').getAttribute('src')).toBe('https://cdn/rota.jpg')
  })
})

describe('globals.css: el respaldo de la foto rota repite la foto de cancha', () => {
  it('`.banda-del-evento-foto::before` usa la misma ruta que FOTO_DE_CANCHA (Chrome pinta el ícono de imagen rota sin él)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
    const regla = css.split('\n').find((l) => l.includes('.banda-del-evento-foto::before'))
    expect(regla).toBeTruthy()
    expect(regla).toContain(`url('${FOTO_DE_CANCHA}')`)
  })
})

describe('BandaDelEvento: variante B (velo solo detrás del texto)', () => {
  it('el velo envuelve solo el bloque de texto; lo de arriba va sobre la foto limpia', () => {
    render(
      <BandaDelEvento foto={null} minHeight={300} sobreLaFoto={<button type="button">Cambiar foto</button>}>
        <h1>LB Open</h1>
      </BandaDelEvento>,
    )
    const velo = screen.getByTestId('banda-del-evento-velo')
    expect(velo.style.background).toContain('linear-gradient')
    expect(velo.contains(screen.getByRole('heading', { name: 'LB Open' }))).toBe(true)
    expect(velo.contains(screen.getByRole('button', { name: 'Cambiar foto' }))).toBe(false)
  })
  it('sin ninguna foto (sin red), el fondo es navy: el texto blanco se lee igual', () => {
    render(<BandaDelEvento foto={null} minHeight={300} testId="banda"><span /></BandaDelEvento>)
    expect(screen.getByTestId('banda').style.backgroundColor).toBe('rgb(7, 13, 24)')
  })
})
