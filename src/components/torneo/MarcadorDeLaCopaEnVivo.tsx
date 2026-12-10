'use client'

// Marcador de la copa (Ryder del LB Open) en la portada del evento y en el panel del organizador, al día: consulta el
// mismo `/live` público y cacheado del en vivo (`useEnVivoDeLaPortada`: polling y el último dato conocido) y pinta
// `MarcadorDeLaPortada` (variante B). Mientras no hay una respuesta definitiva reserva el alto de las tiras y sus líneas
// (sin salto de la tarjeta): un fallo pasajero (`transient`) sigue reservándolo y el próximo ciclo reintenta. Si la
// respuesta definitiva no trae copa (el servidor decide `seJuegaComoCopa`) o es un error que reintentar no arregla, no se
// muestra nada. Sin señal con un marcador ya en pantalla: lo dice, con la hora de lo que se ve.

import { useEnVivoDeLaPortada } from '@/hooks/useEnVivoDeLaPortada'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX, ALTO_TIRA_DE_LA_PORTADA_PX, MarcadorDeLaPortada } from './MarcadorDeLaPortada'

export { FALLOS_PASAJEROS_HASTA_SOLTAR } from '@/hooks/useEnVivoDeLaPortada'

/** «Sin señal · marcador de las 10:42». */
export function avisoSinSenal(recibidoEn: number | null): string {
  const hora = recibidoEn ? horaDeSalidaEnChile(new Date(recibidoEn).toISOString()) : null
  return hora ? `Sin señal · marcador de las ${hora}` : 'Sin señal'
}

/** `final`: la copa ya terminó (marcador final en la portada): se lee hasta tener el armado terminado. */
export function MarcadorDeLaCopaEnVivo({ slug, final = false, antes = false }: { slug: string; final?: boolean; antes?: boolean }) {
  // Al volver a la portada se pinta al tiro el último marcador conocido (el hueco gris, solo si nunca hubo dato).
  const { data, respondio, sinSenal, recibidoEn } = useEnVivoDeLaPortada(slug, { final, antes })
  const copa = data?.copa ?? null
  if (!respondio) {
    const hueco = { flex: 1, height: `${ALTO_TIRA_DE_LA_PORTADA_PX}px`, borderRadius: '14px', background: 'var(--surface-soft)' }
    return (
      <div aria-hidden data-testid="portada-marcador-cargando" style={{ height: `${ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX}px`, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <span style={hueco} />
          <span style={hueco} />
        </div>
      </div>
    )
  }
  if (!copa?.lados || !copa.marcador) return null
  return (
    <div data-testid="portada-marcador-copa" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {sinSenal && !final && !antes && (
        <p
          role="status"
          data-testid="portada-sin-senal"
          style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '10px', background: 'var(--aviso-sin-senal-bg)', color: 'var(--aviso-sin-senal-fg)', fontSize: '14px', fontWeight: 600 }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
            <path d="M12 20h.01" /><path d="M8.5 16.43a5 5 0 0 1 7 0" /><path d="M5 12.86a10 10 0 0 1 5.17-2.69" /><path d="M19 12.86a10 10 0 0 0-2.01-1.53" /><path d="M2 8.82a15 15 0 0 1 4.18-2.65" /><path d="M22 8.82a15 15 0 0 0-11.29-3.76" /><path d="m2 2 20 20" />
          </svg>
          {avisoSinSenal(recibidoEn)}
        </p>
      )}
      <MarcadorDeLaPortada copa={copa} final={final} />
    </div>
  )
}
