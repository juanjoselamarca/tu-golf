'use client'

import { Shuffle } from '@/components/icons'
import { hoyosPorTramoParejo, type Pareja } from '@/golf/formats/personalizado'
import { FONT_SIZE } from '@/lib/font-size'
import { nombresCortosDelGrupo, nombresSinSegundoApellido } from '@/lib/iniciales'
import { useVersionQueCabe } from '../../hooks/useVersionQueCabe'
import { conCompanero, parejasFijas, sortear, sorteoVigente, tramosDelSorteo } from '../../hooks/timba-del-formulario'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { secundario } from '../estilos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion, botonDeTextoStyle } from '../pantalla/Seccion'

// Las columnas crecen parejo hasta lo que mide cada nombre: solo el que ni acortado cabe termina en «…».
const lineaStyle: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, max-content) auto minmax(0, max-content)', justifyContent: 'start', whiteSpace: 'pre' }
const nombreStyle: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis' }

const medidaStyle: React.CSSProperties = { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', width: 'max-content' }

type ParejasDelTramo = readonly [Pareja, Pareja]

/**
 * Cómo se escriben los nombres en TODAS las parejas de la lista: enteros si caben en todas las líneas; si no, cortos; y si
 * tampoco, sin el segundo apellido. Una sola decisión para la lista: nadie sale entero en una fila y corto en la otra.
 */
function useNombresDeLasParejas(enteros: readonly string[], tramos: readonly ParejasDelTramo[]) {
  const cortos = nombresCortosDelGrupo(enteros)
  const versiones = [enteros, cortos, nombresSinSegundoApellido(cortos)]
  const textos = versiones.map(nombres => tramos.flat().map(p => p.map(i => nombres[i]).join(' · ')).join('\n'))
  const { caja, medida, version } = useVersionQueCabe(textos.join('\n'))
  return {
    enteros, aLaVista: versiones[version], caja,
    regla: <span ref={medida} aria-hidden="true" style={medidaStyle}>{textos.map((t, i) => <span key={i} style={{ display: 'table' }}>{t}</span>)}</span>,
  }
}
/**
 * «1 al 6». Ocupa lo que la más larga de la lista («13 al 18»), con cualquier tamaño de letra: los nombres tienen el mismo lugar en
 * todas las filas y se miden en una sola.
 */
function EtiquetaDelTramo({ texto, laMasLarga }: { texto: string; laMasLarga: string }) {
  return (
    <span style={{ flex: 'none', minWidth: 64, display: 'grid', whiteSpace: 'nowrap', fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ gridArea: '1 / 1' }}>{texto}</span>
      <span aria-hidden="true" style={{ gridArea: '1 / 1', visibility: 'hidden' }}>{laMasLarga}</span>
    </span>
  )
}
type NombresDeLasParejas = ReturnType<typeof useNombresDeLasParejas>

/** Dos parejas, una por línea: un nombre largo nunca tapa a su compañero. El lector de pantalla oye quién va contra quién. */
function DosParejas({ nombres, parejas, mide }: { nombres: NombresDeLasParejas; parejas: ParejasDelTramo; mide: boolean }) {
  const { enteros, aLaVista } = nombres
  return (
    <span style={{ position: 'relative', flex: 1, minWidth: 0, overflow: 'hidden', fontSize: FONT_SIZE.small, lineHeight: 1.5, color: 'var(--text)' }}>
      <span className="sr-only">{parejas.map(p => p.map(i => enteros[i]).join(' y ')).join(' contra ')}</span>
      <span ref={mide ? nombres.caja : undefined} aria-hidden="true" style={{ display: 'block' }}>
        {parejas.map(([a, b], i) => (
          <span key={i} style={lineaStyle}>
            <span style={nombreStyle}>{aLaVista[a]}</span><span>{' · '}</span><span style={nombreStyle}>{aLaVista[b]}</span>
          </span>
        ))}
      </span>
      {mide && nombres.regla}
    </span>
  )
}

/**
 * Las parejas de la Timba, cuando ya están los cuatro: fijas, se elige al compañero del creador; rotativas, se sortean y quedan
 * guardadas en la ronda. Con otra cantidad de jugadores lo que falta lo dice el pie.
 */
export function ParejasDelPaso2({ nueva }: { nueva: NuevaRonda }) {
  const { timba } = nueva.timba
  if (!timba || timba.config.unidad === 'individual' || nueva.jugadoresDeLaTimba.length !== 4) return null
  return <ConLosCuatro nueva={nueva} timba={timba} />
}

function ConLosCuatro({ nueva, timba }: { nueva: NuevaRonda; timba: NonNullable<NuevaRonda['timba']['timba']> }) {
  const { setTimba } = nueva.timba
  const jugadores = nueva.jugadoresDeLaTimba
  const ids = jugadores.map(j => j.id)
  const fijas = timba.config.unidad === 'parejas_fijas'
  const parejas = fijas ? parejasFijas(timba, ids) : null
  const orden = fijas ? null : sorteoVigente(timba, ids)
  const tramos = orden ? tramosDelSorteo(orden) : parejas ? [parejas] : []
  const nombres = useNombresDeLasParejas(jugadores.map(j => j.nombre || 'Tú'), tramos)

  if (fijas) {
    return (
      <Seccion id="nueva-ronda-parejas" titulo="Tu pareja">
        <OpcionesEnFila<string>
          tituloId="nueva-ronda-parejas"
          compacta
          opciones={jugadores.slice(1).map(j => ({ valor: j.id, texto: j.nombre }))}
          valor={timba.companeroDelCreador}
          onElegir={id => setTimba(conCompanero(timba, id))}
        />
        {parejas && <DosParejas nombres={nombres} parejas={parejas} mide />}
      </Seccion>
    )
  }

  const porTramo = hoyosPorTramoParejo(nueva.forma.holes)
  const etiquetaDe = (i: number) => (porTramo ? `${i * porTramo + 1} al ${(i + 1) * porTramo}` : `${i + 1}°`)
  const volverASortear = () => setTimba(sortear(timba, ids))
  return (
    <Seccion
      id="nueva-ronda-parejas"
      titulo="Parejas"
      accion={orden && <button type="button" onClick={volverASortear} style={{ ...botonDeTextoStyle, margin: '-10px 0' }}>Volver a sortear</button>}
    >
      {orden ? (
        <ol aria-label="Parejas" style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--border)' }}>
          {tramos.map((parejasDelTramo, i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <EtiquetaDelTramo texto={etiquetaDe(i)} laMasLarga={etiquetaDe(tramos.length - 1)} />
              <DosParejas nombres={nombres} parejas={parejasDelTramo} mide={i === 0} />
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
