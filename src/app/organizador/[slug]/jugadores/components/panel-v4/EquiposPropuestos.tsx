'use client'

import type { CSSProperties } from 'react'
import { JUGADORES_DEL_TRIO } from '@/golf/torneo/trio-de-parejas'
import { SIN_CIFRA, type FilaDelEquipoPropuesto } from '../../hooks/equiposPropuestos'
import type { EleccionDelTrio } from '../../hooks/propuestaDeEquipos'
import { AvisoDelTrio, PreguntaDelTrio } from '../TrioDeParejas'
import { BotonCambiar, BotonUsar, NOTA_DE_LA_PROPUESTA, PantallaDePropuesta } from './PantallaDePropuesta'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** «Cerró la inscripción: 8 de 8.» y «Armamos 4 parejas con su salida.» (`resumenDeLosEquipos`). */
  resumen: { titulo: string; detalle: string }
  filas: FilaDelEquipoPropuesto[]
  /** El formato tiene HCP de equipo (bola compartida): va la columna. En mejor bola cada uno juega con el suyo. */
  conHcp: boolean
  /** No se pudo leer el HCP: la columna dice «—» y se ofrece reintentar. */
  errorDeHcp: boolean
  onReintentarHcp: () => void
  /** Los que quedan sin equipo después de usar la propuesta. */
  sinEquipo: string[]
  unidad: { uno: string; varios: string }
  /** Scramble de parejas con uno sin pareja (pantalla 12): la pregunta del trío. null = no hay pregunta. */
  trio: { aprobados: number; nombre: string; conOficial: boolean; eleccion: EleccionDelTrio; equipo: string | null; elegir: (e: EleccionDelTrio) => void } | null
  onCambiar: () => void
  onUsar: () => void
  ocupado: boolean
}

/** El rótulo de la columna (la cifra ya viene formateada por `filasDeLosEquipos`). */
const COLUMNA = 'HCP'
const GRILLA: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 44px', columnGap: 8 }
const LINEA: CSSProperties = { fontSize: FONT_SIZE.body, lineHeight: '22px', color: 'var(--text-2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/**
 * Pantalla 12 del diseño v4: los equipos que la app propone al cerrar la inscripción, cada uno con sus jugadores, su
 * HCP (el del motor) y su salida con quién anota. En un Scramble de parejas con número impar queda uno sin pareja y la
 * app pregunta qué hacer (el trío del PR 9); «Usar estos equipos» espera esa respuesta. Pantalla completa sobre el panel.
 */
export function EquiposPropuestos(p: Props) {
  const { trio } = p
  const faltaElegir = trio != null && trio.eleccion == null
  const sinUnidad = `Sin ${p.unidad.uno}`
  return (
    <PantallaDePropuesta
      abierto={p.abierto}
      onCerrar={p.onCerrar}
      titulo="Equipos"
      testId="equipos-propuestos"
      pie={(
        <>
          {/* Con la pregunta abierta, un solo botón (mockup v4-12): primero se decide qué pasa con el que sobra. */}
          {!faltaElegir && <BotonCambiar onClick={p.onCambiar} ocupado={p.ocupado} />}
          <BotonUsar texto="Usar estos equipos" onClick={p.onUsar} ocupado={p.ocupado} deshabilitado={faltaElegir} />
        </>
      )}
    >
      {faltaElegir ? <AvisoDelTrio aprobados={trio.aprobados} /> : (
        <p style={NOTA_DE_LA_PROPUESTA}>
          <b style={{ color: 'var(--text)', fontWeight: 600 }}>{p.resumen.titulo}</b> {p.resumen.detalle}
        </p>
      )}
      {p.conHcp && (
        <div aria-hidden="true" style={{ ...GRILLA, marginTop: 16, fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>
          <span /><span style={{ textAlign: 'right' }}>{COLUMNA}</span>
        </div>
      )}
      <ul style={{ listStyle: 'none', margin: p.conHcp ? 0 : '8px 0 0', padding: 0 }}>
        {p.filas.map((f) => (
          <li key={f.id} data-testid="equipo-propuesto" style={{ ...GRILLA, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: FONT_SIZE.h2, fontWeight: 600, lineHeight: '24px', color: 'var(--text)' }}>
                {f.nombre}
                {f.trio && <span data-testid="marca-del-trio" style={{ fontWeight: 400, color: 'var(--text-2)' }}> · de {JUGADORES_DEL_TRIO}</span>}
                {p.conHcp && <span className="sr-only">, {COLUMNA} {f.cifra === '' ? 'leyendo' : f.cifra === SIN_CIFRA ? 'sin dato' : f.cifra}</span>}
              </span>
              <span style={{ ...LINEA, display: 'block' }}>{f.jugadores}</span>
              <span style={{ ...LINEA, display: 'block', fontSize: FONT_SIZE.small }}>{f.hora ? `Sale ${f.hora} · ` : ''}{f.anota}</span>
            </span>
            {p.conHcp && (
              <span aria-hidden="true" data-testid="hcp-del-equipo" style={{ textAlign: 'right', fontWeight: 700, fontSize: FONT_SIZE.h2, lineHeight: '24px', fontVariantNumeric: 'tabular-nums' }}>{f.cifra}</span>
            )}
          </li>
        ))}
        {p.sinEquipo.length > 0 && (
          <li data-testid="sin-equipo" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ display: 'block', fontSize: FONT_SIZE.h2, fontWeight: 600, lineHeight: '24px', color: 'var(--error-fg)' }}>{sinUnidad}</span>
            <span style={{ ...LINEA, display: 'block', whiteSpace: 'normal' }}>{p.sinEquipo.join(', ')}</span>
          </li>
        )}
      </ul>
      {p.errorDeHcp && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <p style={{ margin: 0, flex: 1, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>No se pudo leer el HCP de los equipos.</p>
          <button
            type="button"
            onClick={p.onReintentarHcp}
            style={{ minHeight: 44, padding: '0 8px', background: 'none', border: 'none', font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--brand-on-bg)', cursor: 'pointer' }}
          >
            Reintentar
          </button>
        </div>
      )}
      {trio && (
        <div style={{ marginTop: 16 }}>
          <PreguntaDelTrio
            nombre={trio.nombre}
            conOficial={trio.conOficial}
            ocupado={p.ocupado}
            elegido={trio.eleccion === 'trio'
              // Espacio duro: «de» y «3.» no se separan en dos líneas (el párrafo además se equilibra con textWrap).
              ? { texto: `${trio.nombre} juega en ${trio.equipo ?? 'un equipo'}, de\u00a03.` }
              : trio.eleccion === 'esperar' ? { texto: 'Esperamos a un jugador más: lo inscribes tú o entra con el link.' } : null}
            onSumar={() => trio.elegir('trio')}
            onEsperar={() => trio.elegir('esperar')}
            onCambiar={() => trio.elegir(null)}
            // El «Cambiar» del pie cambia los equipos; este vuelve a la pregunta (sirve tras sumar y tras esperar).
            textoCambiar="Cambiar respuesta"
          />
        </div>
      )}
    </PantallaDePropuesta>
  )
}
