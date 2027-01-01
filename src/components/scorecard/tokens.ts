/** Tipografías y tokens de tema de la tarjeta (Scorecard y sus piezas). */

// `--letra-de-la-tarjeta`: la tarjeta que se abre en la tabla de la ronda usa la letra de la página (una sola letra).
export const MONO = 'var(--letra-de-la-tarjeta, "DM Mono"), ui-monospace, SFMono-Regular, monospace'
export const SANS = '"DM Sans", system-ui, -apple-system, sans-serif'

// Los `--…-de-la-tarjeta` los define solo la tarjeta que se abre en la tabla de la ronda (`SOBRE_LA_TABLA`): ahí va
// limpia sobre el fondo de la fila, sin casillas ni bloques grises. En el resto rige el valor de siempre.
// Paleta por TOKENS de tema — la tarjeta sigue el modo claro/oscuro (antes era
// una paleta light fija + fondo blanco forzado con .scorecard-paper). Decisión
// PM 2026-07-09 (reporte inbox 8c1d7780): pasar el scorecard a dark real en dark
// mode en vez de mantener la metáfora "papel sobre mesa". Los recuadros de score
// (birdie/bogey) siguen usando GARMIN_COLORS (semántico, sirve en ambos modos);
// el NÚMERO dentro va con ScoreSymbol theme="auto" (--text): con theme="light" era
// #1a1a2e fijo y en oscuro el gross quedaba invisible (1.0:1) sobre la tarjeta navy.
export const K = {
  line: 'var(--linea-de-la-tarjeta, var(--border))',
  lineBold: 'var(--border-md)',
  bgH: 'var(--renglon-de-la-tarjeta, var(--surface-soft))',   // fila header/total: overlay sutil sobre el surface
  bgS: 'var(--renglon-de-la-tarjeta, var(--bg-surface))',
  bgTot: 'var(--surface-soft)', // columna total (se distingue por su borderLeft)
  tp: 'var(--text)',
  ts: 'var(--text-2)',
  tm: 'var(--gris-de-la-tarjeta, var(--text-3))',
  gold: 'var(--brand-on-bg)',   // oro como TEXTO (puntos Stableford, formato): #c4992a sobre claro = 2.5:1
  dotColor: 'var(--text-2)',
  dotSize: 4,
  // Hover de columna muy sutil: overlay adaptativo (guía visual al leer una
  // columna sin parecer botón; visible en ambos temas).
  hoverBg: 'var(--surface-soft)',
} as const

export const SOBRE_LA_TABLA = {
  '--letra-de-la-tarjeta': '"DM Sans"',
  '--renglon-de-la-tarjeta': 'transparent',
  '--linea-de-la-tarjeta': 'transparent',
  '--gris-de-la-tarjeta': 'var(--text-2)',
  background: 'transparent',
  fontVariantNumeric: 'tabular-nums lining-nums',
} as React.CSSProperties
