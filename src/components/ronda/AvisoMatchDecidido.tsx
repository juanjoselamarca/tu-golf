'use client'

interface AvisoMatchDecididoProps {
  /** `resultadoDelMatchDecidido`: «Benja gana 4&3», «Match empatado». */
  resultado: string
}

/**
 * Match play decidido (4&3): el resultado fijo sobre la barra inferior, justo encima de «Finalizar match». Ocupa el
 * lugar de «Tarjeta completa» (`AvisoTarjetaCompleta`): con el match decidido no queda nada por anotar. Si una
 * corrección devuelve el match a estar vivo, el scorer deja de pintarlo.
 */
export function AvisoMatchDecidido({ resultado }: AvisoMatchDecididoProps) {
  return (
    <div
      role="status"
      style={{
        flexShrink: 0, padding: '10px 16px', textAlign: 'center',
        background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
      }}
    >
      <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-2)' }}>
        Match terminado
      </div>
      <div style={{ marginTop: '2px', fontSize: '17px', fontWeight: 700, color: 'var(--brand-on-bg)', lineHeight: 1.25 }}>
        {resultado}
      </div>
    </div>
  )
}
