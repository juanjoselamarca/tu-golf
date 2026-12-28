import { useId, type CSSProperties } from 'react'
import { X } from '@/components/icons'
import { formatearHandicap } from '@/golf/handicap-index-range'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { FONT_SIZE } from '@/lib/font-size'

/** Lo que la fila dice del match del jugador (match play neto): su HCP de juego y si da o recibe golpes. */
export interface HcpDelJugadorEnElMatch {
  /** HCP con que juega el match (`useHcpDeJuegoDelMatch`, la cadena de la tarjeta); null = aún no se sabe: no se muestra. */
  hcp: number | null
  /** Sin índice: la tarjeta lo hace jugar con índice 0 y se avisa (su HCP y su ventaja son los de ese 0). */
  sinIndice: boolean
  /** «Recibe 3 golpes» / «Da 3 golpes» (`textoDeLaVentaja`); null = no aplica o mismo HCP. */
  ventaja: string | null
  recibe: boolean
}

/**
 * Un jugador en la tarjeta del match (inbox Juanjo 10-dic e9ac46ab): el nombre COMPLETO, aunque tome dos líneas (antes el
 * chip del equipo lo dejaba en «Alberto Ch…»); el equipo es una barra de su color y su nombre en la línea de abajo, junto
 * al HCP de juego y quién da golpes. Tocar el nombre abre «Cambiar a X por…»; la × lo saca del grupo.
 */
export function FilaDelJugadorDelGrupo({ nombre, grupo, aprobado, equipo, match, moviendo, onTocar, onSacar }: {
  nombre: string
  /** Nombre del grupo, para la etiqueta de «Sacar». */
  grupo: string
  aprobado: boolean
  /** Copa: el lado y el nombre de su equipo (sin equipo: lado null). undefined = no es copa. */
  equipo?: { lado: LadoDeCopa | null; nombre: string } | undefined
  match?: HcpDelJugadorEnElMatch | null
  moviendo: boolean
  onTocar: (() => void) | null
  onSacar: (() => void) | null
}) {
  const idDetalle = useId()
  const colores = equipo?.lado ? EQUIPO_DE_COPA[equipo.lado] : null
  const tocable = onTocar != null && aprobado
  const detalle = equipo != null || match?.hcp != null || !aprobado
  const columna: CSSProperties = { flex: '1 1 auto', minWidth: 0, minHeight: '44px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }
  const contenido = (
    <>
      <span
        style={{
          fontSize: FONT_SIZE.body, fontWeight: 600, lineHeight: 1.3, color: 'var(--text)', overflowWrap: 'anywhere',
          ...(tocable ? { textDecoration: 'underline', textDecorationColor: 'var(--border-md)', textUnderlineOffset: '4px' } : {}),
        }}
      >
        {nombre}
      </span>
      {detalle && (
        // Tres líneas, cada una con un solo dato: equipo (y pendiente), HCP con que juega, y la ventaja del match. El HCP y
        // la ventaja son lo que el comité busca («quién le da palo a quién»): 16 px en `--text`.
        <span id={idDetalle} data-testid="detalle-jugador" style={{ display: 'flex', flexDirection: 'column', rowGap: '2px', marginTop: '2px' }}>
          {(equipo || !aprobado) && (
            <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: '6px', fontSize: FONT_SIZE.caption, lineHeight: 1.35, color: 'var(--text-2)' }}>
              {equipo && (
                <span style={{ fontWeight: 600, color: colores ? colores.texto : 'var(--text-2)' }}>{equipo.lado ? equipo.nombre : 'Sin equipo'}</span>
              )}
              {!aprobado && (
                // Pendiente de aprobación: está en el grupo pero no juega ni ocupa cupo hasta que se apruebe.
                <span style={{ fontWeight: 600, color: 'var(--status-warn-fg)' }}>{equipo ? '· ' : ''}Pendiente</span>
              )}
            </span>
          )}
          {match?.hcp != null && (
            <span data-testid="hcp-del-match" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: '8px', fontSize: FONT_SIZE.body, lineHeight: 1.35, color: 'var(--text)' }}>
              <span>HCP {formatearHandicap(match.hcp)}</span>
              {match.sinIndice && (
                <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--status-warn-fg)' }}>Sin índice: juega con 0</span>
              )}
            </span>
          )}
          {match?.ventaja && (
            <span data-testid="ventaja-del-match" style={{ fontSize: FONT_SIZE.body, lineHeight: 1.35, fontWeight: match.recibe ? 700 : 400, color: 'var(--text)' }}>
              {match.ventaja}
            </span>
          )}
        </span>
      )}
    </>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: '10px', borderTop: '1px solid var(--border)', padding: '6px 0' }}>
      {equipo && (
        // El color del equipo de un vistazo; el nombre del equipo va en texto abajo (no depende solo del color).
        <span
          aria-hidden="true"
          data-testid="barra-equipo"
          style={{ flexShrink: 0, width: '4px', borderRadius: '2px', background: colores ? colores.relleno : 'transparent', border: colores ? 'none' : '1px dashed var(--border-md)' }}
        />
      )}
      {tocable ? (
        // Primer toque del cambio: abre la hoja con los de su equipo (el segundo toque elige). Todo el bloque es el
        // blanco de 44 px; el detalle se lee igual con lector de pantalla (`aria-describedby`).
        <button
          type="button"
          aria-label={`Cambiar a ${nombre}`}
          aria-describedby={detalle ? idDetalle : undefined}
          disabled={moviendo}
          onClick={() => onTocar?.()}
          style={{ ...columna, padding: 0, background: 'transparent', border: 'none', font: 'inherit', textAlign: 'left', cursor: moviendo ? 'wait' : 'pointer', touchAction: 'manipulation' }}
        >
          {contenido}
        </button>
      ) : (
        <div style={columna}>{contenido}</div>
      )}
      {onSacar && (
        <button
          type="button"
          aria-label={`Sacar a ${nombre} de ${grupo}`}
          disabled={moviendo}
          onClick={onSacar}
          style={{ flexShrink: 0, alignSelf: 'center', background: 'transparent', border: 'none', color: 'var(--text-2)', minWidth: '44px', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: moviendo ? 'wait' : 'pointer', opacity: moviendo ? 0.5 : 1 }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
