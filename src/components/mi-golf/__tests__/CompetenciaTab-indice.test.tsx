// Mi Golf · Competencia: el saludo muestra el índice OFICIAL rotulado "Índice" (nunca "HCP",
// que es el hándicap de juego de una ronda) y, sin índice, el CTA para cargarlo.
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { CompetenciaTab } from '../CompetenciaTab'
import { indiceVisible } from '@/golf/core/indice-visible'
import { RUTA_EDITAR_INDICE } from '@/lib/rutas'

const base = {
  userName: 'Ana',
  activeRonda: null,
  activeRondaSummary: null,
  torneoInminente: null,
  playingInTournaments: [],
  organizingTournaments: [],
  recentFinishedTournaments: [],
  finishedRondas: [],
  mejoresDelMes: [],
  comunidad: null,
  fechaHoy: '2026-11-16',
}

describe('CompetenciaTab — índice del saludo', () => {
  it('con índice: "Índice 8.5", sin "HCP"', () => {
    const { container } = render(<CompetenciaTab {...base} indice={indiceVisible({ indice: 8.5 })} />)
    expect(container.textContent).toContain('Índice 8.5')
    expect(container.textContent).not.toMatch(/HCP/)
  })

  it('sin índice: CTA "Agrega tu índice" hacia el perfil', () => {
    const { getByRole } = render(<CompetenciaTab {...base} indice={indiceVisible({ indice: null })} />)
    expect(getByRole('link', { name: /Agrega tu índice/ }).getAttribute('href')).toBe(RUTA_EDITAR_INDICE)
  })
})

describe('CompetenciaTab — «Tus tarjetas» no se contradice con el hero vacío (vuelta 2 Fable)', () => {
  const TARJETA = { rondaId: 'r1', codigo: 'RY01', cancha: 'Los Leones', torneo: { slug: 'ryder', nombre: 'Ryder LB', grupo: 'Match 2' } }
  it('con tarjetas en curso no dice «Sin torneos ni rondas en curso»', () => {
    const { container } = render(<CompetenciaTab {...base} indice={indiceVisible({ indice: 8.5 })} tarjetas={[TARJETA]} />)
    expect(container.textContent).toContain('Tus tarjetas')
    expect(container.textContent).not.toContain('Sin torneos ni rondas en curso')
  })
  it('sin tarjetas ni nada en curso: el hero vacío de siempre', () => {
    const { container } = render(<CompetenciaTab {...base} indice={indiceVisible({ indice: 8.5 })} />)
    expect(container.textContent).toContain('Sin torneos ni rondas en curso')
  })
})
