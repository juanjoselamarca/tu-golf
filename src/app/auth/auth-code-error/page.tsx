import { buttonClassName } from '@/components/ui/button-classes'
import { ORIGEN_RECUPERAR } from '@/lib/auth/nueva-contrasena'

/**
 * Enlace del correo que no se pudo canjear. Con `?origen=recuperar` (enlace de «¿Olvidaste tu
 * contraseña?») lo principal es pedir otro: «Volver al login» era justo lo que el usuario no
 * podía hacer, y el 10-dic uno terminó creándose otra cuenta con Google.
 */
export default async function AuthCodeErrorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const esRecuperacion = params[ORIGEN_RECUPERAR.clave] === ORIGEN_RECUPERAR.valor

  const principal = esRecuperacion
    ? { href: '/recuperar', texto: 'Pedir otro enlace' }
    : { href: '/login', texto: 'Volver al login' }
  const secundario = esRecuperacion
    ? { href: '/login', texto: 'Volver al login' }
    : { href: '/recuperar', texto: '¿Olvidaste tu contraseña? Pide otro enlace' }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: '100vh', padding: '0 24px', textAlign: 'center',
      background: 'var(--bg)', color: 'var(--text)',
    }}>
      <div style={{ maxWidth: '360px', width: '100%' }}>
        <h1 style={{ fontFamily: '"Playfair Display", serif', color: 'var(--text)', fontSize: '26px', margin: '0 0 12px' }}>
          {esRecuperacion ? 'El enlace no se pudo abrir' : 'Error de autenticación'}
        </h1>
        <p style={{ margin: '0 0 28px', color: 'var(--text-2)', fontSize: '15px', lineHeight: 1.5 }}>
          {esRecuperacion
            ? 'Venció, ya se usó o se abrió en otro navegador. Pide uno nuevo y ábrelo en el mismo navegador donde lo pediste.'
            : 'El enlace expiró o ya fue usado. Intenta iniciar sesión de nuevo.'}
        </p>
        <a href={principal.href} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
          {principal.texto}
        </a>
        <a
          href={secundario.href}
          style={{ marginTop: '8px', minHeight: '44px', display: 'inline-flex', alignItems: 'center', padding: '0 12px', color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none' }}
        >
          {secundario.texto}
        </a>
      </div>
    </div>
  )
}
