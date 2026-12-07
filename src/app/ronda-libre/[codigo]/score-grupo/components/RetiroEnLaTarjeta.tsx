'use client'

/** Detalle de la hoja de retiro en una tarjeta de torneo (el WD de la inscripción, frente D2 del LB Open). */
export const DETALLE_RETIRO_TORNEO = 'Queda retirado (WD) al fondo del en vivo con los golpes que ya tiene. Si fue un error, se puede deshacer.'

/**
 * El área táctil de «Se retiró»: 44 × 44 px que se ve como texto discreto. El margen negativo hace que no empuje la
 * fila; `position` + `zIndex` lo ponen ENCIMA de lo que solapa (la línea de nombres de la pareja, que va después en el
 * DOM): sin eso, el toque en la franja solapada caía en esa línea y el área real era solo la del texto (~14 px).
 */
export const ESTILO_AREA_SE_RETIRO = {
  position: 'relative', zIndex: 1, minHeight: '44px', minWidth: '44px', margin: '-14px 0', padding: '0 8px',
} as const

/**
 * «Retirar» (Timba) / «Se retiró» (torneo) junto al nombre de la tarjeta. Texto subrayado discreto: abre una hoja de
 * confirmación (nunca retira al primer toque). Área táctil de 44 px (`ESTILO_AREA_SE_RETIRO`).
 */
export function BotonSeRetiro({ etiqueta, nombre, disabled, onClick }: {
  etiqueta: string
  nombre: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${etiqueta}: ${nombre}`}
      style={{ ...ESTILO_AREA_SE_RETIRO, display: 'inline-flex', alignItems: 'center', flexShrink: 0, border: 'none', background: 'transparent', color: 'var(--text-2)', fontFamily: 'inherit', fontSize: '13px', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer', touchAction: 'manipulation' }}
    >
      {etiqueta}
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
