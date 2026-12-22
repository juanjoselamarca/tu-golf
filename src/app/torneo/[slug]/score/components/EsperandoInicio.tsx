import Link from 'next/link'
import { CTA_SECUNDARIO } from '@/components/torneo/cta-aviso'
import { INTERVALO_ESPERA_INICIO_MS } from '../hooks/useEsperarInicioDelTorneo'

/**
 * Antes del inicio no hay nada que anotar, y la tarjeta de vista previa puede mentir: hoyos de la otra vuelta
 * (1-9 en vez de 10-18), el SI del tee equivocado o una tarjeta individual en un scramble, porque el inicio es lo que
 * arma la tarjeta real (de grupo o de equipo). Por eso no se dibuja: se muestra la espera. Al iniciar, la pantalla se
 * actualiza sola (`useEsperarInicioDelTorneo`): muestra la tarjeta, lleva a la del grupo o a la ficha. Simulación LB Open 02-dic.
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
      Podrás anotar tu score cuando el organizador lo inicie. No necesitas recargar: apenas empiece, esta pantalla
      se actualiza sola.
      <div style={{ marginTop: '8px', fontSize: '13px', color: 'var(--text-2)' }}>
        Revisamos cada {INTERVALO_ESPERA_INICIO_MS / 1000} segundos y al volver a la app.
      </div>
      <div style={{ marginTop: '10px' }}>
        <Link href={`/torneo/${slug}`} style={CTA_SECUNDARIO}>Ver el torneo</Link>
      </div>
    </div>
  )
}
