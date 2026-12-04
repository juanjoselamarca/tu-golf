// Resultado de una copa match play cerrada (Ryder del LB Open) en la ficha del torneo, en el lugar del podio:
// el marcador con el ganador y cada match con su resultado. Reusa la vista del en vivo (`CopaRyder`, #954): el
// mismo cálculo (`armarCopaDelTorneo`) y el mismo criterio cuando la copa no tiene marcador (aviso al organizador).

import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { StatusAudience } from '@/golf/tournament-status'
import CopaRyder from '../en-vivo/formats/CopaRyder'
import { copaDefinida } from '../en-vivo/formats/copa-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

/** `copa` null = no se pudo leer (el error ya se reportó): se dice y se ofrece recargar, nunca un podio de reemplazo. */
export function CopaCerrada({ copa, audiencia, slug }: { copa: CopaEnVivo | null; audiencia: StatusAudience; slug: string }) {
  return (
    <section aria-labelledby="copa-cerrada-titulo" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8" style={{ paddingTop: '16px', paddingBottom: '24px', fontFamily: SANS }}>
      <h2
        id="copa-cerrada-titulo"
        style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-2)' }}
      >
        {/* «Resultado final» solo con la copa definida: con matches sin terminar o sin marcador, no lo es. */}
        {copa && !copaDefinida(copa) ? 'Copa sin definir' : 'Resultado final'}
      </h2>
      {copa ? (
        <CopaRyder copa={copa} audiencia={audiencia} cerrada panelHref={`/organizador/${slug}/jugadores`} />
      ) : (
        <AvisoCopaSinCargar slug={slug} />
      )}
    </section>
  )
}

/** La copa no se pudo leer: se dice y se ofrece recargar la ficha (cerrada o en juego), nunca un podio de reemplazo. */
export function AvisoCopaSinCargar({ slug }: { slug: string }) {
  return (
    <div role="status" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
      <p style={{ margin: 0, fontSize: '15px', color: 'var(--text)' }}>No pudimos cargar el resultado de la copa.</p>
      <a
        href={`/torneo/${slug}`}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)', textDecoration: 'none' }}
      >
        Reintentar
      </a>
    </div>
  )
}
