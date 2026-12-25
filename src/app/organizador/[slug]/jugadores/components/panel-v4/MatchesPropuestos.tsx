'use client'

import type { CSSProperties } from 'react'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { FilaDelMatchPropuesto, LineaDelMatch } from '../../hooks/matchesPropuestos'
import { CuadradoDeEquipo } from './CuadradoDeEquipo'
import { BotonCambiar, BotonUsar, NOTA_DE_LA_PROPUESTA, PantallaDePropuesta } from './PantallaDePropuesta'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** «Cerró la inscripción: 12 de 12.» y «Armamos 6 matches, …» (`resumenDeLaPropuesta`). */
  resumen: { titulo: string; detalle: string }
  filas: FilaDelMatchPropuesto[]
  /** El rótulo de la columna de números («HCP» o «Índice»). */
  columna: string
  /** El nombre de cada equipo, para el lector de pantalla (el cuadrado es solo forma). */
  equipos: Record<LadoDeCopa, string>
  /** Ajustar a mano: lleva a la pestaña Grupos. */
  onCambiar: () => void
  /** Escribe la propuesta (`useArmadoRapido.armarMatches`). */
  onUsar: () => void
  /** Se está escribiendo: los botones esperan. */
  ocupado: boolean
}

const COLOR_DE_LINEA: Record<LineaDelMatch['tono'], CSSProperties> = {
  recibe: { color: 'var(--brand-on-bg)', fontWeight: 600 },
  falta: { color: 'var(--error-fg)', fontWeight: 600 },
  neutro: { color: 'var(--text-2)' },
}

const GRILLA: CSSProperties = { display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 36px', columnGap: 8 }

/**
 * Pantalla 7 del diseño v4: los matches que la app propone al cerrar la inscripción. Cada match con su salida, los dos
 * jugadores con el cuadrado de su equipo y su HCP, quién recibe golpes y quién anota. «Usar estos matches» los arma de
 * un toque; «Cambiar» lleva a la pestaña Grupos. Pantalla completa sobre el panel (la flecha vuelve sin cambiar nada).
 */
export function MatchesPropuestos({ abierto, onCerrar, resumen, filas, columna, equipos, onCambiar, onUsar, ocupado }: Props) {
  return (
    <PantallaDePropuesta
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Matches"
      testId="matches-propuestos"
      pie={<><BotonCambiar onClick={onCambiar} ocupado={ocupado} /><BotonUsar texto="Usar estos matches" onClick={onUsar} ocupado={ocupado} /></>}
    >
      <p style={NOTA_DE_LA_PROPUESTA}>
        <b style={{ color: 'var(--text)', fontWeight: 600 }}>{resumen.titulo}</b> {resumen.detalle}
      </p>
      <div aria-hidden="true" style={{ ...GRILLA, marginTop: 16, fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>
        <span>Salida</span><span /><span style={{ textAlign: 'right' }}>{columna}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {filas.map((f) => (
          <li key={f.id} data-testid="match-propuesto" aria-label={`${f.nombre}${f.hora ? `, sale a las ${f.hora}` : ''}`} style={{ ...GRILLA, padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontWeight: 700, fontSize: FONT_SIZE.body, fontVariantNumeric: 'tabular-nums', lineHeight: '24px' }}>{f.hora ?? '—'}</span>
            <span style={{ minWidth: 0 }}>
              {f.jugadores.map((j, i) => (
                <span key={j.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: FONT_SIZE.body, minHeight: 24, marginTop: i > 0 ? 4 : 0 }}>
                  {j.lado && <CuadradoDeEquipo lado={j.lado} />}
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.nombre}</span>
                  <span className="sr-only">{j.lado ? `, ${equipos[j.lado]}` : ''}, {columna} {j.cifra || 'sin dato'}</span>
                </span>
              ))}
            </span>
            <span aria-hidden="true">
              {f.jugadores.map((j, i) => (
                <span key={j.id} style={{ display: 'block', textAlign: 'right', fontWeight: 700, fontSize: FONT_SIZE.body, lineHeight: '24px', fontVariantNumeric: 'tabular-nums', marginTop: i > 0 ? 4 : 0 }}>{j.cifra}</span>
              ))}
            </span>
            <span style={{ gridColumn: '2 / 4', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginTop: 6, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
              <span style={{ minWidth: 0, ...(f.linea ? COLOR_DE_LINEA[f.linea.tono] : null) }}>{f.linea?.texto ?? ''}</span>
              <span style={{ flex: 'none', textAlign: 'right' }}>{f.anota}</span>
            </span>
          </li>
        ))}
      </ul>
    </PantallaDePropuesta>
  )
}
