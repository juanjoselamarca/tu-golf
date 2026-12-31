// Tabla hoyo a hoyo de un match de copa (MatchDetailTable con `equipos`), a tamaño de cancha (lienzo 10c):
// HOYO | jugador A | MATCH | jugador B. Círculo del color del equipo = ganó el hoyo; pelota dorada bajo el score =
// recibe golpe (palo), la misma de la tira de hoyos (`PuntoDeGolpe`); nunca un anillo, que se lee como birdie.
// Hoyo dado: el que lo gana queda con su círculo y el que lo dio, con «—».
import { ganadorDelHoyo } from '@/golf/formats/match-play'
import type { DueloDeEquipos, HoyoDelDuelo } from './MatchStrip'
import { FilaDePuntosDeGolpe, PuntoDeGolpe } from '../PuntoDeGolpe'

function Golpes({ h, lado, equipos, nombre }: { h: HoyoDelDuelo; lado: 'a' | 'b'; equipos: DueloDeEquipos; nombre: string }) {
  const jugado = !h.afterMatchEnd && h.result !== 'not_played'
  const gano = jugado && ganadorDelHoyo(h) === lado
  const dio = h.result === (lado === 'a' ? 'conceded_a' : 'conceded_b')
  const gross = lado === 'a' ? h.grossA : h.grossB
  const recibe = lado === 'a' ? h.strokesA : h.strokesB
  const valor = !jugado || dio ? null : gross != null && gross > 0 ? gross : null
  const relleno = gano ? equipos.colores[lado] : null
  const que = !jugado ? 'sin jugar' : dio ? 'dio el hoyo'
    : valor == null ? (gano ? 'le dieron el hoyo' : 'sin golpes anotados') : `${valor}${gano ? ', ganó el hoyo' : ''}`
  const golpe = recibe > 0 ? `, recibe ${recibe === 1 ? '1 golpe' : `${recibe} golpes`}` : ''
  return (
    <td style={{ padding: '4px 0', textAlign: 'center' }}>
      <span role="img" aria-label={`${nombre}: ${que}${golpe}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
        <span
          aria-hidden="true"
          className="num"
          style={{
            width: '32px', height: '32px', borderRadius: '50%', boxSizing: 'border-box',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', fontWeight: 700,
            background: relleno?.bg ?? 'transparent', color: relleno?.fg ?? (valor == null ? 'var(--text-3)' : 'var(--text)'),
          }}
        >
          {valor != null ? valor : gano ? (
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5 10 17 19 7" /></svg>
          ) : '—'}
        </span>
        <FilaDePuntosDeGolpe golpes={recibe} />
      </span>
    </td>
  )
}

function Leyenda({ color, texto }: { color?: string; texto: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
      {color ? <span aria-hidden style={{ width: '10px', height: '10px', borderRadius: '50%', background: color }} /> : <PuntoDeGolpe />}
      {texto}
    </span>
  )
}

export function TablaDeEquipos({ holes, nombreA, nombreB, equipos }: {
  holes: readonly HoyoDelDuelo[]
  nombreA: string
  nombreB: string
  equipos: DueloDeEquipos
}) {
  const th = { fontSize: '13px', fontWeight: 600, color: 'var(--text-2)', padding: '6px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '64px' }} />
          <col />
          <col style={{ width: '64px' }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" style={{ ...th, textAlign: 'left', paddingLeft: '6px' }}>HOYO</th>
            <th scope="col" style={{ ...th, textAlign: 'center', color: equipos.texto.a }}>{nombreA}</th>
            <th scope="col" style={{ ...th, textAlign: 'center' }}>MATCH</th>
            <th scope="col" style={{ ...th, textAlign: 'center', color: equipos.texto.b }}>{nombreB}</th>
          </tr>
        </thead>
        <tbody>
          {holes.map((h) => {
            const jugado = !h.afterMatchEnd && h.result !== 'not_played'
            const arriba = h.matchState > 0 ? 'a' : h.matchState < 0 ? 'b' : null
            const chip = arriba ? equipos.colores[arriba] : { bg: 'var(--text-3)', fg: 'var(--bg-surface)' }
            return (
              <tr key={h.numero} style={{ borderTop: '1px solid var(--border)', height: '48px' }}>
                <th scope="row" className="num" style={{ textAlign: 'left', paddingLeft: '6px', fontWeight: 400 }}>
                  <span style={{ display: 'block', fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>{h.numero}</span>
                  <span style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)' }}>Par {h.par}</span>
                </th>
                <Golpes h={h} lado="a" equipos={equipos} nombre={nombreA} />
                <td style={{ textAlign: 'center' }}>
                  {jugado && (
                    <span className="num" style={{ display: 'inline-flex', alignItems: 'center', height: '22px', padding: '0 8px', borderRadius: '999px', background: chip.bg, color: chip.fg, fontSize: '13px', fontWeight: 700 }}>
                      {h.matchState === 0 ? 'AS' : `${Math.abs(h.matchState)}UP`}
                    </span>
                  )}
                </td>
                <Golpes h={h} lado="b" equipos={equipos} nombre={nombreB} />
              </tr>
            )
          })}
        </tbody>
      </table>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '14px', paddingTop: '10px', fontSize: '13px', color: 'var(--text-2)' }}>
        <Leyenda color={equipos.colores.a.bg} texto={`Ganó ${equipos.nombres.a}`} />
        <Leyenda color={equipos.colores.b.bg} texto={`Ganó ${equipos.nombres.b}`} />
        <Leyenda texto="Palo" />
      </div>
    </div>
  )
}
