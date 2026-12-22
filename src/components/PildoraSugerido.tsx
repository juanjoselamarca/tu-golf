// La píldora gris «sugerido»: lo propuso la app y el organizador no lo ha tocado (diseño crear torneo v4, regla 4).
// La usan el panel del torneo (filas de «Para jugar» y «Hándicap de juego») y la opción sugerida de «Editar torneo».
export function PildoraSugerido() {
  return (
    <span style={{ flex: 'none', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', border: '1px solid var(--border-md)', borderRadius: 6, padding: '0 6px', lineHeight: '18px' }}>
      sugerido
    </span>
  )
}
