// src/lib/reemplazo-al-enfocar.ts
//
// Campo prellenado con un número corto (p. ej. el HCP de una pareja): al tocarlo, lo que se escribe REEMPLAZA el número;
// no se suma al final. En el ensayo del LB Open (7-dic) el comité tocó «3», escribió «5» y quedó «35».
//
// Se hace de dos maneras porque ninguna sola alcanza en todos los navegadores:
// 1. Al enfocar se selecciona todo (se ve que se va a reemplazar). Chrome y Safari deshacen esa selección con el mismo
//    clic que dio el foco: el primer `mouseup` tras el foco se cancela.
// 2. Si igual la selección se perdió (Safari iOS, teclados de Android), la primera tecla tras el foco manda: el campo
//    queda con lo tecleado, no con lo anterior + lo tecleado. Vale para `insertText` (teclado físico, iOS) y para
//    `insertCompositionText` (Gboard en Android escribe componiendo). Si Gboard retoma el número como palabra, lo que
//    manda trae el número anterior delante («3» → «35»): se le quita.

import { useRef, type ChangeEvent, type FocusEvent, type MouseEvent } from 'react'

export interface ReemplazoAlEnfocar {
  onFocus: (e: FocusEvent<HTMLInputElement>) => void
  onMouseUp: (e: MouseEvent<HTMLInputElement>) => void
  /** Llamarla en `onBlur` del campo (deja todo listo para el próximo foco). */
  alSalir: () => void
  /** El campo cambió de número sin perder el foco (p. ej. «Usar calculado»): la próxima tecla vuelve a reemplazar. */
  rearmar: () => void
  /** El texto que queda tras un cambio: el primero después del foco reemplaza el contenido; los demás, tal cual. */
  textoDelCambio: (e: ChangeEvent<HTMLInputElement>) => string
}

export function useReemplazoAlEnfocar(): ReemplazoAlEnfocar {
  const primerCambio = useRef(false)
  const primerSoltar = useRef(false)
  const campo = useRef<HTMLInputElement | null>(null)
  // Lo que el campo tenía al enfocarlo (o al rearmar): lo que Gboard puede traer delante al componer.
  const anterior = useRef('')
  return {
    onFocus: (e) => {
      campo.current = e.currentTarget
      anterior.current = e.currentTarget.value
      primerCambio.current = true
      primerSoltar.current = true
      e.currentTarget.select()
    },
    rearmar: () => {
      const el = campo.current
      if (!el || typeof document === 'undefined' || document.activeElement !== el) return
      primerCambio.current = true
      // Tras el render que pone el número nuevo (escribir el valor deja el cursor al final).
      setTimeout(() => {
        if (document.activeElement !== el) return
        anterior.current = el.value
        el.select()
      }, 0)
    },
    onMouseUp: (e) => {
      if (!primerSoltar.current) return
      primerSoltar.current = false
      e.preventDefault()
    },
    alSalir: () => {
      primerCambio.current = false
      primerSoltar.current = false
    },
    textoDelCambio: (e) => {
      const texto = e.target.value
      if (!primerCambio.current) return texto
      primerCambio.current = false
      const nativo = e.nativeEvent as Partial<InputEvent>
      // Solo una tecla escrita (no pegar, no borrar): con la selección perdida, `texto` traería el número anterior.
      if (typeof nativo.data !== 'string') return texto
      if (nativo.inputType === 'insertText') return nativo.data
      // El valor del campo es siempre el previo más lo tecleado, componga Gboard la palabra entera o solo una parte.
      if (nativo.inputType === 'insertCompositionText') return loInsertado(anterior.current, texto)
      return texto
    },
  }
}

/**
 * Con la selección perdida, el campo queda con el número anterior y lo tecleado donde cayó el cursor: «3» → «53».
 * Se quita el número anterior por ambos lados (lo que sobra es lo tecleado), sea cual sea la posición del cursor.
 */
export function loInsertado(previo: string, compuesto: string): string {
  if (!previo || compuesto.length <= previo.length) return compuesto
  let i = 0
  while (i < previo.length && compuesto[i] === previo[i]) i++
  let j = 0
  while (j < previo.length - i && compuesto[compuesto.length - 1 - j] === previo[previo.length - 1 - j]) j++
  return i + j === previo.length ? compuesto.slice(i, compuesto.length - j) : compuesto
}
