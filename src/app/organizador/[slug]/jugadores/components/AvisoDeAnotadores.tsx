'use client'

import { AlertTriangle } from '@/components/icons'
import type { SalidaSinAnotador } from '../hooks/salidasSinAnotador'

interface Props {
  salidas: SalidaSinAnotador[]
  /** Elige al organizador para el primer grupo: la elección se extiende a los de su salida (`gruposQueTomanElAnotador`). */
  onAnotaElOrganizador: ((grupoId: string) => void) | null
  guardando: boolean
}

const nombresEnFrase = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`)

/** Qué salida no tiene anotador y, si en ella nadie tiene cuenta, el atajo «Anota el organizador» de un toque. */
export function AvisoDeAnotadores({ salidas, onAnotaElOrganizador, guardando }: Props) {
  if (salidas.length === 0) return null
  return (
    <div
      role="status"
      style={{
        display: 'flex', alignItems: 'flex-start', gap: '8px', margin: '0 0 12px', padding: '10px 12px',
        background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', borderRadius: '10px',
        fontSize: '13px', color: 'var(--text)',
      }}
    >
      <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--status-warn-fg)', marginTop: '1px' }} />
      <div style={{ display: 'grid', gap: '8px', minWidth: 0, flex: 1 }}>
        <span>Para iniciar, todos con anotador o ninguno.</span>
        {salidas.map((s) => (
          <div key={s.grupos[0]} style={{ display: 'grid', gap: '6px' }}>
            <span>
              {s.hora ? `Salida ${s.hora} · ` : ''}{nombresEnFrase(s.nombres)}: {s.sinCuenta
                ? 'nadie tiene cuenta. Elige al organizador o deja a todos sin anotador.'
                : 'falta quién anota.'}
            </span>
            {s.sinCuenta && s.organizadorPuede && onAnotaElOrganizador && (
              <button
                type="button"
                disabled={guardando}
                onClick={() => onAnotaElOrganizador(s.grupos[0])}
                style={{
                  justifySelf: 'start', minHeight: '44px', padding: '0 14px', borderRadius: '8px', border: '1px solid var(--border-md)',
                  background: 'var(--bg)', color: 'var(--text)', fontSize: '15px', fontWeight: 600,
                  cursor: guardando ? 'wait' : 'pointer', opacity: guardando ? 0.6 : 1, touchAction: 'manipulation',
                }}
              >
                Anota el organizador
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
