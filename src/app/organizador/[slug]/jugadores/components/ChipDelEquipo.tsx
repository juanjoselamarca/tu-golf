import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'

/**
 * El equipo de la copa a la vista, sin abrir la fila (ensayo LB Open, 7-dic: solo se veía «6 Junior · 6 Senior»).
 * Borde del color del lado y texto con su token sobre la superficie (AA en claro y oscuro); sin equipo, punteado.
 * No es tocable: el equipo se cambia abriendo la fila del inscrito. Lo usan la fila de Inscritos y la tarjeta del match.
 * `compacto` (tarjeta del match, 360 px): 13 px y menos relleno, para que el nombre del jugador no quede en 6 letras.
 */
export function ChipDelEquipo({ lado, lados, compacto = false }: {
  lado: LadoDeCopa | null
  lados: Record<LadoDeCopa, LadoDeLaCopa>
  compacto?: boolean
}) {
  const colores = lado ? EQUIPO_DE_COPA[lado] : null
  return (
    <span
      data-testid="chip-equipo"
      style={{
        // Un nombre de equipo largo se corta con «…» dentro de la fila (390 px), no la ensancha.
        display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', boxSizing: 'border-box',
        lineHeight: compacto ? '21px' : '29px', minHeight: compacto ? 24 : 32, padding: compacto ? '0 8px' : '0 12px',
        borderRadius: 999, fontSize: compacto ? 13 : 15,
        fontWeight: 700, whiteSpace: 'nowrap', background: 'transparent',
        border: colores ? `1.5px solid ${colores.relleno}` : '1px dashed var(--border-md)',
        color: colores ? colores.texto : 'var(--text-2)',
      }}
    >
      {lado ? lados[lado].nombre : 'Sin equipo'}
    </span>
  )
}
