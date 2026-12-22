'use client'

// src/components/tournament-draft/VistaPreviaDeLaPortada.tsx
//
// Vista previa de la portada para el organizador (crear y editar torneo): el mismo `PortadaDelTorneo` que ve el
// jugador en la ficha, con el nombre encima y el recorte 16:9, más una línea que dice que es una vista previa.

import { PortadaDelTorneo } from '@/components/torneo/PortadaDelTorneo'

/** Sin nombre escrito todavía, la vista previa muestra dónde va a ir. */
export const NOMBRE_DE_EJEMPLO = 'Nombre del torneo'

/** Solo una URL http(s) se pinta: el campo de editar es texto libre y cualquier otra cosa no es una foto. */
export function esUrlDeFoto(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\/\S+$/i.test(url.trim())
}

export function VistaPreviaDeLaPortada({ url, nombreDelTorneo }: { url: string; nombreDelTorneo: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <PortadaDelTorneo url={url.trim()} nombre={nombreDelTorneo.trim() || NOMBRE_DE_EJEMPLO} />
      <p style={{ margin: '-10px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
        Así la verán los jugadores. Tócala para verla entera.
      </p>
    </div>
  )
}
