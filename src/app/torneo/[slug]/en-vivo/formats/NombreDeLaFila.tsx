'use client'

// Nombre de un jugador en la fila de un match de la copa (inbox 10-dic: «Juan José Lamarca» salía en 3 líneas y
// «Alberto Chadwic / k Sr.» partido a mitad de palabra). Reglas: como mucho 2 líneas y nunca se corta una palabra. Si el
// nombre completo no cabe así en el ancho real de la columna, va la forma corta (`nombreConInicial`: «J. Lamarca»,
// «A. Chadwick Sr.»). Se mide con una copia invisible del nombre completo y se vuelve a medir si cambia el ancho
// (giro de pantalla, tamaño de letra). El apellido, su cola (Sr., «B.») y la C del capitán
// van pegados: nunca queda un sufijo o la C sola en una línea.

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { apellidoConCola } from '@/lib/nombre-corto'
import { nombreConInicial } from '@/lib/iniciales'

/** Alto de línea del nombre (×15 px): 2 líneas = 37,5 px. */
const ALTO_DE_LINEA = 1.25
const LINEAS_MAXIMAS = 2

/**
 * El apellido y lo que lo sigue (Sr., Jr., «B.», la C del capitán) van en un bloque que no se parte: nunca queda
 * «Sr. [C]» ni «B.» solo en la segunda línea. «Cristián Ross Sr.» + C → «Cristián <nowrap>Ross Sr. C</nowrap>».
 * Si ese bloque no cabe, la medición lo detecta (desborde a lo ancho) y cae a la forma corta.
 */
function conMarca(texto: string, marca: ReactNode, soloUltimaPalabra = false): ReactNode {
  if (soloUltimaPalabra) {
    // Ni la forma corta cabe con el bloque entero: solo la última palabra y la C quedan pegadas (la C nunca se recorta).
    const corte = texto.lastIndexOf(' ')
    const antes = corte > 0 ? texto.slice(0, corte) : ''
    const ultima = corte > 0 ? texto.slice(corte + 1) : texto
    return (
      <>
        {antes ? `${antes} ` : ''}
        <span style={{ whiteSpace: 'nowrap' }}>{ultima}{marca ? <>{'\u00A0'}{marca}</> : null}</span>
      </>
    )
  }
  const { antes, apellidoYCola } = apellidoConCola(texto)
  return (
    <>
      {antes ? `${antes} ` : ''}
      <span style={{ whiteSpace: 'nowrap' }}>{apellidoYCola}{marca ? <>{'\u00A0'}{marca}</> : null}</span>
    </>
  )
}

export function NombreDeLaFila({ nombre, corto: cortoDelPar, marca, alinear, style }: {
  nombre: string
  /** Forma corta ya resuelta contra el rival (`nombresConInicialDelPar`); sin ella, la del nombre solo. */
  corto?: string
  /** La C del capitán (o nada). */
  marca?: ReactNode
  alinear: 'left' | 'right'
  style?: CSSProperties
}) {
  const corto = cortoDelPar ?? nombreConInicial(nombre)
  const [usarCorto, setUsarCorto] = useState(false)
  const [cortoDesborda, setCortoDesborda] = useState(false)
  const medida = useRef<HTMLSpanElement | null>(null)
  const medidaCorta = useRef<HTMLSpanElement | null>(null)
  const conC = !!marca

  useLayoutEffect(() => {
    const el = medida.current
    if (!el || corto === nombre) {
      // Sin forma corta distinta no hay nada que medir: no se arrastra el estado de un nombre anterior.
      setUsarCorto(false)
      setCortoDesborda(false)
      return
    }
    const medir = () => {
      // Alto de una línea desde el tamaño de letra (un line-height sin unidad no se resuelve igual en todo navegador).
      const alto = (parseFloat(getComputedStyle(el).fontSize) || 0) * ALTO_DE_LINEA
      // Sin layout (alto 0, p. ej. en pruebas) no se decide nada: queda el nombre completo.
      if (alto <= 0 || el.clientWidth === 0) return
      // Margen de media línea: la C del capitán (sello de 18 px) agranda 1-2 px su línea y con «+1» un nombre de 2 líneas
      // con C se tomaba por 3 («Cristián Ross Sr. C» medía 39 px y caía a «C. / Ross Sr.»). Las líneas van de a `alto`.
      const masDeDosLineas = el.scrollHeight > alto * (LINEAS_MAXIMAS + 0.5)
      const palabraQueNoCabe = el.scrollWidth > el.clientWidth + 1
      setUsarCorto(masDeDosLineas || palabraQueNoCabe)
      const c = medidaCorta.current
      setCortoDesborda(!!c && c.clientWidth > 0 && c.scrollWidth > c.clientWidth + 1)
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [nombre, corto, conC])

  const texto: CSSProperties = {
    ...style,
    lineHeight: ALTO_DE_LINEA,
    textAlign: alinear,
    overflowWrap: 'normal',
    wordBreak: 'normal',
    hyphens: 'none',
  }
  return (
    <span style={{ position: 'relative', display: 'block', minWidth: 0, width: '100%' }}>
      {/* Copia invisible del nombre completo, del mismo ancho: dice si cabe en 2 líneas sin cortar palabras. */}
      <span ref={medida} aria-hidden data-testid="medida-del-nombre" style={{ ...texto, position: 'absolute', inset: '0 0 auto 0', visibility: 'hidden', pointerEvents: 'none', display: 'block' }}>
        {conMarca(nombre, marca)}
      </span>
      <span ref={medidaCorta} aria-hidden data-testid="medida-del-nombre" style={{ ...texto, position: 'absolute', inset: '0 0 auto 0', visibility: 'hidden', pointerEvents: 'none', display: 'block' }}>
        {conMarca(corto, marca)}
      </span>
      {/* Tope de 2 líneas también en la vista (último recurso si ni la forma corta cabe: «…», nunca media palabra). */}
      <span
        data-testid="nombre-de-la-fila"
        title={usarCorto ? nombre : undefined}
        style={{ ...texto, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: LINEAS_MAXIMAS, overflow: 'hidden' }}
      >
        {conMarca(usarCorto ? corto : nombre, marca, usarCorto && cortoDesborda)}
      </span>
    </span>
  )
}

/** Tamaños del nombre entero, de mayor a menor, dentro de la escala de DESIGN.md. */
export const ESCALA_DEL_NOMBRE_ENTERO = [16, 14, 13] as const

/**
 * Nombre que nunca se abrevia ni se corta (fila del cruce de la llave): los dos lados van siempre con el nombre completo,
 * partido en palabras, en hasta 2 líneas. Si así no cabe (más de 2 líneas, o una palabra sola más ancha que la columna),
 * baja un paso de `ESCALA_DEL_NOMBRE_ENTERO`. Si a ningún tamaño cabe en 2 líneas, el mayor en que ninguna palabra
 * desborda y que no usa más líneas que el último paso (sin tope de líneas): nunca «…» ni media palabra. Se mide con una copia invisible por tamaño y se vuelve a medir si cambia el ancho o el peso.
 *
 * Simetría (los dos lados de la fila del mismo tamaño): `onPaso` avisa el paso en que ESTE nombre cabe y `paso` impone
 * el de la fila (el menor tamaño de los dos lados, `FilaDelCruce`). Nunca se muestra más grande que el propio.
 */
export function NombreEnteroDeLaFila({ nombre, alinear, style, paso: pasoDeLaFila, onPaso }: {
  nombre: string
  alinear: 'left' | 'right'
  /** Sin `fontSize`: lo pone la escala. */
  style?: CSSProperties
  /** El paso de la escala que comparte la fila (índice de `ESCALA_DEL_NOMBRE_ENTERO`). */
  paso?: number
  /** El paso en que cabe este nombre, cada vez que se mide. */
  onPaso?: (paso: number) => void
}) {
  const [propio, setPropio] = useState(0)
  const medidas = useRef<Array<HTMLSpanElement | null>>([])
  const avisar = useRef(onPaso)
  // Antes de medir (los efectos corren en orden): la medición avisa al `onPaso` vigente sin re-medir si cambia.
  useLayoutEffect(() => { avisar.current = onPaso })
  const peso = style?.fontWeight

  useLayoutEffect(() => {
    const els = medidas.current
    const medir = () => {
      const sinLayout = (k: number) => !els[k] || els[k]!.clientWidth === 0
      const lineas = (k: number) => Math.round(els[k]!.scrollHeight / (ESCALA_DEL_NOMBRE_ENTERO[k] * ALTO_DE_LINEA))
      const ningunaPalabraDesborda = (k: number) => els[k]!.scrollWidth <= els[k]!.clientWidth + 1
      const i = ESCALA_DEL_NOMBRE_ENTERO.findIndex((_, k) => {
        if (sinLayout(k)) return true // Sin layout (pruebas): el tamaño mayor.
        return lineas(k) <= LINEAS_MAXIMAS && ningunaPalabraDesborda(k)
      })
      const ultimo = ESCALA_DEL_NOMBRE_ENTERO.length - 1
      // En 2 líneas no cabe a ningún tamaño: bajar no gana nada si no ahorra líneas. El mayor en que ninguna palabra
      // desborda y que no usa más líneas que el último paso (dos apellidos no arrastran al rival a 13 px por nada).
      // Si a ningún tamaño caben las palabras, el último.
      const sinGanar = i === -1 ? ESCALA_DEL_NOMBRE_ENTERO.findIndex((_, k) => ningunaPalabraDesborda(k) && lineas(k) <= lineas(ultimo)) : i
      const p = sinGanar === -1 ? ultimo : sinGanar
      setPropio(p)
      avisar.current?.(p)
    }
    medir()
    if (typeof ResizeObserver === 'undefined' || !els[0]) return
    const ro = new ResizeObserver(medir)
    ro.observe(els[0])
    return () => ro.disconnect()
    // El peso cambia el ancho (negrita de quien va arriba): se vuelve a medir.
  }, [nombre, peso])

  const texto = (tam: number): CSSProperties => ({
    ...style,
    fontSize: `${tam}px`,
    lineHeight: ALTO_DE_LINEA,
    textAlign: alinear,
    overflowWrap: 'normal',
    wordBreak: 'normal',
    hyphens: 'none',
  })
  const paso = Math.min(Math.max(propio, pasoDeLaFila ?? 0), ESCALA_DEL_NOMBRE_ENTERO.length - 1)
  const tam = ESCALA_DEL_NOMBRE_ENTERO[paso]
  return (
    <span style={{ position: 'relative', display: 'block', minWidth: 0, width: '100%' }}>
      {ESCALA_DEL_NOMBRE_ENTERO.map((t, k) => (
        <span
          key={t}
          ref={(el) => { medidas.current[k] = el }}
          aria-hidden
          data-testid="medida-del-nombre-entero"
          style={{ ...texto(t), position: 'absolute', inset: '0 0 auto 0', visibility: 'hidden', pointerEvents: 'none', display: 'block' }}
        >
          {nombre}
        </span>
      ))}
      <span data-testid="nombre-de-la-fila" data-tam={tam} style={{ ...texto(tam), display: 'block' }}>{nombre}</span>
    </span>
  )
}
