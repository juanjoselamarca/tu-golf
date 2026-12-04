'use client'

// La copa en juego en la ficha del torneo (`/torneo/[slug]`, Ryder del LB Open, diseño v26): el marcador y cada match,
// al día por el mismo polling que el en vivo (`useTorneoEnVivo` → `/live`, cacheada en el CDN; nunca Realtime). Una
// copa nunca se cuenta con una tabla individual por golpes (`piezasDelCierre`).

import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import type { StatusAudience } from '@/golf/tournament-status'
import CopaRyder from '../en-vivo/formats/CopaRyder'
import { useTorneoEnVivo } from '../en-vivo/use-live-scores'
import { AvisoCopaSinCargar } from './CopaCerrada'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

/** `inicial` null = el servidor no pudo armarla (ya reportado): aviso con «Reintentar». */
export function CopaEnJuego({ inicial, audiencia, conSesion, slug }: {
  inicial: TorneoEnVivo | null; audiencia: StatusAudience; conSesion: boolean; slug: string
}) {
  return (
    <section aria-label="Copa en juego" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8" style={{ paddingTop: '16px', paddingBottom: '24px', fontFamily: SANS }}>
      {inicial ? <CopaAlDia inicial={inicial} audiencia={audiencia} conSesion={conSesion} slug={slug} /> : <AvisoCopaSinCargar slug={slug} />}
    </section>
  )
}

function CopaAlDia({ inicial, audiencia, conSesion, slug }: {
  inicial: TorneoEnVivo; audiencia: StatusAudience; conSesion: boolean; slug: string
}) {
  const t = inicial.tournament
  // Mismo criterio que LiveView: la pública basta salvo ronda libre neta sin el neto completo publicado.
  const { data } = useTorneoEnVivo(t.slug, inicial, t.live, conSesion && t.caminoRondaLibre && !t.publicaNetoCompleto)
  // Sin copa (no se pudo leer): se dice y se ofrece reintentar; la ficha de una copa nunca queda en blanco.
  if (!data.copa) return <AvisoCopaSinCargar slug={slug} />
  return <CopaRyder copa={data.copa} audiencia={audiencia} panelHref={`/organizador/${t.slug}/jugadores`} />
}
