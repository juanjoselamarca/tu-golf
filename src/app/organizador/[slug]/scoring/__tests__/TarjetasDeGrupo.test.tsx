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
    render(<TarjetasDeGrupo tarjetas={[base]} userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score-grupo')
    expect(screen.getByText(/08:30/)).toBeTruthy()
    expect(screen.getByText('Juan · Pedro')).toBeTruthy()
    // LB-31: el leaderboard se abre desde la cabecera; el cuerpo no lo repite.
    expect(screen.queryByRole('link', { name: /leaderboard/i })).toBeNull()
  })

  it('la tarjeta cerrada se mira, no se anota; sin tarjeta no hay botón', () => {
    render(
      <TarjetasDeGrupo
        tarjetas={[{ ...base, cerrada: true }, { ...base, grupoId: 'g2', nombre: 'Grupo 2', codigo: null, rondaId: null }]}
        userId={ORGANIZADOR}
      />,
    )
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Ver tarjeta' }).getAttribute('href')).toBe('/ronda-libre/ABC123')
    expect(screen.getByText('Sin tarjeta')).toBeTruthy()
  })

  it('match play con otro anotador: no ofrece un Anotar que rebota; dice quién anota', () => {
    const ryder = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' } }
    render(<TarjetasDeGrupo tarjetas={[ryder]} userId={ORGANIZADOR} />)
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    // Igual puede mirarla (cómo va el grupo, un reclamo).
    expect(screen.getByRole('link', { name: 'Ver tarjeta' }).getAttribute('href')).toBe('/ronda-libre/ABC123')
  })

  it('modo anotador con la cuenta del anotador borrada: «Nadie anota: elige anotador»; cerrada no lo dice', () => {
    const huerfana = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: null }
    render(<TarjetasDeGrupo tarjetas={[huerfana, { ...huerfana, grupoId: 'g9', cerrada: true }]} userId={ORGANIZADOR} />)
    expect(screen.getAllByText('Nadie anota: elige anotador')).toHaveLength(1)
  })

  it('sin anotador y con botón al lado: «Sin anotador» + «Elegir» (no «elige anotador» + «Cambiar»)', () => {
    const abrir = vi.fn()
    const huerfana = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: null }
    render(<TarjetasDeGrupo tarjetas={[huerfana]} userId={ORGANIZADOR} onCambiarAnotador={abrir} />)
    expect(screen.getByText('Sin anotador')).toBeTruthy()
    expect(screen.queryByText(/elige anotador/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Cambiar/ })).toBeNull()
    const elegir = screen.getByRole('button', { name: 'Elegir anotador de Grupo 1' })
    expect(elegir.textContent).toBe('Elegir')
    fireEvent.click(elegir)
    expect(abrir).toHaveBeenCalledWith('g1')
  })

  it('Reabrir: solo en la cerrada (no demo), en la línea de acciones; «Sin tarjeta» sin botones', () => {
    const reabrir = vi.fn()
    render(
      <TarjetasDeGrupo
        tarjetas={[
          { ...base, cerrada: true },
          { ...base, grupoId: 'g2', nombre: 'Grupo 2', cerrada: true, esDemo: true },
          { ...base, grupoId: 'g3', nombre: 'Grupo 3' },
          { ...base, grupoId: 'g4', nombre: 'Grupo 4', codigo: null, rondaId: null },
        ]}
        userId={ORGANIZADOR}
        onReabrir={reabrir}
        onCambiarAnotador={vi.fn()}
      />,
    )
    const botones = screen.getAllByRole('button', { name: /Reabrir/ })
    expect(botones).toHaveLength(1)
    expect(botones[0].getAttribute('aria-label')).toBe('Reabrir la tarjeta de Grupo 1')
    fireEvent.click(botones[0])
    expect(reabrir).toHaveBeenCalledWith('g1')
    const sinTarjeta = screen.getAllByTestId('tarjetas-grupo').find((li) => li.textContent?.includes('Grupo 4'))!
    expect(sinTarjeta.textContent).toContain('Sin tarjeta')
    expect(sinTarjeta.querySelectorAll('button, a')).toHaveLength(0)
  })

  it('ninguna salida con hora: una sola lista, sin «Salida N»', () => {
    render(
      <TarjetasDeGrupo
        tarjetas={[{ ...base, teeTime: null }, { ...base, grupoId: 'g2', nombre: 'Grupo 2', teeTime: null }]}
        userId={ORGANIZADOR}
      />,
    )
    expect(screen.queryAllByTestId('tarjetas-salida')).toHaveLength(0)
    expect(screen.queryByText(/Salida/)).toBeNull()
    expect(screen.getAllByTestId('tarjetas-grupo').map((li) => li.textContent?.includes('Grupo 2') ? 2 : 1)).toEqual([1, 2])
  })

  it('stroke play sin anotador y el organizador juega en el grupo: Anotar lleva a su fila', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...base, formatoJuego: 'stroke_play', cuentas: [{ userId: ORGANIZADOR, nombre: 'Org' }] }]} userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score')
  })

  it('stroke play sin anotador: anota cada jugador; el organizador la mira', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...base, formatoJuego: 'stroke_play' }]} userId={ORGANIZADOR} />)
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
    expect(screen.getByText('Anota cada jugador')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver tarjeta' })).toBeTruthy()
  })

  it('match play donde el anotador es el organizador: sí ofrece Anotar', () => {
    const ryder = { ...base, formatoJuego: 'match_play', adminMode: true, anotador: { userId: ORGANIZADOR, nombre: null } }
    render(<TarjetasDeGrupo tarjetas={[ryder]} userId={ORGANIZADOR} />)
    expect(screen.getByRole('link', { name: 'Anotar' })).toBeTruthy()
  })

  it('scramble con anotador: dice quién anota (de la tarjeta) y no ofrece un Anotar que el servidor rechaza', () => {
    const ph = { ...base, adminMode: true, anotador: { userId: 'juan', nombre: 'Juan' } }
    render(<TarjetasDeGrupo tarjetas={[ph]} userId={ORGANIZADOR} />)
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Anotar' })).toBeNull()
  })

  it('tras Tomar la tarjeta (scramble y match play): Anotar lleva al scorer del grupo y dice «Anotas tú»', () => {
    for (const formatoJuego of ['scramble', 'match_play']) {
      const tomada = { ...base, formatoJuego, adminMode: true, anotador: { userId: ORGANIZADOR, nombre: null } }
      render(<TarjetasDeGrupo tarjetas={[tomada]} userId={ORGANIZADOR} />)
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
    render(<TarjetasDeGrupo tarjetas={[base]} userId={null} onCambiarAnotador={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Cambiar anotador/ })).toBeNull()
  })

  it('una acción principal por grupo; cambiar anotador es texto en su propia línea bajo quién anota, ≥44 px', () => {
    render(<TarjetasDeGrupo tarjetas={[{ ...base, adminMode: true, anotador: { userId: 'juan', nombre: 'Juan' } }]} userId={ORGANIZADOR} onCambiarAnotador={vi.fn()} />)
    const cambiar = screen.getByRole('button', { name: /Cambiar anotador/ })
    expect(cambiar.textContent).toBe('Cambiar')
    // Determinista: la línea de acciones no comparte renglón con el texto (no salta según el largo del nombre).
    expect(cambiar.parentElement?.textContent).not.toContain('Anota Juan')
    expect(cambiar.parentElement?.previousElementSibling?.textContent).toBe('Anota Juan')
    expect(parseInt(cambiar.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    const ver = screen.getByRole('link', { name: 'Ver tarjeta' })
    expect(parseInt(ver.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  // Foto del 10-dic: 15:10, 15:30, 15:00 en el orden de la base. Ahora por hora, la misma hora junta y numerada.
  it('salidas por hora, numeradas, con los grupos de la misma hora juntos', () => {
    const t = (grupoId: string, nombre: string, teeTime: string | null) => ({ ...base, grupoId, nombre, teeTime })
    render(
      <TarjetasDeGrupo
        tarjetas={[
          t('g1', 'Team Chadwick', '2026-12-10T18:10:00Z'), t('g2', 'Team Donoso', '2026-12-10T18:30:00Z'),
          t('g3', 'Team Correa', '2026-12-10T18:00:00Z'), t('g4', 'Team Lamarca', '2026-12-10T18:10:00Z'),
        ]}
        userId={ORGANIZADOR}
      />,
    )
    const salidas = screen.getAllByTestId('tarjetas-salida')
    expect(salidas.map((s) => s.getAttribute('aria-label'))).toEqual(['Salida 1, 15:00', 'Salida 2, 15:10', 'Salida 3, 15:30'])
    expect(Array.from(salidas[1].querySelectorAll('[data-testid="tarjetas-grupo"]')).map((li) => li.textContent?.includes('Chadwick') ? 'C' : li.textContent?.includes('Lamarca') ? 'L' : '?')).toEqual(['C', 'L'])
  })
})
