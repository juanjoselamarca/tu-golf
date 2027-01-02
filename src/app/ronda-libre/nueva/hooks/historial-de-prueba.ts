import { act } from '@testing-library/react'

/**
 * Solo para pruebas. Mueve el historial («atrás», «adelante») y espera su `popstate`. Con una espera fija, en un equipo
 * cargado el aviso llega después y lo que se afirma que NO pasó pasa en vacío. Si no llega nunca, la prueba falla.
 * `avisos`: 2 cuando la pantalla responde con un «atrás» propio (la entrada a la que se llegó ya no corresponde).
 */
export async function conElHistorial(mover: () => void, avisos = 1): Promise<void> {
  let soltar = () => {}
  const llegaron = new Promise<void>((resolve, reject) => {
    let faltan = avisos
    const contar = () => { if (--faltan === 0) resolve() }
    const reloj = setTimeout(() => reject(new Error(`el historial no avisó (faltan ${faltan} popstate)`)), 4000)
    window.addEventListener('popstate', contar)
    soltar = () => { clearTimeout(reloj); window.removeEventListener('popstate', contar) }
  })
  try {
    act(() => { mover() })
    await act(() => llegaron)
  } finally {
    soltar()
  }
}
