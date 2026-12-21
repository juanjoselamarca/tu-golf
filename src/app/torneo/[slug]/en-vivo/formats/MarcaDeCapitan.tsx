// La C del capitán de un equipo de la copa (inbox 10-dic: «la C es pobre y fea»): un sello cuadrado chico relleno con
// el color de SU equipo y la C en blanco, como el parche del capitán en la camiseta. Relleno sólido y no un anillo
// dorado: se lee al sol (el mismo par relleno/texto de las tiras del marcador, AA en claro y oscuro) y dice de qué
// equipo es sin sumar otro color.
// Letra de 12 px (piso de lectura al sol en la cancha) en un sello de 18 px. Va pegado al apellido del nombre (nunca
// queda sola en una línea). Decorativo: el lector oye «capitán» en la etiqueta de quien lo usa.
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA, TEXTO_SOBRE_LADO } from '@/lib/torneo/colores-de-copa'

/** Alto del sello: el mismo del «×2» del valor del match (una sola familia de marcas en la fila). */
export const ALTO_DE_MARCA_PX = 18

export function MarcaDeCapitan({ lado }: { lado: LadoDeCopa }) {
  return (
    <span
      aria-hidden
      data-testid="marca-de-capitan"
      className="num"
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
        width: `${ALTO_DE_MARCA_PX}px`, height: `${ALTO_DE_MARCA_PX}px`, borderRadius: '5px',
        background: EQUIPO_DE_COPA[lado].relleno, color: TEXTO_SOBRE_LADO,
        fontSize: '12px', fontWeight: 700, lineHeight: 1, verticalAlign: '2px',
      }}
    >
      C
    </span>
  )
}
