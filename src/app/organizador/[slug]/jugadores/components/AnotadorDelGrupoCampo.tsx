'use client'

import { COPY_SIN_ANOTADOR, type CandidatoAAnotar } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { inputStyle } from '../styles'

interface Props {
  grupoId: string
  nombre: string
  anotadorUserId: string | null
  candidatos: readonly CandidatoAAnotar[]
  guardando: boolean
  /** Otro grupo se está guardando: este espera. */
  enEspera: boolean
  onElegir: (grupoId: string, userId: string | null) => void
}

/** «Anota»: quién lleva la tarjeta del grupo. Antes de iniciar, en el paso Grupos. */
export function AnotadorDelGrupoCampo({ grupoId, nombre, anotadorUserId, candidatos, guardando, enEspera, onElegir }: Props) {
  const fuera = anotadorUserId != null && !candidatos.some((c) => c.userId === anotadorUserId)
  return (
    <label style={{ display: 'block', marginTop: '10px', fontSize: '12px', color: 'var(--text-2)' }}>
      Anota
      <select
        aria-label={`Quién anota ${nombre}`}
        data-testid={`anotador-de-${grupoId}`}
        value={anotadorUserId ?? ''}
        disabled={guardando || enEspera}
        onChange={(e) => onElegir(grupoId, e.target.value || null)}
        style={{ ...inputStyle, display: 'block', width: '100%', minHeight: '44px', marginTop: '6px', opacity: guardando ? 0.6 : 1 }}
      >
        <option value="">{COPY_SIN_ANOTADOR}</option>
        {candidatos.map((c) => (
          <option key={c.userId} value={c.userId}>{c.grupo ? `${c.nombre} · ${c.grupo}` : c.nombre}</option>
        ))}
        {/* Quedó elegido alguien que ya no sale con este grupo (cambió la hora o el grupo): se muestra, no se esconde. */}
        {fuera && <option value={anotadorUserId}>Alguien de otra salida</option>}
      </select>
    </label>
  )
}
