'use client'

import { formatVsPar } from '@/golf/share/vs-par'
import { faltaHandicapDeClub } from '@/golf/ronda-libre/equipos-de-club'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'

/**
 * Cómo terminó cada pareja de una tarjeta ya cerrada: «LAMARCA · Neto −2 · 8 hoyos». Sin esto, la tarjeta finalizada
 * solo decía «Tarjeta finalizada.» y el anotador no veía qué había quedado registrado (simulación LB 9-dic). El mismo
 * criterio que la cabecera de la pareja en juego (`SharedBallTeamCard`): neto si se juega en neto y la pareja tiene
 * su hándicap; si no, gross, y dice cuál es. Una pareja sin hoyos jugados no lleva línea.
 */
export function lineasDelResultado(m: Pick<MotorDeTarjeta, 'teamEquipos' | 'modoJuego' | 'totalesDeEquipo'>) {
  return m.teamEquipos.flatMap(equipo => {
    const tot = m.totalesDeEquipo(equipo.id)
    if (!tot || tot.holesPlayed === 0) return []
    const esNeto = m.modoJuego === 'neto' && !faltaHandicapDeClub(equipo, m.modoJuego)
    return [{
      id: equipo.id,
      nombre: equipo.nombre,
      etiqueta: esNeto ? 'Neto' : 'Gross',
      valor: formatVsPar(esNeto ? tot.overUnderNeto : tot.overUnderGross),
      hoyos: tot.holesPlayed,
    }]
  })
}

export function ResultadoDeLaCerrada({ motor }: { motor: MotorDeTarjeta }) {
  const lineas = lineasDelResultado(motor)
  if (lineas.length === 0) return null
  return (
    <ul data-testid="resultado-de-la-cerrada" style={{ listStyle: 'none', margin: '4px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {lineas.map(l => (
        <li key={l.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}>
          <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)', letterSpacing: '0.04em', textTransform: 'uppercase', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {l.nombre}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px', flexShrink: 0 }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-2)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>{l.etiqueta}</span>
            <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text)', fontFamily: '"DM Mono", monospace' }}>{l.valor}</span>
            <span style={{ fontSize: '13px', color: 'var(--text-2)' }}>{l.hoyos} {l.hoyos === 1 ? 'hoyo' : 'hoyos'}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
