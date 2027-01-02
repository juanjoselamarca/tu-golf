import type { EleccionDeJuego } from '../pantalla/juegos'

/** Los íconos de «Más formatos»: fichas, bandera, diana, dos bolas y golpes alternados. Trazo de 1,75, como los de Lucide. */
const TRAZO: Partial<Record<EleccionDeJuego, string>> = {
  timba: 'M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5',
  skins: 'M8 21V3.5l10 4-10 4M5 21h6',
  stableford: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0M12 11.8v.4',
  best_ball: 'M3.5 13a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0M13.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
  foursome: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
}

export function IconoDeFormato({ juego }: { juego: EleccionDeJuego }) {
  return (
    <span aria-hidden="true" style={{
      flex: 'none', width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center',
      background: 'var(--status-open-bg)', color: 'var(--brand-on-bg)',
    }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={TRAZO[juego]} />
      </svg>
    </span>
  )
}
