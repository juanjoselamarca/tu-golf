import type { Metadata } from 'next'
import { createClient } from '@/utils/supabase/server'
import { badgeDelTorneo, contarInscritos } from '@/golf/tournament-status'
import { fetchTorneoParaMetadata } from '@/lib/data/tournaments/metadata'
import { esParteDeUnEvento } from '@/lib/data/torneos-dos-formatos'
import { inscribeElComite } from '@/golf/torneo/dos-formatos'
import { canchaOficial } from '@/golf/courses/club-oficial'

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params
  const supabase = await createClient()
  const torneo = await fetchTorneoParaMetadata(supabase, params.slug)

  if (!torneo) {
    return {
      title: 'Torneo — Golfers+',
      description: 'Torneos de golf amateur con leaderboard en vivo en Golfers+.',
    }
  }

  const nJugadores = contarInscritos(torneo.players)
  // La vista previa del link nombra la cancha igual que la ficha (club oficial, sin el género).
  const courseName = torneo.courses?.nombre
    ? canchaOficial(torneo.courses.nombre, { clubIdFedegolf: torneo.courses.fedegolf_club_id })
    : ''
  const fecha = torneo.date_start
    ? new Date(torneo.date_start + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })
    : ''

  // El preview del link (WhatsApp) de un torneo del evento no invita a inscribirse: inscribe el comité («Por jugar»).
  const enEvento = await esParteDeUnEvento(supabase, torneo.id)
  const statusLabel = badgeDelTorneo(torneo, new Date(), 'player', 'ficha', { inscribeElComite: inscribeElComite(enEvento) }).label

  const parts = [courseName, fecha].filter(Boolean).join(' · ')
  const title = `${torneo.name} — Golfers+`
  const description = [
    statusLabel,
    nJugadores > 0 ? `${nJugadores} jugador${nJugadores !== 1 ? 'es' : ''}` : null,
    parts,
  ].filter(Boolean).join('. ') + '.'

  return {
    title,
    description,
    openGraph: {
      title: `${torneo.name} — Golfers+`,
      description,
      siteName: 'Golfers+',
      locale: 'es_CL',
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: `${torneo.name} — Golfers+`,
      description,
    },
  }
}

export default function TorneoSlugLayout({ children }: { children: React.ReactNode }) {
  return children
}
