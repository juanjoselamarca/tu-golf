'use client'

// Decidir un cruce por comité (D1: el AS al 18 lo decide el comité; también el match con un retirado que la llave no
// adjudicó sola, y el match que no terminó sin nadie retirado). Dos pasos en la misma hoja: elegir quién pasa (dos
// opciones iguales, una bajo la otra) y confirmar.

import { useState } from 'react'
import { Check } from 'lucide-react'
import type { DecisionDelComite } from '@/golf/torneo/llave'
import { BottomSheet } from '@/components/ui/BottomSheet'
import type { FilaDeLaLlave } from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * La línea bajo el título: por qué lo decide el comité. La jerga (AS, walkover) no se traduce. «Elige quién pasa» no
 * va aquí: lo dice el botón mientras nadie está elegido.
 */
export function motivoDeLaDecision(decision: DecisionDelComite): string {
  if (decision === 'desempate') return 'Terminó AS.'
  if (decision === 'comite') return 'El match no terminó.'
  return `Se decide por ${decision}.`
}

interface Props {
  fila: FilaDeLaLlave | null
  decision: DecisionDelComite | null
  fueraDe: (id: string) => 'WD' | 'DQ' | null
  guardando: boolean
  onCerrar: () => void
  onConfirmar: (ganador: string) => void
}

export function DecidirCruceSheet(props: Props) {
  // La elección vive mientras la hoja está abierta para ESE cruce: se monta de nuevo con cada cruce.
  return (
    <BottomSheet abierto={props.fila != null} onCerrar={props.onCerrar} etiqueta="Decidir el match">
      {props.fila && props.decision && <Contenido key={props.fila.clave} {...props} fila={props.fila} decision={props.decision} />}
    </BottomSheet>
  )
}

function Contenido({ fila, decision, fueraDe, guardando, onConfirmar }: Props & { fila: FilaDeLaLlave; decision: DecisionDelComite }) {
  const [elegido, setElegido] = useState<string | null>(null)
  const jugadores = [fila.cruce.a, fila.cruce.b].filter((j): j is NonNullable<typeof j> => j != null)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <h2 style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)' }}>Decidir el match</h2>
        <p data-testid="decidir-motivo" style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{motivoDeLaDecision(decision)}</p>
      </div>
      <div role="radiogroup" aria-label="Quién pasa" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {jugadores.map((j) => {
          const activo = elegido === j.id
          const fuera = fueraDe(j.id)
          return (
            <button
              key={j.id}
              type="button"
              role="radio"
              aria-checked={activo}
              data-testid="decidir-opcion"
              onClick={() => setElegido(j.id)}
              style={{
                boxSizing: 'border-box', width: '100%', minHeight: '56px', display: 'flex', alignItems: 'center', gap: '12px',
                padding: '0 16px', borderRadius: '12px', cursor: 'pointer', textAlign: 'left',
                border: activo ? '2px solid var(--brand-on-bg)' : '1px solid var(--border-md)',
                background: activo ? 'var(--surface-soft)' : 'var(--bg-surface)', color: 'var(--text)',
              }}
            >
              <span className="num" style={{ flex: 'none', minWidth: '20px', fontSize: FONT_SIZE.caption, color: 'var(--text-2)', textAlign: 'center' }}>{j.siembra}</span>
              {/* El nombre entero: parte en palabras, nunca se corta (como la fila de la siembra). */}
              <span data-testid="decidir-nombre" style={{ flex: 1, minWidth: 0, padding: '6px 0', fontSize: FONT_SIZE.body, lineHeight: 1.25, fontWeight: 600, overflowWrap: 'normal', wordBreak: 'normal' }}>{j.nombre}</span>
              {fuera && <span style={{ flex: 'none', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--status-warn-fg)' }}>{fuera}</span>}
              <span aria-hidden style={{ flex: 'none', width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: activo ? 'none' : '1.5px solid var(--border-md)', background: activo ? 'var(--brand-on-bg)' : 'transparent' }}>
                {activo && <Check size={16} strokeWidth={2.5} color="var(--bg-surface)" />}
              </span>
            </button>
          )
        })}
      </div>
      {/* Sin elegir se ve apagado en claro y en oscuro, como el pie del panel (`--panel-boton-apagado`): el dorado a
          media opacidad sobre fondo oscuro parecía activo. Guardando no es apagado: sigue diciendo qué hace. */}
      <button
        type="button"
        disabled={elegido == null || guardando}
        aria-busy={guardando || undefined}
        data-testid="decidir-confirmar"
        onClick={() => { if (elegido) onConfirmar(elegido) }}
        style={{
          width: '100%', height: '52px', borderRadius: '12px', border: 'none', font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600,
          background: elegido ? 'var(--brand)' : 'var(--panel-boton-apagado)',
          color: elegido ? '#1a1d24' : 'var(--text-2)',
          cursor: elegido == null ? 'not-allowed' : guardando ? 'wait' : 'pointer',
        }}
      >
        {guardando ? 'Guardando…' : elegido ? `Pasa ${jugadores.find((j) => j.id === elegido)?.nombre ?? ''}` : 'Elige quién pasa'}
      </button>
    </div>
  )
}
