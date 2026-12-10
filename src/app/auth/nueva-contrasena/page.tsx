'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { buttonClassName, FOCO_VISIBLE } from '@/components/ui/button-classes'
import { AvisoCampo } from '@/components/ui/AvisoCampo'
import { Eye, EyeOff, Loader2 } from '@/components/icons'
import { PASSWORD_MIN_LENGTH } from '@/lib/auth/register-errors'
import { useNuevaContrasena } from './hooks/useNuevaContrasena'

const inputStyle: React.CSSProperties = {
  background:   'var(--input-bg)',
  color:        'var(--text)',
  borderRadius: '8px',
  padding:      '12px 44px 12px 12px',
  width:        '100%',
  fontSize:     '16px',
}

/** Borde y anillo dorados al enfocar (WCAG 2.4.7): sin esto el foco del teclado no se veía. */
const INPUT_CLASS =
  'border border-[color:var(--input-border)] focus:outline-none focus:border-[color:var(--brand-on-bg)] focus:ring-1 focus:ring-[color:var(--brand-on-bg)]'

const labelStyle: React.CSSProperties = { display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }

/** A dónde va «Pedir otro enlace»: /recuperar con el correo ya escrito si lo conocemos. */
function rutaRecuperar(email: string | null): string {
  return email ? `/recuperar?email=${encodeURIComponent(email)}` : '/recuperar'
}

export default function NuevaContrasenaPage() {
  const nc = useNuevaContrasena()
  const [ver, setVer] = useState(false)

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-surface)' }}>
      <div
        style={{
          background:   'var(--bg-card-light)',
          border:       '1px solid var(--border)',
          boxShadow:    'var(--shadow-lg)',
          borderRadius: '16px',
          padding:      'clamp(24px, 6vw, 40px)',
          maxWidth:     '420px',
          width:        '90%',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '6px' }}>
          <span style={{ fontFamily: '"Playfair Display", serif', fontSize: '26px', color: 'var(--text)', fontWeight: 700 }}>
            Golfers<span style={{ color: 'var(--brand-on-bg)' }}>+</span>
          </span>
        </div>

        {nc.estado === 'verificando' && (
          <div role="status" aria-label="Cargando" style={{ display: 'flex', justifyContent: 'center', padding: '40px 0', color: 'var(--text-2)' }}>
            <Loader2 size={24} className="animate-spin" />
          </div>
        )}

        {nc.estado === 'sin-sesion' && (
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', color: 'var(--text)', margin: '12px 0 8px' }}>
              El enlace ya no sirve
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-2)', lineHeight: 1.5, margin: '0 0 24px' }}>
              Venció o ya se usó. Pide uno nuevo y ábrelo en este mismo navegador.
            </p>
            <Link href="/recuperar" className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
              Pedir otro enlace
            </Link>
          </div>
        )}

        {nc.estado === 'sin-conexion' && (
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', color: 'var(--text)', margin: '12px 0 8px' }}>
              Sin conexión
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-2)', lineHeight: 1.5, margin: '0 0 24px' }}>
              Revisa tu internet y reintenta. No necesitas pedir otro enlace.
            </p>
            <Button type="button" variant="commit" size="lg" fullWidth onClick={nc.reintentar}>
              Reintentar
            </Button>
          </div>
        )}

        {nc.estado === 'listo' && (
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', color: 'var(--text)', margin: '12px 0 8px' }}>
              Contraseña guardada
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-2)', lineHeight: 1.5, margin: '0 0 24px' }}>
              Desde ahora entras con tu contraseña nueva.
            </p>
            {/* Navegación dura: la sesión cambió y el caché del router podía servir la pantalla vieja. */}
            <a href={nc.volverA} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
              Continuar
            </a>
          </div>
        )}

        {nc.estado === 'formulario' && (
          <>
            <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', color: 'var(--text)', textAlign: 'center', margin: '12px 0 4px' }}>
              Crea tu nueva contraseña
            </h1>
            {nc.email && (
              <p style={{ fontSize: '14px', color: 'var(--text-2)', textAlign: 'center', margin: '0 0 24px', overflowWrap: 'anywhere' }}>
                {nc.email}
              </p>
            )}

            <form
              onSubmit={(e) => { e.preventDefault(); void nc.guardar() }}
              noValidate
              style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: nc.email ? 0 : '24px' }}
            >
              {/* Para que el gestor de contraseñas del teléfono guarde la nueva con el correo correcto. */}
              <input type="email" name="username" autoComplete="username" value={nc.email ?? ''} readOnly hidden />

              <div>
                <label htmlFor="nueva-contrasena" style={labelStyle}>Contraseña nueva</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="nueva-contrasena"
                    type={ver ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres`}
                    value={nc.password}
                    onChange={(e) => nc.cambiarPassword(e.target.value)}
                    aria-invalid={nc.error?.campo === 'password' || undefined}
                    aria-describedby={nc.error?.campo === 'password' ? 'nueva-contrasena-error' : undefined}
                    className={INPUT_CLASS}
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => setVer(!ver)}
                    aria-label="Mostrar contraseñas"
                    aria-pressed={ver}
                    className={`${FOCO_VISIBLE} rounded-lg`}
                    style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '44px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    {ver ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {nc.error?.campo === 'password' && <AvisoCampo id="nueva-contrasena-error">{nc.error.mensaje}</AvisoCampo>}
              </div>

              <div>
                <label htmlFor="confirmar-contrasena" style={labelStyle}>Repítela</label>
                <input
                  id="confirmar-contrasena"
                  type={ver ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={nc.confirmacion}
                  onChange={(e) => nc.cambiarConfirmacion(e.target.value)}
                  aria-invalid={nc.error?.campo === 'confirmacion' || undefined}
                  aria-describedby={nc.error?.campo === 'confirmacion' ? 'confirmar-contrasena-error' : undefined}
                  className={INPUT_CLASS}
                  style={inputStyle}
                />
                {nc.error?.campo === 'confirmacion' && <AvisoCampo id="confirmar-contrasena-error">{nc.error.mensaje}</AvisoCampo>}
              </div>

              {nc.error?.campo === null && <AvisoCampo id="nueva-contrasena-error-general">{nc.error.mensaje}</AvisoCampo>}

              {nc.error?.campo === 'enlace' ? (
                <div>
                  <AvisoCampo id="nueva-contrasena-error-enlace">{nc.error.mensaje}</AvisoCampo>
                  <Link
                    href={rutaRecuperar(nc.email)}
                    className={`${buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })} mt-3`}
                  >
                    Pedir enlace al correo
                  </Link>
                </div>
              ) : (
                <Button type="submit" variant="commit" size="lg" fullWidth loading={nc.guardando}>
                  {nc.guardando ? 'Guardando…' : 'Guardar contraseña'}
                </Button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  )
}
