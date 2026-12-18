'use client'

// Pantalla 12 del rediseño crear torneo v4 (mockup `v4-12.png`): Scramble de parejas con número impar de inscritos.
// Queda uno sin pareja y el organizador elige: sumarlo a un equipo de 3 (trio-de-parejas.ts) o esperar a uno más.

import { useState } from 'react'
import { SCRAMBLE_ASIGNACION_OFICIAL } from '@/golf/formats/team-handicap'
import { JUGADORES_DEL_TRIO } from '@/golf/torneo/trio-de-parejas'
import { FilaDelPanel } from './panel-v4/FilaDelPanel'

interface Props {
  /** Inscritos aprobados del torneo. */
  aprobados: number
  /** El que quedó sin pareja. */
  nombre: string
  /** El trío juega con la asignación oficial de 3 (`trioConHandicap` sin número a mano); si no, su HCP va a mano. */
  conOficial: boolean
  ocupado: boolean
  onSumar: () => void
}

/** «30 %, 20 % y 10 %», desde la asignación oficial (no se repite el número). */
const OFICIAL_DEL_TRIO = (() => {
  const pcts = SCRAMBLE_ASIGNACION_OFICIAL[JUGADORES_DEL_TRIO].map((p) => `${p} %`)
  return `${pcts.slice(0, -1).join(', ')} y ${pcts[pcts.length - 1]}`
})()

export function TrioDeParejas({ aprobados, nombre, conOficial, ocupado, onSumar }: Props) {
  const [esperando, setEsperando] = useState(false)
  return (
    <div data-testid="trio-de-parejas" style={{ display: 'grid', gap: 8 }}>
      <p
        style={{
          margin: 0, padding: '12px 16px', borderRadius: 12, fontSize: 15, lineHeight: 1.45,
          background: 'var(--error-bg)', border: '1px solid color-mix(in srgb, var(--error-border) 30%, transparent)', color: 'var(--text-2)',
        }}
      >
        <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{aprobados} inscritos en un Scramble de parejas.</strong>{' '}
        Queda un jugador sin pareja.
      </p>
      {esperando ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <p style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 15, color: 'var(--text-2)' }}>
            Sin pareja: {nombre}. Lo inscribes tú o entra con el link.
          </p>
          {/* Se arrepintió de esperar: vuelve la pregunta (sumarlo a un equipo de 3). */}
          <button
            type="button"
            data-testid="trio-cambiar"
            onClick={() => setEsperando(false)}
            style={{
              flexShrink: 0, minHeight: 44, minWidth: 44, padding: '0 8px', background: 'transparent', border: 'none',
              font: 'inherit', fontSize: 15, fontWeight: 600, color: 'var(--brand-on-bg)', cursor: 'pointer',
            }}
          >
            Cambiar
          </button>
        </div>
      ) : (
        <div>
          <h3 style={{ margin: '12px 0 0', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>¿Qué hacemos con {nombre}?</h3>
          <FilaDelPanel
            titulo={ocupado ? 'Sumando…' : `Sumarlo a un equipo de ${JUGADORES_DEL_TRIO}`}
            // Dos líneas como el mockup: «Lo puedes cambiar a mano» es la mitad del mensaje y no puede quedar tras un «…».
            detalle={<span style={{ minWidth: 0 }}>{conOficial ? `HCP del equipo: ${OFICIAL_DEL_TRIO}. Lo puedes cambiar a mano.` : 'Su HCP lo fijas a mano en la tarjeta del equipo.'}</span>}
            accion={{ tipo: 'tocar', onTocar: () => { if (!ocupado) onSumar() } }}
            testId="trio-sumar"
          />
          <FilaDelPanel
            titulo="Esperar a un jugador más"
            detalle="Lo inscribes tú o entra con el link"
            accion={{ tipo: 'tocar', onTocar: () => setEsperando(true) }}
            testId="trio-esperar"
          />
        </div>
      )}
    </div>
  )
}
