/**
 * Dónde abre un menú desplegable (el ⋮ de una fila) para que nunca quede tapado por la barra inferior fija ni por el
 * botón central que sobresale de ella. Se mide al abrir (`getBoundingClientRect`); el Navbar no se toca (archivo
 * protegido): se lee su caja desde el DOM (`[data-navbar="bottom"]`).
 */

/** Aire entre el menú y lo que lo limita. */
export const MARGEN_DEL_MENU = 8

/**
 * El borde superior de la barra inferior, contando lo que sobresale de ella (el botón central sube sobre la barra).
 * Sin barra (escritorio, pantallas sin barra), el alto de la ventana.
 */
export function bordeSuperiorDeLaBarraInferior(doc: Document = document, win: Window = window): number {
  const barra = doc.querySelector('[data-navbar="bottom"]')
  if (!barra) return win.innerHeight
  let tope = barra.getBoundingClientRect().top
  for (const e of Array.from(barra.querySelectorAll('*'))) {
    const r = e.getBoundingClientRect()
    if (r.height > 0 && r.top < tope) tope = r.top
  }
  return tope
}

/**
 * ¿Abre hacia arriba? Solo si hacia abajo no cabe sobre la barra y hacia arriba sí cabe bajo el borde de la ventana.
 * `boton`: la caja del botón que lo abre; `alto`: el alto del menú.
 */
export function abreHaciaArriba(boton: { top: number; bottom: number }, alto: number, limiteInferior: number): boolean {
  const cabeAbajo = boton.bottom + 4 + alto <= limiteInferior - MARGEN_DEL_MENU
  const cabeArriba = boton.top - 4 - alto >= MARGEN_DEL_MENU
  return !cabeAbajo && cabeArriba
}
