'use client'

import { teeLabel } from '@/golf/courses/category-tee-options'
import { colorDeTee } from '@/golf/courses/tees-de-recorridos'
import { nombreDeLaCarta, normalizeGender } from '@/golf/courses/gender-variant'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import { colores, input, inputQueBloquea } from './estilos'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  tees: CourseTee[]
  /** null = el jugador tiene que elegir su tee (no puede heredar el de la ronda): se muestra «Elige tee». */
  valor: string | null
  onElegir: (tee: string) => void
  etiquetaAccesible: string
}

/**
 * ¿Hay un tee que elegir? Con uno solo, únicamente si el jugador no lo tiene: no puede usar el de la ronda (el rojo para un
 * varón) y tiene que elegirlo él, con «Elige tee».
 */
export const hayTeeQueElegir = (tees: readonly CourseTee[], valor: string | null) => tees.length > 1 || (tees.length === 1 && valor == null)

/**
 * Tee propio de un jugador. Se oculta cuando la cancha publica un solo tee: sin
 * alternativa, el selector no aporta nada y ocupa una fila en pantalla chica.
 *
 * El tee por jugador NO es cosmético: cada tee tiene su slope y su CR, así que
 * de él salen los golpes que ese jugador recibe.
 */
export function SelectorDeTeeDelJugador({ tees, valor, onElegir, etiquetaAccesible }: Props) {
  if (!hayTeeQueElegir(tees, valor)) return null

  // En canchas de 27 hoyos llegan sólo los tees de la combinación elegida
  // ("blanco_roja_azul"): basta el color. Si hay colores repetidos (la
  // combinación no publica tees y llegan todos), se muestra el nombre completo.
  const coloresDeTee = tees.map(t => colorDeTee(t.nombre))
  const bastaElColor = new Set(coloresDeTee).size === coloresDeTee.length

  return (
    <select
      value={valor ?? ''}
      onChange={e => onElegir(e.target.value)}
      aria-label={etiquetaAccesible}
      aria-invalid={valor == null}
      title="Tee de salida"
      style={{
        ...input,
        minHeight: '44px',
        padding: '8px 10px',
        fontSize: FONT_SIZE.body,
        cursor: 'pointer',
        color: colores.texto,
        ...(valor == null ? inputQueBloquea : null),
      }}
    >
      {valor == null && <option value="" disabled>Elige tee</option>}
      {tees.map(t => {
        const val = t.nombre.toLowerCase()
        const nombre = teeLabel(bastaElColor ? colorDeTee(val) : val)
        // El rojo de la carta de DAMAS en una ficha VARONES: «Rojo · Damas», para que se vea de qué carta es.
        const genero = t.deOtraCarta ? normalizeGender(t.genero) : null
        return (
          <option key={val} value={val}>
            {genero ? `${nombre} · ${nombreDeLaCarta(genero)}` : nombre}
          </option>
        )
      })}
    </select>
  )
}
