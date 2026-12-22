'use client'

import { MoreHorizontal } from 'lucide-react'

/** Detalle de la hoja de retiro en una tarjeta de torneo (el WD de la inscripción, frente D2 del LB Open). */
export const DETALLE_RETIRO_TORNEO = 'Queda retirado (WD) al fondo del en vivo con los golpes que ya tiene. Si fue un error, se puede deshacer.'

/**
 * El área táctil del «⋯» de la tarjeta: 44 × 44 px. El margen negativo hace que no empuje la fila; `position` +
 * `zIndex` lo ponen ENCIMA de lo que solapa (la línea de nombres de la pareja, que va después en el DOM): sin eso, el
 * toque en la franja solapada caía en esa línea.
 */
export const ESTILO_AREA_SE_RETIRO = {
  position: 'relative', zIndex: 1, minHeight: '44px', minWidth: '44px', margin: '-12px 0', padding: '0 4px',
} as const

/** Nombre accesible del «⋯» de una tarjeta (jugador o pareja). */
export const etiquetaDeOpciones = (nombre: string) => `Más opciones de ${nombre}`

/**
 * El «⋯» de la tarjeta de un jugador o pareja: abre la hoja de retiro («¿P1 Lamarca se retira desde el hoyo 10?»,
 * Retirar / Cancelar), nunca retira al primer toque; se deshace desde la fila del retirado. Antes era un «Se retiró»
 * subrayado pegado al nombre en cada hoyo: se leía como si ya se hubiera retirado y se tocaba sin querer con guante
 * (simulación LB 9-dic). Área táctil de 44 px (`ESTILO_AREA_SE_RETIRO`).
 */
export function BotonSeRetiro({ nombre, disabled, onClick }: {
  nombre: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={etiquetaDeOpciones(nombre)}
      aria-haspopup="dialog"
      style={{ ...ESTILO_AREA_SE_RETIRO, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: 'none', background: 'transparent', color: 'var(--text-2)', fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation', opacity: disabled ? 0.4 : 1 }}
    >
      <MoreHorizontal size={22} aria-hidden="true" />
    </button>
  )
}

/**
 * En lugar de la tarjeta, en los hoyos desde el retiro: quién se fue y desde qué hoyo. En torneo, con «Deshacer»
 * (vuelve a competir; los golpes que tenía siguen). En la Timba se deshace desde la pestaña Juego. Un descalificado
 * (DQ, lo pone solo el organizador) se muestra como tal y nunca ofrece «Deshacer».
 */
export function FilaDelRetirado({ nombre, desde, deTorneo, descalificado = false, onDeshacer, ocupado }: {
  nombre: string
  desde: number
  deTorneo: boolean
  descalificado?: boolean
  onDeshacer?: () => void
  ocupado: boolean
}) {
  const texto = descalificado
    ? `${nombre}: descalificado (DQ).`
    : deTorneo ? `${nombre} se retiró en el hoyo ${desde} (WD).` : `${nombre} se retiró en el hoyo ${desde}: no juega este hoyo.`
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '6px 6px 6px 14px', borderRadius: '12px', border: '1px dashed var(--border-md)' }}>
      <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '14px', padding: '6px 0' }}>
        {texto}
      </p>
      {onDeshacer && !descalificado && (
        <button
          type="button"
          onClick={onDeshacer}
          disabled={ocupado}
          aria-label={`Deshacer el retiro de ${nombre}`}
          style={{ flexShrink: 0, minHeight: '44px', minWidth: '44px', padding: '0 14px', borderRadius: '10px', border: '1px solid var(--border-md)', background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, cursor: 'pointer', touchAction: 'manipulation', opacity: ocupado ? 0.6 : 1 }}
        >
          Deshacer
        </button>
      )}
    </div>
  )
}
