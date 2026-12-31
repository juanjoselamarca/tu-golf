import type { Metadata } from 'next'
import { createClient } from '@/utils/supabase/server'
import { loadRondaMetadata } from '@/lib/data/ronda-metadata'
import { calcularScoreRonda } from '@/golf/core/round-score'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { TEAM_FORMAT_KEYS } from '@/golf/formats'
import { formatVsPar } from '@/golf/share/vs-par'
import { formatLabel } from '@/golf/core/rules'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'

function calcGross(scores: Record<string, number> | null, hoyos: readonly number[]): number {
  if (!scores) return 0
  let total = 0
  for (const h of hoyos) {
    if (scores[String(h)] != null) total += scores[String(h)]
  }
  return total
}

export async function generateMetadata(props: { params: Promise<{ codigo: string }> }): Promise<Metadata> {
  const params = await props.params
  const supabase = await createClient()
  const bundle = await loadRondaMetadata(params.codigo, supabase)

  if (!bundle) {
    return {
      title: 'Ronda en vivo — Golfers+',
      description: 'Sigue una ronda de golf en tiempo real en Golfers+.',
    }
  }

  const { ronda, parMap, teamCount } = bundle
  const jugadores = ronda.ronda_libre_jugadores
  const nJugadores = jugadores.length
  const isTeamFormat = TEAM_FORMAT_KEYS.includes(ronda.formato_juego)
  const hasCourse = Object.keys(parMap).length > 0

  let leaderName = ''
  let leaderScore = ''
  let teamContext = ''

  if (isTeamFormat) {
    const formato = formatLabel(ronda.formato_juego)
    teamContext = teamCount > 0 ? `${teamCount} equipos en ${formato}` : formato
  } else if (nJugadores > 0 && ronda.formato_juego === 'stroke_play' && ronda.modo_juego !== 'neto') {
    // Solo stroke play gross: esta consulta no trae hándicap, y ordenar por gross una ronda neta, stableford o
    // match play nombraba a otro líder (#1277).
    const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
    const sorted = [...jugadores]
      .map(j => {
        // Hoyos y vs par del mismo cálculo que la tabla (`buildLeaderboard`): por vs par también sin cancha.
        const { holesPlayed: hp, vsPar } = calcularScoreRonda({ scores: j.scores ?? {}, roundHoles: ronda.holes, parMap, hoyos })
        return { nombre: j.nombre, hp, vsPar, golpes: calcGross(j.scores, hoyos) }
      })
      .filter(j => j.hp > 0)
      .sort((a, b) => a.vsPar - b.vsPar)

    // Empate en la punta: no se nombra a uno solo.
    if (sorted.length > 0 && sorted[0].vsPar !== sorted[1]?.vsPar) {
      leaderName = sorted[0].nombre
      leaderScore = hasCourse ? formatVsPar(sorted[0].vsPar) : `${sorted[0].golpes} golpes`
    }
  }

  const cerrada = esRondaCerrada(ronda.estado)
  const verbo = !cerrada ? 'va' : nJugadores > 1 ? 'ganó con' : 'hizo'
  const estadoLabel = cerrada ? 'Finalizada' : 'En vivo'
  const modoLabel = ronda.modo_juego === 'neto' ? 'Neto' : 'Gross'

  let title: string
  let ogTitle: string
  let description: string

  if (isTeamFormat) {
    const formato = formatLabel(ronda.formato_juego)
    title = `${formato} ${modoLabel} — ${ronda.course_name} — Golfers+`
    ogTitle = `${estadoLabel} · ${formato} ${modoLabel} — ${ronda.course_name}`
    description = teamContext
      ? `${teamContext} en ${ronda.course_name}. Sigue la ronda en vivo.`
      : `${formato} en ${ronda.course_name} — Golfers+`
  } else if (leaderName) {
    title = `${leaderName} ${verbo} ${leaderScore} en ${ronda.course_name} — Golfers+`
    ogTitle = `${estadoLabel} — ${ronda.course_name}`
    description = `${leaderName} ${cerrada ? verbo : 'lidera con'} ${leaderScore}. ${nJugadores} jugador${nJugadores !== 1 ? 'es' : ''} en ${ronda.course_name}.`
  } else {
    title = `${estadoLabel} — ${ronda.course_name} — Golfers+`
    ogTitle = `${estadoLabel} — ${ronda.course_name}`
    description = nJugadores > 0
      ? `${nJugadores} jugador${nJugadores !== 1 ? 'es' : ''} en ${ronda.course_name}. Sigue la ronda en vivo.`
      : `Ronda en ${ronda.course_name} — Golfers+`
  }

  return {
    title,
    description,
    openGraph: {
      title: ogTitle,
      description,
      siteName: 'Golfers+',
      locale: 'es_CL',
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: ogTitle,
      description,
    },
  }
}

export default function RondaLibreCodigoLayout({ children }: { children: React.ReactNode }) {
  return children
}
