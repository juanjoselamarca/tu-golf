// De qué torneo se duplicó un borrador, guardado en este navegador: al crearlo, el panel ofrece traer a sus mismos
// jugadores. Si se pierde (otro navegador, almacenamiento bloqueado) el panel igual ofrece los últimos torneos.

const PREFIJO = 'golfers:origen-del-borrador:'

export function recordarOrigenDelBorrador(draftId: string, torneoId: string): void {
  try {
    window.localStorage.setItem(PREFIJO + draftId, torneoId)
  } catch {
    // Lleno o bloqueado: el duplicado funciona igual.
  }
}

/** «&repite=<torneo>» para la ruta del panel, o vacío. Lo olvida: se usa una vez, al crear. */
export function parametroDelOrigen(draftId: string): string {
  try {
    const torneoId = window.localStorage.getItem(PREFIJO + draftId)
    window.localStorage.removeItem(PREFIJO + draftId)
    return torneoId ? `&repite=${encodeURIComponent(torneoId)}` : ''
  } catch {
    return ''
  }
}
