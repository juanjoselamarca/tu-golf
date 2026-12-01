// Carga de la portada del «Torneo dos formatos»: la misma silueta (título y dos tarjetas de 88 px) para que nada salte
// cuando llega. Estático, sin pulsos (DESIGN.md §13).

const bloque = { background: 'var(--surface-border)', borderRadius: '8px' }

export default function EventoLoading() {
  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg)' }} aria-busy="true" aria-label="Cargando">
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '32px 16px 48px' }}>
        <div style={{ ...bloque, width: '140px', height: '14px' }} />
        <div style={{ ...bloque, width: '220px', height: '28px', marginTop: '12px' }} />
        <div style={{ ...bloque, width: '260px', height: '16px', marginTop: '12px' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '24px' }}>
          <div style={{ ...bloque, height: '88px', borderRadius: '16px' }} />
          <div style={{ ...bloque, height: '88px', borderRadius: '16px' }} />
        </div>
      </div>
    </main>
  )
}
