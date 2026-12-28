'use client'
import { FONT_SIZE } from '@/lib/font-size'
import Link from 'next/link'
import { PLACEHOLDER_CAMPO_HANDICAP } from '@/golf/handicap-index-range'
import { AvisoCampo } from '@/components/ui/AvisoCampo'
import { Button } from '@/components/ui/Button'
import { Check } from '@/components/icons'
import { ProBadge } from '@/components/billing/ProBadge'
import { NOMBRE_DE_PLAN, esPlanPago, tierDePerfil } from '@/golf/billing/nombre-de-plan'
import { planesUrl } from '@/lib/planes-url'
import { RUTA_NUEVA_CONTRASENA } from '@/lib/auth/nueva-contrasena'
import type { Profile } from '@/lib/data/perfil'
import type { useProfileEdit } from '../hooks/useProfileEdit'

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--input-border)',
  color: 'var(--text)',
  borderRadius: '8px',
  padding: '10px 12px',
  fontSize: FONT_SIZE.body,
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}

interface Props {
  profile: Profile
  userEmail: string | null
  edit: ReturnType<typeof useProfileEdit>
}

/**
 * Lo que dice la fila "Mi plan": el plan REAL del usuario.
 *
 * Antes era `<ProBadge tier="pro" />` fijo, así que a un free (los 48 de
 * producción el 01-nov-2026) su propio perfil le decía que tenía PRO. El badge
 * dorado es sólo para planes de pago; `free` va como texto.
 */
function PlanActual({ tier: raw }: { tier: string | null }) {
  const tier = tierDePerfil(raw)
  if (esPlanPago(tier)) return <ProBadge tier={tier} />
  return (
    <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text)', fontWeight: 600 }}>
      {NOMBRE_DE_PLAN[tier]}
    </span>
  )
}

export function AccountSection({ profile, userEmail, edit }: Props) {
  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid rgba(196,153,42,0.18)', borderRadius: '16px', padding: '18px 18px 20px', marginBottom: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', margin: 0 }}>
          Cuenta
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {edit.saved && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: FONT_SIZE.caption, color: 'var(--status-live-fg)' }}>
              <Check size={14} strokeWidth={2.5} /> Guardado
            </span>
          )}
          {!edit.editing && (
            <Button variant="nav" size="sm" onClick={() => edit.setEditing(true)}>
              Editar perfil
            </Button>
          )}
        </div>
      </div>

      {edit.editing ? (
        <div id="edit-form" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginBottom: '6px' }}>Nombre</label>
            <input
              type="text"
              value={edit.editName}
              onChange={(e) => edit.setEditName(e.target.value)}
              style={inputStyle}
              onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--brand-on-bg)')}
              onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(122,143,168,0.3)')}
            />
          </div>
          <div>
            <label htmlFor="perfil-indice" style={{ display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginBottom: '6px' }}>Índice Federación</label>
            {/* inputMode "text": el teclado decimal del iPhone no tiene signo y un plus se escribe "+2".
                Ya no se "normaliza" al salir del campo: parseFloat("+2") lo dejaba en 2 (un plus pasaba a 2). */}
            <input
              id="perfil-indice"
              type="text"
              inputMode="text"
              autoComplete="off"
              placeholder={PLACEHOLDER_CAMPO_HANDICAP}
              value={edit.editIndice}
              onChange={(e) => edit.setEditIndice(e.target.value)}
              {...edit.campoIndice.propsDelCampo}
              style={inputStyle}
              onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--brand-on-bg)')}
              onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(122,143,168,0.3)')}
            />
            {edit.campoIndice.aviso != null && <AvisoCampo id={edit.campoIndice.idAviso}>{edit.campoIndice.aviso}</AvisoCampo>}
            <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginTop: '4px', margin: '4px 0 0' }}>
              Golfers+ calcula su propio índice automáticamente basado en tus rondas.
            </p>
          </div>
          {edit.errorAlGuardar != null && (
            <AvisoCampo id="perfil-error-al-guardar">{edit.errorAlGuardar}</AvisoCampo>
          )}
          <div style={{ display: 'flex', gap: '10px', marginTop: '2px', flexWrap: 'wrap' }}>
            <Button variant="commit" size="md" onClick={edit.save} loading={edit.saving} disabled={edit.saving}>
              {edit.saving ? 'Guardando...' : 'Guardar cambios'}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onClick={edit.cancel}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {[
            ['Nombre', profile.name || '—'],
            ['Email', userEmail || '—'],
          ].map(([label, value], idx, arr) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--border)', gap: '12px' }}>
              <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>{label}</span>
              <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text)', fontWeight: 600, textAlign: 'right' }}>{value}</span>
            </div>
          ))}
          <Link
            href={`${RUTA_NUEVA_CONTRASENA}?next=${encodeURIComponent('/perfil')}`}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 0',
              borderBottom: '1px solid var(--border)',
              gap: '12px',
              textDecoration: 'none',
            }}
          >
            <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Contraseña</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text)', fontWeight: 600 }}>Cambiar</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-3)' }}>
                <path d="M9 18l6-6-6-6" />
              </svg>
            </span>
          </Link>
          <Link
            href={planesUrl('/perfil')}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 0',
              gap: '12px',
              textDecoration: 'none',
            }}
          >
            <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Mi plan</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <PlanActual tier={profile.subscription_tier} />
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-3)' }}>
                <path d="M9 18l6-6-6-6" />
              </svg>
            </span>
          </Link>
        </div>
      )}
    </div>
  )
}
