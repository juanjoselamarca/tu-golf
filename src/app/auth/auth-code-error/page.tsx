export default function AuthCodeErrorPage() {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: '100vh',
      background: 'var(--bg)', color: 'var(--text)', fontFamily: 'sans-serif'
    }}>
      <h1 style={{ color: 'var(--brand-on-bg)', fontSize: '2rem', marginBottom: '1rem' }}>
        Error de autenticación
      </h1>
      <p style={{ marginBottom: '2rem', color: 'var(--text-2)' }}>
        El enlace expiró o ya fue usado. Intenta iniciar sesión de nuevo.
      </p>
      <a href="/login" style={{
        background: 'var(--brand)', color: 'var(--brand-dark)', padding: '12px 24px',
        borderRadius: '8px', textDecoration: 'none', fontWeight: 'bold'
      }}>
        Volver al login
      </a>
      {/* Quien abre un enlace de recuperación vencido cae acá: que pueda pedir otro sin buscar dónde. */}
      <a href="/recuperar" style={{ marginTop: '12px', padding: '12px', color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none' }}>
        ¿Olvidaste tu contraseña? Pide otro enlace
      </a>
    </div>
  )
}
