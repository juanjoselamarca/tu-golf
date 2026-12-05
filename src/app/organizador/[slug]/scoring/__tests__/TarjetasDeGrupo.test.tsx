// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { TarjetasDeGrupo } from '../components/TarjetasDeGrupo'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const ORGANIZADOR = 'u-org'
const base: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: '2026-12-10T11:30:00Z', rondaId: 'r1', codigo: 'ABC123', cerrada: false,
  jugadores: ['Juan', 'Pedro'], esDemo: false, cuentas: [{ userId: 'juan', nombre: 'Juan' }], cuentasDeLaSalida: [{ userId: 'juan', nombre: 'Juan', grupo: null }], formatoJuego: 'scramble', adminMode: false, anotador: null,
}

describe('TarjetasDeGrupo (panel del organizador en torneo por grupos)', () => {
  it('la tarjeta en curso lleva al scorer del grupo, con la hora de salida en Chile', () => {
    render(<TarjetasDeGrupo tarjetas={[base]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score-grupo')
    expect(screen.getByText(/08:30/)).toBeTruthy()
    expect(screen.getByText('Juan · Pedro')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver leaderboard' }).getAttribute('href')).toBe('/torneo/lb-open')
  })

  it('la tarjeta cerrada se mira, no se anota; sin tarjeta no hay botón', () => {
    render(
      <TarjetasDeGrupo
        tarjetas={[{ ...base, cerrada: true }, { ...base, grupoId: 'g2', nombre: 'Grupo 2', codigo: null, rondaId: null }]}
        slug="lb-open"
        userId={ORGANIZADOR}
      />,
    )
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Ver tarjeta' }).getAttribute('href')).toBe('/ronda-libre/ABC123')
    expect(screen.getByText('Sin tarjeta')).toBeTruthy()
  })

  it('match play con otro anotador: no ofrece un Anotar que rebota; dice quién anota', () => {
    const ryder = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' } }
    render(<TarjetasDeGrupo tarjetas={[ryder]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    // Igual puede mirarla (cómo va el grupo, un reclamo).
    expect(screen.getByRole('link', { name: 'Ver tarjeta' }).getAttribute('href')).toBe('/ronda-libre/ABC123')
  })

  it('modo anotador con la cuenta del anotador borrada: «Nadie anota: elige anotador»; cerrada no lo dice', () => {
    const huerfana = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: null }
    render(<TarjetasDeGrupo tarjetas={[huerfana, { ...huerfana, grupoId: 'g9', cerrada: true }]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.getAllByText('Nadie anota: elige anotador')).toHaveLength(1)
  })

  it('stroke play sin anotador y el organizador juega en el grupo: Anotar lleva a su fila', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...base, formatoJuego: 'stroke_play', cuentas: [{ userId: ORGANIZADOR, nombre: 'Org' }] }]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score')
  })

  it('stroke play sin anotador: anota cada jugador; el organizador la mira', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...base, formatoJuego: 'stroke_play' }]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByText('Anota cada jugador')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver tarjeta' })).toBeTruthy()
  })

  it('match play donde el anotador es el organizador: sí ofrece Anotar', () => {
    const ryder = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: { userId: ORGANIZADOR, nombre: null } }
    render(<TarjetasDeGrupo tarjetas={[ryder]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' })).toBeTruthy()
  })

  it('scramble con anotador: dice quién anota (de la tarjeta) y no ofrece un Anotar que el servidor rechaza', () => {
    const ph = { ...base, adminMode: true, anotador: { userId: 'juan', nombre: 'Juan' } }
    render(<TarjetasDeGrupo tarjetas={[ph]} slug="lb-open" userId={ORGANIZADOR} />)
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
  })

  it('tras Tomar la tarjeta (scramble y match play): Anotar lleva al scorer del grupo y dice «Anotas tú»', () => {
    for (const formatoJuego of ['scramble', 'match_play']) {
      const tomada = { ...base, formatoJuego, adminMode: true, anotador: { userId: ORGANIZADOR, nombre: null } }
      render(<TarjetasDeGrupo tarjetas={[tomada]} slug="lb-open" userId={ORGANIZADOR} />)
      expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score-grupo')
      expect(screen.getByText('Anotas tú')).toBeTruthy()
      cleanup()
    }
  })

  it('Cambiar anotador: en cada tarjeta en curso; no en la cerrada, la demo ni sin tarjeta', () => {
    const abrir = vi.fn()
    render(
      <TarjetasDeGrupo
        tarjetas={[
          base,
          { ...base, grupoId: 'g2', nombre: 'Grupo 2', cerrada: true },
          { ...base, grupoId: 'g3', nombre: 'Grupo 3', esDemo: true },
          { ...base, grupoId: 'g4', nombre: 'Grupo 4', codigo: null, rondaId: null },
        ]}
        slug="lb-open"
        userId={ORGANIZADOR}
        onCambiarAnotador={abrir}
      />,
    )
    const botones = screen.getAllByRole('button', { name: /Cambiar anotador/ })
    expect(botones).toHaveLength(1)
    fireEvent.click(botones[0])
    expect(abrir).toHaveBeenCalledWith('g1')
  })

  it('sin sesión no ofrece Cambiar anotador', () => {
    render(<TarjetasDeGrupo tarjetas={[base]} slug="lb-open" userId={null} onCambiarAnotador={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Cambiar anotador/ })).toBeNull()
  })

  // A 390 px el botón al lado del texto dejaba ~55 % del ancho a los nombres y los partía en dos líneas.
  it('los nombres usan todo el ancho: las acciones van en su propia fila, la principal primero', () => {
    render(<TarjetasDeGrupo tarjetas={[base]} slug="lb-open" userId={ORGANIZADOR} onCambiarAnotador={vi.fn()} />)
    const fila = screen.getByRole('listitem')
    expect(fila.style.flexDirection).toBe('column')
    const nombres = screen.getByText('Juan · Pedro')
    const anotar = screen.getByRole('link', { name: 'Anotar' })
    const cambiar = screen.getByRole('button', { name: /Cambiar anotador/ })
    const acciones = anotar.parentElement as HTMLElement
    expect(cambiar.parentElement).toBe(acciones)
    expect(acciones.contains(nombres)).toBe(false)
    expect(nombres.parentElement?.contains(anotar)).toBe(false)
    expect(Array.from(acciones.children).indexOf(anotar)).toBeLessThan(Array.from(acciones.children).indexOf(cambiar))
    for (const b of [anotar, cambiar]) expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })
})
