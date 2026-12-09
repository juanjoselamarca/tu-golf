'use client'

// Marcador de la copa (Ryder del LB Open) en la portada del evento, al día: consulta el mismo `/live` público y
// cacheado del en vivo (`useEnVivoDeLaPortada`: polling y el último dato conocido) y pinta las tiras de los dos equipos.
// Mientras no hay una respuesta definitiva reserva el alto completo del marcador, tiras + leyenda (sin salto de la tarjeta):
// un fallo pasajero (`transient`) sigue reservándolo y el próximo ciclo reintenta. Si la respuesta definitiva no trae copa
// (el servidor decide `seJuegaComoCopa`) o es un error que reintentar no arregla, no se muestra nada.

import { useEnVivoDeLaPortada } from '@/hooks/useEnVivoDeLaPortada'
import { ALTO_DEL_MARCADOR_DE_LA_COPA_PX, ALTO_ROTULO_DEL_MARCADOR_PX, ALTO_TIRA_DE_LA_COPA_PX, MarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'

export { FALLOS_PASAJEROS_HASTA_SOLTAR } from '@/hooks/useEnVivoDeLaPortada'

/** `final`: la copa ya terminó (marcador final en la portada): se lee hasta tener el armado terminado. */
export function MarcadorDeLaCopaEnVivo({ slug, final = false }: { slug: string; final?: boolean }) {
  // Al volver a la portada se pinta al tiro el último marcador conocido (el hueco gris, solo si nunca hubo dato).
  const { data, respondio } = useEnVivoDeLaPortada(slug, { final })
  const copa = data?.copa ?? null
  if (!respondio) {
    const hueco = { flex: 1, height: `${ALTO_TIRA_DE_LA_COPA_PX}px`, borderRadius: '14px', background: 'var(--surface-soft)' }
    return (
      <div aria-hidden data-testid="portada-marcador-cargando" style={{ height: `${ALTO_DEL_MARCADOR_DE_LA_COPA_PX}px`, paddingTop: `${ALTO_ROTULO_DEL_MARCADOR_PX}px`, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <span style={hueco} />
          <span style={hueco} />
        </div>
      </div>
    )
  }
  if (!copa?.lados || !copa.marcador) return null
  return (
    <div data-testid="portada-marcador-copa">
      <MarcadorDeLaCopa copa={copa} />
    </div>
  )
}
