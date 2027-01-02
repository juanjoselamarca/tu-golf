// src/app/organizador/nuevo/pasos/estilos.ts
//
// Estilos compartidos por los tres pasos de «Nuevo torneo» (diseño v4): campos grandes de 56 px con esquinas de 14,
// etiquetas de 16 px en --text-2, opciones de una lista (formato) y controles segmentados (hoyos, juegan, hándicap).
// Todo tamaño sale de FONT_SIZE: los usa también «Nueva ronda», donde ESLint exige la escala.

import { FONT_SIZE } from '@/lib/font-size'

export const grupoPasoStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 22 }

export const etiquetaPasoStyle: React.CSSProperties = { fontSize: FONT_SIZE.body, fontWeight: 500, color: 'var(--text-2)' }

export const filaEtiquetaStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }

export const campoGrandeStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 56,
  padding: '0 18px',
  borderRadius: 14,
  border: '1px solid var(--campo, var(--border-md))',
  background: 'var(--input-bg, var(--bg-surface))',
  color: 'var(--text)',
  fontFamily: 'inherit',
  // 16 px o más evita el zoom de iOS al enfocar.
  fontSize: FONT_SIZE.h2,
  outline: 'none',
}

export const ayudaPasoStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }

export const tituloDeGrupoStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }

/**
 * Opciones sueltas del mismo ancho (paso 2: hoyos y qué nueve): la elegida con borde de oro y en negrita. Ninguna baja
 * de su palabra más larga (`min-content`): si no caben en una fila (a 320 px «Antigua · Nueva · Combinar»), la que
 * sobra pasa a la siguiente en vez de salirse del botón.
 */
export const opcionesSueltasStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10 }

export const opcionSueltaStyle = (elegida: boolean, deshabilitada = false): React.CSSProperties => ({
  appearance: 'none',
  flex: '1 1 0',
  minWidth: 'min-content',
  minHeight: 56,
  padding: '0 12px',
  borderRadius: 14,
  // Elegida: borde en --brand-on-bg y fondo oro suave. El oro puro como borde no llegaba a 3:1 sobre claro
  // (WCAG 1.4.11) y la opción elegida se distinguía casi solo por el grosor.
  border: elegida ? '2px solid var(--brand-on-bg)' : '1px solid var(--campo, var(--border-md))',
  background: elegida ? 'var(--status-open-bg)' : 'var(--input-bg, var(--bg-surface))',
  color: deshabilitada ? 'var(--text-3)' : 'var(--text)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.body,
  fontWeight: elegida ? 700 : 500,
  cursor: deshabilitada ? 'not-allowed' : 'pointer',
})

/** Control segmentado unido (paso 3: juegan y hándicap): una caja, la mitad elegida llena en --text. */
export const segmentadoStyle: React.CSSProperties = {
  display: 'flex',
  borderRadius: 14,
  border: '1px solid var(--campo, var(--border-md))',
  background: 'var(--input-bg, var(--bg-surface))',
  overflow: 'hidden',
}

export const segmentoStyle = (elegido: boolean): React.CSSProperties => ({
  appearance: 'none',
  flex: 1,
  minWidth: 0,
  minHeight: 56,
  padding: '0 8px',
  border: 'none',
  borderRadius: elegido ? 13 : 0,
  background: elegido ? 'var(--text)' : 'transparent',
  color: elegido ? 'var(--bg)' : 'var(--text-2)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.body,
  fontWeight: 700,
  cursor: 'pointer',
})

/** El texto sobre el oro del botón principal (oscuro en ambos temas: el oro no cambia con el tema). */
export const TEXTO_SOBRE_ORO = '#0a1419'

// El botón de oro a todo el ancho (pie de las pantallas 1 a 3, «Listo» de la hoja «Ver ejemplo»). Deshabilitado sin gris claro fijo (se veía blanco en oscuro):
// transparente, con el borde de los campos y el texto en --text-2 (4,5:1 en ambos temas).
export const botonDeOroStyle = (activo: boolean, submitting: boolean): React.CSSProperties => ({
  appearance: 'none',
  width: '100%',
  minHeight: 52,
  padding: '0 20px',
  borderRadius: 12,
  border: activo ? '1px solid var(--brand-gold)' : '1px solid var(--campo, var(--border-md))',
  background: activo ? 'var(--brand-gold)' : 'transparent',
  color: activo ? TEXTO_SOBRE_ORO : 'var(--text-2)',
  fontFamily: 'inherit',
  fontWeight: 700,
  fontSize: FONT_SIZE.body,
  cursor: activo && !submitting ? 'pointer' : 'not-allowed',
  transition: 'background-color 150ms ease',
  opacity: submitting ? 0.7 : 1,
})
