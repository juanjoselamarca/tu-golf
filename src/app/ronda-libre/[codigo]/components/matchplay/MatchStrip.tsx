// Strip compacto hoyo-a-hoyo del match play (estilo Ryder Cup). La vista de espectador de match play es la
// referencia de Juanjo para vistas de juego: la copa Ryder del torneo la reutiliza con los colores de sus equipos.
import { golpesDeVentajaEnHoyo, type MatchHoleDetail } from '@/golf/formats/match-play'
import { CasillaDeHoyo, type ColoresDelDuelo } from '../CasillaDeHoyo'
import { LEYENDA_DEL_PUNTO_DE_GOLPE, PuntoDeGolpe } from '../PuntoDeGolpe'

/** Lo que la vista hoyo a hoyo necesita de cada hoyo del match (el motor da más). */
export type HoyoDelDuelo = Pick<MatchHoleDetail,
  'numero' | 'par' | 'grossA' | 'grossB' | 'strokesA' | 'strokesB' | 'netoA' | 'netoB' | 'result' | 'matchState' | 'afterMatchEnd'>

/**
 * Match de una copa por equipos: casillas con el color y la letra de cada equipo, los hoyos que faltan vacíos
 * (se ve cuánto queda), un punto dorado bajo los hoyos con golpe (y, si hay alguno, su leyenda: sin ella el anotador
 * veía puntos sin explicar al llegar desde Finalizar, simulación LB 9-dic) y sin encabezado (la fila del match ya lo da).
 */
export interface DueloDeEquipos {
  colores: ColoresDelDuelo
  /** Color de texto de cada equipo sobre la superficie (en oscuro no es el del relleno). */
  texto: { a: string; b: string }
  /** Letra de la casilla ganada ("J", "S"). */
  etiquetas: { a: string; b: string }
  /** Nombre de cada equipo, para la leyenda ("Ganó Junior"). */
  nombres: { a: string; b: string }
}

export function ganadorDelHoyo(h: Pick<HoyoDelDuelo, 'result'>): 'a' | 'b' | null {
  if (h.result === 'won_a' || h.result === 'conceded_b') return 'a'
  if (h.result === 'won_b' || h.result === 'conceded_a') return 'b'
  return null
}

/**
 * El lado que recibe los golpes del hoyo, o null. Supone match play INDIVIDUAL (el motor da la diferencia de course
 * handicaps a uno solo: el otro queda en 0). En un four-ball recibirían los dos lados en el mismo hoyo: si ese formato
 * llega a esta tira, esto tiene que cambiar (hoy pintaría todo del color de A).
 */
function ladoQueRecibe(h: { strokesA: number; strokesB: number }): 'a' | 'b' | null {
  if (golpesDeVentajaEnHoyo(h) === 0) return null
  return h.strokesA >= h.strokesB ? 'a' : 'b'
}

export function MatchStrip({ mr, nombreA, nombreB, equipos }: {
  mr: { holes: readonly HoyoDelDuelo[] }
  nombreA: string
  nombreB: string
  equipos?: DueloDeEquipos
}) {
  const playedHoles = mr.holes.filter(h => !h.afterMatchEnd && h.result !== 'not_played')
  const firstName = nombreA.split(' ')[0]
  const secondName = nombreB.split(' ')[0]

  const renderCell = (h: HoyoDelDuelo) => {
    const ganador = ganadorDelHoyo(h)
    const jugado = !h.afterMatchEnd && h.result !== 'not_played'
    const label = ganador === 'a'
      ? equipos?.etiquetas.a ?? firstName[0]?.toUpperCase() ?? 'A'
      : ganador === 'b' ? equipos?.etiquetas.b ?? secondName[0]?.toUpperCase() ?? 'B' : '='
    const ventaja = golpesDeVentajaEnHoyo(h)
    // En match play solo recibe uno (a la diferencia de course handicaps): el que tiene más golpes en el hoyo.
    const recibe = ladoQueRecibe(h)
    const conGolpes = ventaja === 0 ? '' : `${ventaja === 1 ? ' · con golpe' : ` · con ${ventaja} golpes`}${equipos && recibe ? ` para ${equipos.nombres[recibe]}` : ''}`
    const que = !jugado
      ? (h.afterMatchEnd ? 'No se jugó' : 'Por jugar')
      : ganador === 'a' ? `${firstName} gana` : ganador === 'b' ? `${secondName} gana` : 'Empate'
    return (
      <div key={h.numero} style={{ flex: '0 0 auto', width: '30px' }}>
        <CasillaDeHoyo
          numero={h.numero}
          lado={!jugado ? (h.afterMatchEnd ? 'sin_jugar' : 'pendiente') : ganador ?? 'empate'}
          etiqueta={label}
          tamano={equipos ? 30 : 28}
          colores={equipos?.colores}
          golpes={equipos ? ventaja : undefined}
          colorDelGolpe={equipos ? (recibe ? equipos.texto[recibe] : '') : undefined}
          descripcion={`Hoyo ${h.numero} · Par ${h.par} · ${que}${equipos ? conGolpes : ''}`}
        />
      </div>
    )
  }

  if (equipos) {
    const filas: HoyoDelDuelo[][] = []
    for (let i = 0; i < mr.holes.length; i += 9) filas.push(mr.holes.slice(i, i + 9))
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {filas.map((fila, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>{fila.map(renderCell)}</div>
        ))}
        {(['a', 'b'] as const).filter(l => mr.holes.some(h => ladoQueRecibe(h) === l)).map(l => (
          // Una línea por lado que recibe: el punto lleva su color, así se sabe de quién es el golpe.
          <p key={l} data-testid="leyenda-punto-de-golpe" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', lineHeight: 1.35, color: 'var(--text-2)' }}>
            <PuntoDeGolpe color={equipos.texto[l]} />
            {LEYENDA_DEL_PUNTO_DE_GOLPE}: {equipos.nombres[l]}
          </p>
        ))}
      </div>
    )
  }

  return (
    <div style={{ marginTop: '16px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 10px', marginBottom: '8px',
      }}>
        <div style={{ fontSize: '13px', color: 'var(--text-3)', fontWeight: 600 }}>
          Hoyo a hoyo
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', fontSize: '13px', color: 'var(--text-2)', fontWeight: 600 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: 'var(--status-live-fg)' }} />
            {firstName}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: 'var(--text-3)' }} />
            Empate
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: 'var(--double)' }} />
            {secondName}
          </span>
        </div>
      </div>
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: '4px' }}>
        <div style={{ display: 'flex', gap: '5px', minWidth: 'min-content' }}>
          {playedHoles.slice(0, 9).map(renderCell)}
          {playedHoles.length > 9 && (
            <div style={{ width: '1px', background: 'var(--border)', margin: '8px 2px' }} />
          )}
          {playedHoles.slice(9).map(renderCell)}
        </div>
      </div>
    </div>
  )
}
