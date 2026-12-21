'use client'

import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'

interface GrupoScorerHeaderProps {
  currentHole: number
  modoLabel: string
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
export function GrupoScorerHeader({ currentHole, modoLabel, anotadorNombre, maxThru, totalHoles, onExit, theme, estadoDeGuardado }: GrupoScorerHeaderProps) {
  return (
    <>
      <header style={{
        // iOS 27 blurs the top of the installed app unless a sticky or fixed bar sits there.
        position: 'sticky', top: 0, zIndex: 30,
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
        {/* Dos líneas, sin cortar lo que importa (inbox 10-dic: «SCRAMBL…» y el anotador cortado a 360 px): el hoyo, y
            debajo la modalidad completa y quién anota. La cancha no va: el anotador sabe dónde está y le comía el ancho. */}
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <div className="num" style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1.25, color: theme.goldText, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
            HOYO {currentHole}
          </div>
          <div style={{ fontSize: '13px', lineHeight: 1.3, color: theme.textMuted, display: 'flex', justifyContent: 'center', alignItems: 'center', whiteSpace: 'nowrap', minWidth: 0 }}>
            <span data-testid="scorer-modalidad" style={{ flexShrink: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{modoLabel}</span>
            {anotadorNombre && (
              <>
                <span aria-hidden="true" style={{ flexShrink: 0, whiteSpace: 'pre' }}>{' · '}</span>
                {/* Lápiz en SVG de línea fina, no el emoji ✏️: el emoji se pinta con el color del sistema (amarillo
                    infantil en Android, otro en iOS) y rompe el dorado del header. Si algo cede, cede el nombre. */}
                <span
                  style={{ color: theme.goldText, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', minWidth: 0 }}
                  // El label pisa el contenido del span: sin el nombre, el lector de pantalla decía que hay un anotador y nunca quién.
                  aria-label={`Anotador de la ronda: ${anotadorNombre}`}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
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
        <div style={{ textAlign: 'right', flexShrink: 0, minWidth: '44px' }}>
          <div style={{ fontSize: '13px', lineHeight: 1.25, color: theme.textMuted, letterSpacing: '0.04em' }}>THRU</div>
          <div className="num" style={{ fontSize: '16px', lineHeight: 1.25, fontWeight: 700, color: theme.goldText }}>{maxThru}/{totalHoles}</div>
        </div>
      </header>

      {/* Progress bar */}
      <div style={{ height: '3px', background: 'var(--border)', flexShrink: 0 }}>
        <div style={{ height: '3px', background: theme.gold, width: `${(maxThru / totalHoles) * 100}%`, transition: 'width 0.3s ease' }} />
      </div>
    </>
  )
}
