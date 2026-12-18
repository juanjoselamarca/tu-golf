// src/app/organizador/nuevo/pasos/estilos.ts
//
// Estilos compartidos por los tres pasos de «Nuevo torneo» (diseño v4): campos grandes de 56 px con esquinas de 14,
// etiquetas de 15 px en --text-2, opciones de una lista (formato) y controles segmentados (hoyos, juegan, hándicap).

export const grupoPasoStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 22 }

export const etiquetaPasoStyle: React.CSSProperties = { fontSize: 15, fontWeight: 500, color: 'var(--text-2)' }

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
  fontSize: 18,
  outline: 'none',
}

export const ayudaPasoStyle: React.CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.4, color: 'var(--text-2)' }

export const tituloDeGrupoStyle: React.CSSProperties = { margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--text)' }

/** Opciones sueltas del mismo ancho (paso 2: hoyos y qué nueve): la elegida con borde de oro y en negrita. */
export const opcionesSueltasStyle: React.CSSProperties = { display: 'flex', gap: 10 }

export const opcionSueltaStyle = (elegida: boolean, deshabilitada = false): React.CSSProperties => ({
  appearance: 'none',
  flex: 1,
  minWidth: 0,
  minHeight: 56,
  padding: '0 12px',
  borderRadius: 14,
  border: elegida ? '2px solid var(--brand-gold)' : '1px solid var(--campo, var(--border-md))',
  background: 'var(--input-bg, var(--bg-surface))',
  color: deshabilitada ? 'var(--text-3)' : 'var(--text)',
  fontFamily: 'inherit',
  fontSize: 17,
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
  fontSize: 17,
  fontWeight: 700,
  cursor: 'pointer',
})
