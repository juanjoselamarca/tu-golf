'use client'

import { useState } from 'react'
import { Shuffle } from '@/components/icons'
import { textoSinEquipo } from '../hooks/candidatosPorEquipo'
import { FONT_SIZE } from '@/lib/font-size'

/** `etiqueta`: su número con el rótulo real del torneo («Índice 12,3» o «HCP 14», `etiquetaDelHandicap`). */
export interface SinPareja { id: string; nombre: string; etiqueta: string }

interface Props {
  /** Copa: inscritos aprobados con equipo y sin match; null = no es copa. */
  copa: { libres: number; sinEquipo: number; onArmar: () => void } | null
  /** Parejas (equipo de 2): los aprobados sin pareja; null = el formato no arma parejas. */
  parejas: { sinPareja: SinPareja[]; onArmar: (a: string, b: string) => Promise<boolean> } | null
  ocupado: null | 'armar' | 'pareja' | 'salidas' | 'cambio'
  /** Hay otra acción primaria en pantalla («Confirmar los N sugeridos»): el atajo pasa a secundario (un solo dorado). */
  secundario?: boolean
}

/** El botón del armado: dorado si es LA acción de la pantalla; contorno si hay otra primaria. */
export const botonPrincipal = (ocupado: boolean, secundario = false) => ({
  width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12,
  ...(secundario
    ? { border: '1.5px solid var(--brand-on-bg)', background: 'transparent', color: 'var(--brand-on-bg)' }
    : { border: 'none', background: 'var(--brand)', color: 'var(--brand-dark)' }),
  fontSize: FONT_SIZE.body, fontWeight: 600,
  cursor: ocupado ? 'wait' : 'pointer', opacity: ocupado ? 0.6 : 1, touchAction: 'manipulation' as const,
})
const nota = { margin: '8px 0 0', fontSize: FONT_SIZE.caption, lineHeight: 1.45, color: 'var(--text-2)' }

/** Los atajos del paso Grupos: «Armar matches» (copa) y parejas de a dos toques. Horarios y anotadores: el bloque de horarios. */
export function ArmadoRapido({ copa, parejas, ocupado, secundario = false }: Props) {
  const [marcado, setMarcado] = useState<string | null>(null)
  const nombreMarcado = parejas?.sinPareja.find((p) => p.id === marcado)?.nombre ?? null
  const tocar = async (id: string) => {
    if (!parejas || ocupado) return
    if (!marcado || !nombreMarcado) { setMarcado(id); return }
    if (marcado === id) { setMarcado(null); return }
    const a = marcado
    setMarcado(null)
    if (!(await parejas.onArmar(a, id))) setMarcado(a)
  }
  const nada = !(copa && (copa.libres > 0 || copa.sinEquipo > 0)) && !(parejas && parejas.sinPareja.length > 0)
  if (nada) return null
  return (
    <section aria-label="Armado rápido" style={{ margin: '0 0 20px', display: 'grid', gap: 16 }}>
      {copa && copa.libres > 0 && (
        <div>
          <button type="button" onClick={copa.onArmar} disabled={ocupado != null} aria-busy={ocupado === 'armar'} style={botonPrincipal(ocupado != null, secundario)}>
            <Shuffle size={20} aria-hidden="true" />
            {ocupado === 'armar' ? 'Armando…' : `Armar matches (${copa.libres} ${copa.libres === 1 ? 'jugador' : 'jugadores'})`}
          </button>
          <p style={nota}>Cruza por índice: el mejor de un equipo contra el mejor del otro. Pone horarios y un anotador por salida. Después puedes cambiar a cualquiera tocando su nombre.</p>
        </div>
      )}
      {copa && copa.sinEquipo > 0 && <p style={{ ...nota, margin: 0 }}>{textoSinEquipo(copa.sinEquipo)}</p>}

      {parejas && parejas.sinPareja.length > 0 && (
        <div>
          <h3 style={{ margin: 0, fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>Sin pareja ({parejas.sinPareja.length})</h3>
          <p role="status" style={{ ...nota, margin: '4px 0 8px', color: nombreMarcado ? 'var(--text)' : 'var(--text-2)', fontWeight: nombreMarcado ? 600 : 400 }}>
            {nombreMarcado ? `Elige con quién juega ${nombreMarcado}` : 'Toca a uno y después a su pareja.'}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {parejas.sinPareja.map((p) => {
              const esMarcado = p.id === marcado
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={esMarcado}
                    disabled={ocupado != null}
                    onClick={() => void tocar(p.id)}
                    style={{
                      width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                      padding: '0 16px', borderRadius: 12, fontSize: FONT_SIZE.body, textAlign: 'left', touchAction: 'manipulation',
                      background: 'var(--bg)', color: 'var(--text)',
                      border: esMarcado ? '2px solid var(--brand-on-bg)' : '1px solid var(--border-md)',
                      fontWeight: esMarcado ? 700 : 500, cursor: ocupado ? 'wait' : 'pointer', opacity: ocupado === 'pareja' ? 0.6 : 1,
                    }}
                  >
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nombre}</span>
                    <span style={{ flexShrink: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontWeight: 500 }}>
                      {esMarcado ? 'Elegido' : p.etiqueta}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

    </section>
  )
}
