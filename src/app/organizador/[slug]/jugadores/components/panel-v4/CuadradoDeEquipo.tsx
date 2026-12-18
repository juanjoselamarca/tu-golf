import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'

/** La marca del equipo de la copa (diseño v4, regla 2): cuadrado de 12 px con el color de su lado. Solo forma. */
export function CuadradoDeEquipo({ lado }: { lado: LadoDeCopa }) {
  return <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, flex: 'none', background: EQUIPO_DE_COPA[lado].relleno }} />
}
