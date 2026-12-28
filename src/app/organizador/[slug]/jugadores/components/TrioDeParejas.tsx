'use client'

// Pantalla 12 del rediseño crear torneo v4 (mockup `v4-12.png`): Scramble de parejas con número impar de inscritos.
// Queda uno sin pareja y el organizador elige: sumarlo a un equipo de 3 (trio-de-parejas.ts) o esperar a uno más.
// Dos lugares la usan: Inscritos con las parejas ya armadas (`TrioDeParejas`, «Sumarlo» escribe al tocar) y la
// propuesta de equipos (`EquiposPropuestos`, la elección entra a la propuesta y se escribe con «Usar estos equipos»).
// El aviso y la pregunta son las mismas piezas en los dos.

import { useState } from 'react'
import { SCRAMBLE_ASIGNACION_OFICIAL } from '@/golf/formats/team-handicap'
import { JUGADORES_DEL_TRIO } from '@/golf/torneo/trio-de-parejas'
import { FilaDelPanel } from './panel-v4/FilaDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

/** «30 %, 20 % y 10 %», desde la asignación oficial (no se repite el número). */
const OFICIAL_DEL_TRIO = (() => {
  const pcts = SCRAMBLE_ASIGNACION_OFICIAL[JUGADORES_DEL_TRIO].map((p) => `${p} %`)
  return `${pcts.slice(0, -1).join(', ')} y ${pcts[pcts.length - 1]}`
})()

/** «7 inscritos en un Scramble de parejas. Queda un jugador sin pareja.» El rojo suave del mockup. */
export function AvisoDelTrio({ aprobados }: { aprobados: number }) {
  return (
    <p
      style={{
        margin: 0, padding: '12px 16px', borderRadius: 12, fontSize: FONT_SIZE.body, lineHeight: 1.45,
        background: 'var(--error-bg)', border: '1px solid color-mix(in srgb, var(--error-border) 30%, transparent)', color: 'var(--text-2)',
      }}
    >
      <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{aprobados} inscritos en un Scramble de parejas.</strong>{' '}
      Queda un jugador sin pareja.
    </p>
  )
}

interface PropsDeLaPregunta {
  /** El que quedó sin pareja. */
  nombre: string
  /** El trío juega con la asignación oficial de 3 (`trioConHandicap` sin número a mano); si no, su HCP va a mano. */
  conOficial: boolean
  /** Hay algo escribiéndose: no se elige nada mientras tanto. */
  ocupado: boolean
  /** La escritura en curso es la de sumarlo (dice «Sumando…»). En la propuesta elegir no escribe: nunca. */
  sumando?: boolean
  /** Lo que ya eligió: null = la pregunta. */
  elegido: { texto: string } | null
  onSumar: () => void
  onEsperar: () => void
  /** Se arrepintió: vuelve la pregunta. */
  onCambiar: () => void
  /** El texto del botón que vuelve a la pregunta (por defecto «Cambiar»). */
  textoCambiar?: string
}

/**
 * «¿Qué hacemos con Jugador 7?»: sumarlo a un equipo de 3 o esperar. Ya elegido, lo dice y, en su propia línea, el
 * botón que vuelve a la pregunta (así el texto usa todo el ancho, también a 320 px).
 */
export function PreguntaDelTrio({ nombre, conOficial, ocupado, sumando = false, elegido, onSumar, onEsperar, onCambiar, textoCambiar = 'Cambiar' }: PropsDeLaPregunta) {
  if (elegido) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: FONT_SIZE.body, color: 'var(--text-2)', textWrap: 'balance' }}>{elegido.texto}</p>
        <button
          type="button"
          data-testid="trio-cambiar"
          onClick={onCambiar}
          disabled={ocupado}
          style={{
            // El texto del botón queda alineado con el de arriba; el área táctil sigue siendo de 44 px.
            minHeight: 44, minWidth: 44, padding: '0 8px', marginLeft: -8, background: 'transparent', border: 'none',
            font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--brand-on-bg)', cursor: ocupado ? 'not-allowed' : 'pointer',
          }}
        >
          {textoCambiar}
        </button>
      </div>
    )
  }
  return (
    <div>
      <h3 style={{ margin: '12px 0 0', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>¿Qué hacemos con {nombre}?</h3>
      <FilaDelPanel
        titulo={sumando ? 'Sumando…' : `Sumarlo a un equipo de ${JUGADORES_DEL_TRIO}`}
        // Dos líneas como el mockup: «Lo puedes cambiar a mano» es la mitad del mensaje y no puede quedar tras un «…».
        detalle={<span style={{ minWidth: 0 }}>{conOficial ? `HCP del equipo: ${OFICIAL_DEL_TRIO}. Lo puedes cambiar a mano.` : 'Su HCP lo fijas a mano en la tarjeta del equipo.'}</span>}
        accion={{ tipo: 'tocar', onTocar: () => { if (!ocupado) onSumar() } }}
        testId="trio-sumar"
      />
      <FilaDelPanel
        titulo="Esperar a un jugador más"
        detalle="Lo inscribes tú o entra con el link"
        accion={{ tipo: 'tocar', onTocar: () => { if (!ocupado) onEsperar() } }}
        testId="trio-esperar"
      />
    </div>
  )
}

interface Props {
  /** Inscritos aprobados del torneo. */
  aprobados: number
  nombre: string
  conOficial: boolean
  ocupado: boolean
  onSumar: () => void
}

/** Inscritos con las parejas ya armadas: «Sumarlo» lo escribe al tocar (`useArmadoRapido.sumarAlTrio`). */
export function TrioDeParejas({ aprobados, nombre, conOficial, ocupado, onSumar }: Props) {
  const [esperando, setEsperando] = useState(false)
  return (
    <div data-testid="trio-de-parejas" style={{ display: 'grid', gap: 8 }}>
      <AvisoDelTrio aprobados={aprobados} />
      <PreguntaDelTrio
        nombre={nombre}
        conOficial={conOficial}
        ocupado={ocupado}
        sumando={ocupado}
        elegido={esperando ? { texto: `Sin pareja: ${nombre}. Lo inscribes tú o entra con el link.` } : null}
        onSumar={onSumar}
        onEsperar={() => setEsperando(true)}
        onCambiar={() => setEsperando(false)}
      />
    </div>
  )
}
