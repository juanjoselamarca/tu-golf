'use client'

import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { nombreCortoDeLaCancha } from '@/golf/courses/course-name'

interface GrupoScorerHeaderProps {
  currentHole: number
  modoLabel: string
  courseName: string
  anotadorNombre: string
  maxThru: number
  totalHoles: number
  onExit: () => void
  theme: ScorerTheme
  /** El ícono de guardado (`EstadoDelGuardado`), entre el hoyo y THRU. */
  estadoDeGuardado?: ReactNode
}

/** Nombre de la flecha de arriba a la izquierda para el lector de pantalla. */
export const ETIQUETA_SALIR_DEL_SCORER = 'Salir del scorer'

/** Header 48px del scorer de grupo (con identidad del anotador) + barra de progreso. */
export function GrupoScorerHeader({ currentHole, modoLabel, courseName, anotadorNombre, maxThru, totalHoles, onExit, theme, estadoDeGuardado }: GrupoScorerHeaderProps) {
  return (
    <>
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 12px', height: '48px', flexShrink: 0,
        borderBottom: `1px solid ${theme.border}`,
        background: theme.headerBg,
      }}>
        {/* La flecha del diseño aprobado (v26 Scorer / SinSenal): salir del scorer, ícono lucide de 44 px de toque con
            nombre («Salir del scorer»). Abajo, Anterior nunca es una ← sola: dice «← Anterior» o, con tres botones, el
            hoyo de destino («← 8», `GrupoNavBar`), así no hay dos flechas iguales en pantalla (Fable #1026 P1-A). Adónde
            lleva lo decide quien la monta (`useSalirDelScorer`: en una tarjeta de evento, la portada del evento). */}
        <button type="button" onClick={onExit} aria-label={ETIQUETA_SALIR_DEL_SCORER} data-testid="scorer-salir" style={{
          background: 'none', border: 'none', cursor: 'pointer', color: theme.textMuted, flexShrink: 0,
          padding: 0, marginLeft: '-10px', width: '44px', height: '44px',
          display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation',
        }}>
          <ArrowLeft size={24} strokeWidth={2} aria-hidden="true" />
        </button>
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <div style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '13px', fontWeight: 600, color: theme.goldText, letterSpacing: '0.05em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flexShrink: 0 }}>
              HOYO {currentHole}
            </div>
            <span style={{
              fontSize: '9px', fontWeight: 600, letterSpacing: '0.05em',
              padding: '2px 8px', borderRadius: '10px',
              // 0,10 y no 0,15: con el oro de texto en claro, el 0,15 compositado quedaba bajo 4,5:1 en 9 px.
              background: 'rgba(196,153,42,0.10)', color: theme.goldText,
              border: '1px solid rgba(196,153,42,0.25)',
              textTransform: 'uppercase' as const,
              // A 320 px no cabía y se partía en dos líneas: el hoyo no cede y el formato se corta con «…».
              whiteSpace: 'nowrap', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
            }}>
              {modoLabel}
            </span>
          </div>
          {/* Una línea: cede la cancha (nombre oficial completo sin recorrido; «…» si aún no cabe, nunca se recorta el «C.G.») y el anotador se ve siempre (con su propio tope). */}
          <div style={{ fontSize: '10px', color: theme.textFaint, marginTop: '1px', display: 'flex', justifyContent: 'center', alignItems: 'center', whiteSpace: 'nowrap', minWidth: 0 }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{nombreCortoDeLaCancha(courseName)}</span>
            {anotadorNombre && (
              <>
                <span style={{ flexShrink: 0, whiteSpace: 'pre' }}>{' · '}</span>
                {/* Lápiz en SVG de línea fina, no el emoji ✏️: el emoji se
                    pinta con el color del sistema (amarillo infantil en
                    Android, otro en iOS) y rompe el dorado del header. */}
                <span
                  style={{ color: theme.goldText, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', flexShrink: 0, maxWidth: '60%' }}
                  // El label pisa el contenido del span: sin el nombre, el
                  // lector de pantalla decía que hay un anotador y nunca quién.
                  aria-label={`Anotador de la ronda: ${anotadorNombre}`}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{anotadorNombre}</span>
                </span>
              </>
            )}
          </div>
        </div>
        {estadoDeGuardado}
        <div style={{ textAlign: 'right', minWidth: '60px' }}>
          <div style={{ fontSize: '10px', color: theme.textFaint, letterSpacing: '0.04em' }}>THRU</div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: theme.goldText }}>{maxThru}/{totalHoles}</div>
        </div>
      </header>

      {/* Progress bar */}
      <div style={{ height: '3px', background: 'var(--border)', flexShrink: 0 }}>
        <div style={{ height: '3px', background: theme.gold, width: `${(maxThru / totalHoles) * 100}%`, transition: 'width 0.3s ease' }} />
      </div>
    </>
  )
}
