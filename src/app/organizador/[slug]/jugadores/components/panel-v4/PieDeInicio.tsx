'use client'

import { useRef } from 'react'
import { Lock } from '@/components/icons'
import { fechaCorta } from '@/lib/fecha-chile'
import { useAltoDeLaBarraFija } from '../../hooks/useAltoDeLaBarraFija'
import { useTecladoAbierto } from '../../hooks/useTecladoAbierto'
import { TEXTO_INICIAR_TORNEO } from '../TournamentActionsBar'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  /** `date_start` (AAAA-MM-DD). */
  fecha: string | null
  /** Todo lo obligatorio está listo (`sePuedeIniciar`): el botón se pinta dorado; si no, gris. */
  listo: boolean
  ocupado: boolean
  starting: boolean
  preparando: boolean
  /** Abre «Revisar e iniciar» (`RevisarEIniciarSheet`), que dice qué falta: gris también se toca. */
  onRevisar: () => void
  onAltura?: (px: number) => void
}

/** «El torneo se inicia el sáb 12 dic, en la cancha» (regla 6). */
export function fraseDelInicio(fecha: string | null): string {
  const dia = fechaCorta(fecha)
  return dia ? `El torneo se inicia el ${dia}, en la cancha` : 'El torneo se inicia en la cancha'
}

/** La línea con candado del pie: la del panel y la de «Revisar» son la misma. */
export function LineaDelInicio({ fecha }: { fecha: string | null }) {
  return (
    <p style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, textAlign: 'center' }}>
      <Lock aria-hidden="true" style={{ width: 16, height: 16, flex: 'none' }} strokeWidth={1.75} />
      {fraseDelInicio(fecha)}
    </p>
  )
}

/** El pie fijo del panel v4: cuándo se inicia, con candado, y «Revisar e iniciar». */
export function PieDeInicio({ fecha, listo, ocupado, starting, preparando, onRevisar, onAltura }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useAltoDeLaBarraFija(ref, onAltura)
  // Con el teclado abierto el pie sube con él y tapa el campo que se escribe: se esconde mientras dure.
  const tecladoAbierto = useTecladoAbierto()
  return (
    <div
      ref={ref}
      className="organizador-barra-acciones"
      data-testid="pie-de-inicio"
      style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50, background: 'var(--bg-surface)',
        borderTop: '1px solid var(--border)', boxShadow: '0 -6px 16px rgba(26, 29, 36, 0.06)',
        padding: '12px 16px', paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
        display: tecladoAbierto ? 'none' : 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
      }}
    >
      <LineaDelInicio fecha={fecha} />
      <button
        type="button"
        onClick={onRevisar}
        disabled={ocupado}
        data-listo={listo || undefined}
        style={{
          width: '100%', maxWidth: 640, height: 48, borderRadius: 12, border: 'none', font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600,
          background: listo ? 'var(--brand)' : 'var(--panel-boton-apagado)', color: listo ? '#1a1d24' : 'var(--text-2)',
          cursor: ocupado ? 'not-allowed' : 'pointer',
        }}
      >
        {preparando ? 'Preparando...' : starting ? 'Iniciando...' : TEXTO_INICIAR_TORNEO}
      </button>
    </div>
  )
}
