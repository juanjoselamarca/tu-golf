'use client'

import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { registerUrl } from '@/lib/auth/login-url'
import { FONT_SIZE } from '@/lib/font-size'
import { buttonClassName } from '@/components/ui/button-classes'

/** Copy de la invitación (decidido por Juanjo el 30-dic-2026). Una sola fuente: el componente y sus tests lo leen de acá. */
export const COPY_INVITACION_A_CREAR = {
  titulo: 'Tu ronda, en vivo',
  linea: 'Arma tu ronda y que la sigan en vivo.',
  boton: 'Crear cuenta gratis',
} as const

/** Tras registrarse, va directo a armar su ronda: es lo que ofrece la invitación. */
export const DESTINO_TRAS_CREAR_CUENTA = '/ronda-libre/nueva'

/**
 * Invitación a crear, al pie de lo que mira el espectador (ronda libre en vivo, ficha y en vivo del torneo). El
 * espectador ve todo sin cuenta; la cuenta es para crear y anotar, y esto se lo dice una vez, abajo, sin tapar nada.
 *
 * Solo sin sesión, y solo cuando AuthContext ya lo confirmó: mientras carga no se pinta, así quien tiene sesión nunca
 * la ve parpadear (y un fallo de red de Auth no baja al usuario: lo decide AuthContext, no un `getUser()` propio).
 */
export default function InvitacionACrear() {
  const { user, loading } = useAuth()
  if (loading || user) return null
  return (
    <section
      aria-labelledby="invitacion-a-crear-titulo"
      style={{
        maxWidth: 640, margin: '0 auto', padding: '24px 16px 32px',
        borderTop: '1px solid var(--border)', textAlign: 'center',
      }}
    >
      <h2 id="invitacion-a-crear-titulo" style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>
        {COPY_INVITACION_A_CREAR.titulo}
      </h2>
      <p style={{ margin: '8px 0 16px', fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>
        {COPY_INVITACION_A_CREAR.linea}
      </p>
      <Link href={registerUrl(DESTINO_TRAS_CREAR_CUENTA)} className={buttonClassName({ variant: 'nav', size: 'md' })}>
        {COPY_INVITACION_A_CREAR.boton}
      </Link>
    </section>
  )
}
