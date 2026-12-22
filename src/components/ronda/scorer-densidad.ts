/**
 * Densidad del scorer: cuánto aire llevan el panel, las filas de anotación, la fila PAR / SI y las tarjetas, y el alto
 * de − / + (inbox 10-dic: con cuatro jugadores o dos matches, el segundo quedaba bajo la barra y había que hacer
 * scroll entre golpe y golpe). Los valores viven en `globals.css` (`.scorer-pantalla`), con un escalón para pantallas
 * bajas (`max-height: 720px`): así se adaptan al alto sin JS. El respaldo de cada `var()` es el valor de pantalla alta
 * (fuera de `.scorer-pantalla`, en tests o en otra pantalla, se ve igual que antes).
 */
export const DENSIDAD_SCORER = {
  /** Arriba y abajo del panel de tarjetas. */
  panelPy: 'var(--scorer-panel-py, 12px)',
  /** Arriba y abajo de cada fila de anotación (jugador del match, jugador, pareja). */
  filaPy: 'var(--scorer-fila-py, 6px)',
  /** Arriba y abajo de la fila PAR / SI. */
  infoPy: 'var(--scorer-info-py, 6px)',
  /** Arriba y abajo de las franjas fijas: pestañas y fila de hoyos. */
  franjaPy: 'var(--scorer-franja-py, 6px)',
  /** Arriba y abajo de la barra Anterior / Siguiente (más el borde seguro del teléfono). */
  barraPy: 'var(--scorer-barra-py, 8px)',
  /** Alto de − / + (nunca bajo 48 px: uso con guante). */
  altoBoton: 'var(--scorer-alto-boton, 52px)',
  /** Entre tarjetas. */
  separacion: 'var(--scorer-separacion, 12px)',
  /**
   * Una línea de detalle que es un extra (el gross de la vuelta en stroke play neto, bajo «HCP · Neto»): se ve, salvo
   * en pantalla baja con `FILAS_QUE_ESCONDEN_LINEA_EXTRA` filas o más (la lista lleva `data-muchas-filas`), donde los
   * 17 px por jugador dejarían al cuarto bajo la barra.
   */
  lineaExtra: 'var(--scorer-linea-extra, block)',
} as const

/** Desde cuántas filas de anotación la línea extra se esconde en pantalla baja (con 3 caben con ella). */
export const FILAS_QUE_ESCONDEN_LINEA_EXTRA = 4

/**
 * Ancho de − y + en una FILA de anotación (identidad a la izquierda, teclas a la derecha: el match de la copa, cada
 * jugador, cada jugador del Best Ball): 52 px desde 390 px de ancho, 48 px en 360. Nunca bajo 44 (uso con guante).
 */
export const ANCHO_BOTON_FILA = 'clamp(44px, 13.4vw, 52px)'

/** Con una tecla más en la fila (Skins: la X), − y + van a su mínimo para que el nombre no quede sin aire. */
export const ANCHO_BOTON_FILA_CON_TECLA_EXTRA = '44px'
