/** Vuelve a la lista «¿Quién eres?». 44 px de alto: se toca con el pulgar en cancha. */
export function BotonCambiarJugador({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      style={{ background: 'none', border: 'none', color: 'var(--text-2)', fontSize: '14px', cursor: 'pointer', marginBottom: '8px', padding: '0 12px 0 0', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}>
      ← Cambiar jugador
    </button>
  )
}
