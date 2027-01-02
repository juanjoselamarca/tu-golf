const RUTA = '/ronda-libre/nueva'

/** `?pantalla=`: con cuál de las dos pantallas abrir (`usePantallaDeNuevaRonda`). */
export const PANTALLA_PEDIDA = 'pantalla'

/**
 * A dónde se vuelve después de iniciar sesión: «Nueva ronda» con la pantalla que se pidió. El resto de la URL no viaja:
 * `?vista=` es de un formulario que ya no va a existir.
 */
export function rutaDeNuevaRonda(search: string = window.location.search): string {
  const pedida = new URLSearchParams(search).get(PANTALLA_PEDIDA)
  return pedida ? `${RUTA}?${new URLSearchParams({ [PANTALLA_PEDIDA]: pedida })}` : RUTA
}
