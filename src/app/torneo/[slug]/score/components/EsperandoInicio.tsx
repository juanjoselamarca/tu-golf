import Link from 'next/link'

/**
 * Antes del inicio no hay nada que anotar, y la tarjeta de vista previa puede mentir: hoyos de la otra vuelta
 * (1-9 en vez de 10-18), el SI del tee equivocado o una tarjeta individual en un scramble, porque el inicio es lo que
 * arma la tarjeta real (de grupo o de equipo). Por eso no se dibuja: se muestra la espera, y la página se recarga sola
 * cuando el organizador inicia (`useEsperarInicioDelTorneo`). Simulación LB Open 02-dic.
 */
export function EsperandoInicio({ slug }: { slug: string }) {
  return (
    <div
      role="status"
      data-testid="esperando-inicio"
      style={{
        padding: '20px 18px', borderRadius: '14px', background: 'rgba(196,153,42,0.10)',
        border: '1px solid rgba(196,153,42,0.35)', color: 'var(--text)', fontSize: '15px', lineHeight: 1.45,
      }}
    >
      <strong style={{ display: 'block', fontSize: '17px', marginBottom: '6px' }}>El torneo todavía no empieza.</strong>
      Podrás anotar tu score cuando el organizador lo inicie. Tu tarjeta aparece acá sola, sin recargar.
      <div style={{ marginTop: '14px' }}>
        <Link
          href={`/torneo/${slug}`}
          style={{
            display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 18px', borderRadius: '10px',
            border: '1px solid rgba(196,153,42,0.45)', color: 'var(--brand-on-bg)', fontWeight: 600,
            textDecoration: 'none', fontSize: '15px',
          }}
        >
          Ver el torneo
        </Link>
      </div>
    </div>
  )
}
