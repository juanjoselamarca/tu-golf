/**
 * Lo que va en el lugar del hándicap de quien no tiene, en una vista NETA: un guion fino que se lee «Sin índice».
 * En una vista gross no va nada: el hándicap no juega. Fuente única: tablas de torneo, en vivo y ronda libre.
 * `enLinea`: hereda el color y el grosor del texto que lo rodea.
 */
export function GuionSinIndice({ enLinea = false }: { enLinea?: boolean }) {
  return (
    <span title="Sin índice" style={enLinea ? undefined : { color: 'var(--text-2)', fontWeight: 400 }}>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Sin índice</span>
    </span>
  )
}
