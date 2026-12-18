'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { ArrowLeft } from '@/components/icons'
import { Portal, Z_OVERLAY } from '@/components/ui/Portal'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { FilaDelMatchPropuesto, LineaDelMatch } from '../../hooks/matchesPropuestos'
import { CuadradoDeEquipo } from './CuadradoDeEquipo'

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

const NOTA: CSSProperties = {
  margin: 0, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-surface)', border: '1px solid var(--border-md)',
  fontSize: 14, lineHeight: 1.45, color: 'var(--text-2)',
}

const BOTON: CSSProperties = {
  height: 48, borderRadius: 12, font: 'inherit', fontSize: 16, fontWeight: 600, cursor: 'pointer',
}

const BOTON_ICONO: CSSProperties = {
  width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', padding: 0,
}

/**
 * Pantalla 7 del diseño v4: los matches que la app propone al cerrar la inscripción. Cada match con su salida, los dos
 * jugadores con el cuadrado de su equipo y su HCP, quién recibe golpes y quién anota. «Usar estos matches» los arma de
 * un toque; «Cambiar» lleva a la pestaña Grupos. Pantalla completa sobre el panel (la flecha vuelve sin cambiar nada).
 */
export function MatchesPropuestos({ abierto, onCerrar, resumen, filas, columna, equipos, onCambiar, onUsar, ocupado }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cerrar = useRef(onCerrar)
  useEffect(() => { cerrar.current = onCerrar }, [onCerrar])
  useDialogFocus(ref, abierto, () => cerrar.current())

  useEffect(() => {
    if (!abierto) return
    // En html, no en body (como `BottomSheet`): el fondo no scrollea bajo la pantalla.
    const page = document.documentElement
    const overflow = page.style.overflow
    page.style.overflow = 'hidden'
    return () => { page.style.overflow = overflow }
  }, [abierto])

  if (!abierto) return null

  return (
    <Portal>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="matches-propuestos-titulo"
        tabIndex={-1}
        data-testid="matches-propuestos"
        style={{
          position: 'fixed', inset: 0, zIndex: Z_OVERLAY, background: 'var(--bg)', color: 'var(--text)',
          display: 'flex', flexDirection: 'column', outline: 'none',
        }}
      >
        <header style={{ flex: 'none', height: 56, display: 'grid', gridTemplateColumns: '44px 1fr 44px', alignItems: 'center', padding: '0 6px', borderBottom: '1px solid var(--border)' }}>
          <button type="button" onClick={onCerrar} aria-label="Volver al panel" style={BOTON_ICONO}>
            <ArrowLeft aria-hidden="true" style={{ width: 24, height: 24 }} strokeWidth={2} />
          </button>
          <h1 id="matches-propuestos-titulo" style={{ margin: 0, textAlign: 'center', fontSize: 16, fontWeight: 600 }}>Matches</h1>
          <span />
        </header>

        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '16px 16px 24px' }}>
          <div style={{ maxWidth: 640, margin: '0 auto' }}>
            <p style={NOTA}>
              <b style={{ color: 'var(--text)', fontWeight: 600 }}>{resumen.titulo}</b> {resumen.detalle}
            </p>
            <div aria-hidden="true" style={{ ...GRILLA, marginTop: 16, fontSize: 13, color: 'var(--text-2)' }}>
              <span>Salida</span><span /><span style={{ textAlign: 'right' }}>{columna}</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {filas.map((f) => (
                <li key={f.id} data-testid="match-propuesto" aria-label={`${f.nombre}${f.hora ? `, sale a las ${f.hora}` : ''}`} style={{ ...GRILLA, padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontWeight: 700, fontSize: 16, fontVariantNumeric: 'tabular-nums', lineHeight: '24px' }}>{f.hora ?? '—'}</span>
                  <span style={{ minWidth: 0 }}>
                    {f.jugadores.map((j, i) => (
                      <span key={j.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, minHeight: 24, marginTop: i > 0 ? 4 : 0 }}>
                        {j.lado && <CuadradoDeEquipo lado={j.lado} />}
                        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.nombre}</span>
                        <span className="sr-only">{j.lado ? `, ${equipos[j.lado]}` : ''}, {columna} {j.cifra || 'sin dato'}</span>
                      </span>
                    ))}
                  </span>
                  <span aria-hidden="true">
                    {f.jugadores.map((j, i) => (
                      <span key={j.id} style={{ display: 'block', textAlign: 'right', fontWeight: 700, fontSize: 16, lineHeight: '24px', fontVariantNumeric: 'tabular-nums', marginTop: i > 0 ? 4 : 0 }}>{j.cifra}</span>
                    ))}
                  </span>
                  <span style={{ gridColumn: '2 / 4', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginTop: 6, fontSize: 14, color: 'var(--text-2)' }}>
                    <span style={{ minWidth: 0, ...(f.linea ? COLOR_DE_LINEA[f.linea.tono] : null) }}>{f.linea?.texto ?? ''}</span>
                    <span style={{ flex: 'none', textAlign: 'right' }}>{f.anota}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer style={{
          flex: 'none', display: 'flex', gap: 10, padding: '12px 16px', paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
          background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', boxShadow: '0 -6px 16px rgba(26, 29, 36, 0.06)',
        }}>
          <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 640, margin: '0 auto' }}>
            <button type="button" onClick={onCambiar} disabled={ocupado} style={{ ...BOTON, flex: 1, background: 'var(--bg-surface)', color: ocupado ? 'var(--text-2)' : 'var(--text)', border: '1px solid var(--border-md)', cursor: ocupado ? 'not-allowed' : 'pointer' }}>
              Cambiar
            </button>
            <button type="button" onClick={onUsar} disabled={ocupado} aria-busy={ocupado || undefined} style={{
              // Ocupado se ve apagado, como el pie del panel (`--panel-boton-apagado`): no invita a un segundo toque.
              ...BOTON, flex: 2, border: 'none', cursor: ocupado ? 'not-allowed' : 'pointer',
              background: ocupado ? 'var(--panel-boton-apagado)' : 'var(--brand)', color: ocupado ? 'var(--text-2)' : '#1a1d24',
            }}>
              {ocupado ? 'Armando…' : 'Usar estos matches'}
            </button>
          </div>
        </footer>
      </div>
    </Portal>
  )
}
