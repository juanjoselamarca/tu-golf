/** Tipografías y tokens de tema de la tarjeta (Scorecard y sus piezas). */

export const MONO = '"DM Mono", ui-monospace, SFMono-Regular, monospace'
export const SANS = '"DM Sans", system-ui, -apple-system, sans-serif'

// Paleta por TOKENS de tema — la tarjeta sigue el modo claro/oscuro (antes era
// una paleta light fija + fondo blanco forzado con .scorecard-paper). Decisión
// PM 2026-07-09 (reporte inbox 8c1d7780): pasar el scorecard a dark real en dark
// mode en vez de mantener la metáfora "papel sobre mesa". Los recuadros de score
// (birdie/bogey) siguen usando GARMIN_COLORS (semántico, sirve en ambos modos);
// el NÚMERO dentro va con ScoreSymbol theme="auto" (--text): con theme="light" era
// #1a1a2e fijo y en oscuro el gross quedaba invisible (1.0:1) sobre la tarjeta navy.
export const K = {
  line: 'var(--border)',
  lineBold: 'var(--border-md)',
  bgH: 'var(--surface-soft)',   // fila header/total: overlay sutil sobre el surface
  bgS: 'var(--bg-surface)',
  bgTot: 'var(--surface-soft)', // columna total (se distingue por su borderLeft)
  tp: 'var(--text)',
  ts: 'var(--text-2)',
  tm: 'var(--text-3)',
  gold: 'var(--brand-on-bg)',   // oro como TEXTO (puntos Stableford, formato): #c4992a sobre claro = 2.5:1
  dotColor: 'var(--text-2)',
  dotSize: 4,
  // Hover de columna muy sutil: overlay adaptativo (guía visual al leer una
  // columna sin parecer botón; visible en ambos temas).
  hoverBg: 'var(--surface-soft)',
} as const
