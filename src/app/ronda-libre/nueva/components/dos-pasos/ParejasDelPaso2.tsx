'use client'

import { Shuffle } from '@/components/icons'
import { hoyosPorTramoParejo, type Pareja } from '@/golf/formats/personalizado'
import { FONT_SIZE } from '@/lib/font-size'
import { conCompanero, parejasFijas, sortear, sorteoVigente, tramosDelSorteo } from '../../hooks/timba-del-formulario'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { secundario } from '../estilos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion, botonDeTextoStyle } from '../pantalla/Seccion'

// Las columnas crecen parejo hasta lo que mide cada nombre: el corto se lee entero y solo el largo termina en «…».
const lineaStyle: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, max-content) auto minmax(0, max-content)', justifyContent: 'start', whiteSpace: 'pre' }
const nombreStyle: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis' }

/** Dos parejas, una por línea: un nombre largo nunca tapa a su compañero. El lector de pantalla oye quién va contra quién. */
function DosParejas({ nombreDe, parejas }: { nombreDe: (i: number) => string; parejas: readonly [Pareja, Pareja] }) {
  return (
    <span style={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.small, lineHeight: 1.5, color: 'var(--text)' }}>
      <span className="sr-only">{parejas.map(p => p.map(nombreDe).join(' y ')).join(' contra ')}</span>
      <span aria-hidden="true" style={{ display: 'block' }}>
        {parejas.map(([a, b], i) => (
          <span key={i} style={lineaStyle}>
            <span style={nombreStyle}>{nombreDe(a)}</span><span>{' · '}</span><span style={nombreStyle}>{nombreDe(b)}</span>
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * Las parejas de la Timba, cuando ya están los cuatro: fijas, se elige al compañero del creador; rotativas, se sortean y quedan
 * guardadas en la ronda. Con otra cantidad de jugadores lo que falta lo dice el pie.
 */
export function ParejasDelPaso2({ nueva }: { nueva: NuevaRonda }) {
  const { timba, setTimba } = nueva.timba
  const jugadores = nueva.jugadoresDeLaTimba
  if (!timba || timba.config.unidad === 'individual' || jugadores.length !== 4) return null
  const ids = jugadores.map(j => j.id)
  const nombreDe = (i: number) => jugadores[i].nombre || 'Tú'

  if (timba.config.unidad === 'parejas_fijas') {
    const parejas = parejasFijas(timba, ids)
    return (
      <Seccion id="nueva-ronda-parejas" titulo="Tu pareja">
        <OpcionesEnFila<string>
          tituloId="nueva-ronda-parejas"
          compacta
          opciones={jugadores.slice(1).map(j => ({ valor: j.id, texto: j.nombre }))}
          valor={timba.companeroDelCreador}
          onElegir={id => setTimba(conCompanero(timba, id))}
        />
        {parejas && <DosParejas nombreDe={nombreDe} parejas={parejas} />}
      </Seccion>
    )
  }

  const orden = sorteoVigente(timba, ids)
  const porTramo = hoyosPorTramoParejo(nueva.forma.holes)
  const volverASortear = () => setTimba(sortear(timba, ids))
  return (
    <Seccion
      id="nueva-ronda-parejas"
      titulo="Parejas"
      accion={orden && <button type="button" onClick={volverASortear} style={{ ...botonDeTextoStyle, margin: '-10px 0' }}>Volver a sortear</button>}
    >
      {orden ? (
        <ol aria-label="Parejas" style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--border)' }}>
          {tramosDelSorteo(orden).map((parejasDelTramo, i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ flex: 'none', minWidth: 64, fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
                {porTramo ? `${i * porTramo + 1} al ${(i + 1) * porTramo}` : `${i + 1}°`}
              </span>
              <DosParejas nombreDe={nombreDe} parejas={parejasDelTramo} />
            </li>
          ))}
        </ol>
      ) : (
        <button
          type="button"
          onClick={volverASortear}
          style={{ ...secundario, flex: 'none', minHeight: 48, padding: '8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text)', fontWeight: 600 }}
        >
          <Shuffle size={20} strokeWidth={1.75} aria-hidden="true" />
          Sortear parejas
        </button>
      )}
    </Seccion>
  )
}
