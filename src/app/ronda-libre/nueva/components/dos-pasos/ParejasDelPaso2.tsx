'use client'

import { Shuffle } from '@/components/icons'
import { hoyosPorTramoParejo, type Pareja } from '@/golf/formats/personalizado'
import { FONT_SIZE } from '@/lib/font-size'
import { conCompanero, parejasFijas, sortear, sorteoVigente, tramosDelSorteo } from '../../hooks/timba-del-formulario'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { secundario } from '../estilos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion, botonDeTextoStyle } from '../pantalla/Seccion'

const contraStyle: React.CSSProperties = { flex: 1, minWidth: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text)', overflowWrap: 'anywhere' }

/**
 * Las parejas de la Timba, cuando ya están los cuatro: fijas, se elige al compañero del creador; rotativas, se sortean y quedan
 * guardadas en la ronda. Con otra cantidad de jugadores lo que falta lo dice el pie.
 */
export function ParejasDelPaso2({ nueva }: { nueva: NuevaRonda }) {
  const { timba, setTimba } = nueva.timba
  const jugadores = nueva.jugadoresDeLaTimba
  if (!timba || timba.config.unidad === 'individual' || jugadores.length !== 4) return null
  const ids = jugadores.map(j => j.id)
  const nombres = ([a, b]: Pareja) => `${jugadores[a].nombre || 'Tú'} y ${jugadores[b].nombre || 'Tú'}`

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
        {parejas && <span style={contraStyle}>{nombres(parejas[0])} contra {nombres(parejas[1])}</span>}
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
          {tramosDelSorteo(orden).map(([p1, p2], i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ flex: 'none', minWidth: 64, fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
                {porTramo ? `${i * porTramo + 1} al ${(i + 1) * porTramo}` : `${i + 1}°`}
              </span>
              <span style={contraStyle}>{nombres(p1)} contra {nombres(p2)}</span>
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
