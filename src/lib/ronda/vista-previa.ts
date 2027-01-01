// Lo que dice el link de una ronda en el chat (WhatsApp y redes). Puro: el layout de la ronda lo pone en los metadatos.
// En juego no lleva nombres ni scores (Juanjo, 31-dic-2026): el chat guarda la vista previa y quedaría mostrando un
// líder viejo. Terminada, dice quién ganó solo donde esta lectura lo sabe igual que la tabla.
import { calcularScoreRonda } from '@/golf/core/round-score'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { formatLabel } from '@/golf/core/rules'
import { isTeamFormat } from '@/golf/formats'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { formatVsPar } from '@/golf/share/vs-par'
import type { RondaMetadataBundle } from '@/lib/data/ronda-metadata'
import { golpesDeLaTarjeta } from '@/lib/ronda/leaderboard'

/** «Ana ganó con +3», solo en stroke play gross: la lectura de metadatos no trae hándicap (#1277). null = no se sabe. */
function resultado({ ronda, parMap }: RondaMetadataBundle): string | null {
  if (ronda.formato_juego !== 'stroke_play' || ronda.modo_juego === 'neto') return null
  const jugadores = ronda.ronda_libre_jugadores
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
  // Hoyos y vs par del mismo cálculo que la tabla (`buildLeaderboard`): por vs par también sin cancha.
  const [primero, segundo] = jugadores
    .map(j => ({ ...j, ...calcularScoreRonda({ scores: j.scores ?? {}, roundHoles: ronda.holes, parMap, hoyos }) }))
    .filter(j => j.holesPlayed > 0)
    .sort((a, b) => a.vsPar - b.vsPar)
  // Empate en la punta: no se nombra a uno solo.
  if (!primero || primero.vsPar === segundo?.vsPar) return null
  const score = Object.keys(parMap).length > 0 ? formatVsPar(primero.vsPar) : `${golpesDeLaTarjeta(primero.scores, hoyos)} golpes`
  return `${primero.nombre} ${jugadores.length > 1 ? 'ganó con' : 'hizo'} ${score}`
}

export function textoDeLaVistaPrevia(bundle: RondaMetadataBundle): { titulo: string; descripcion: string } {
  const { ronda, teamCount } = bundle
  const cerrada = esRondaCerrada(ronda.estado)
  const jugadores = ronda.ronda_libre_jugadores.length
  // Por equipos se cuentan equipos: uno de club tiene una sola tarjeta, no un jugador.
  const quienes = isTeamFormat(ronda.formato_juego)
    ? teamCount > 0 && `${teamCount} equipo${teamCount !== 1 ? 's' : ''}`
    : jugadores > 0 && `${jugadores} jugador${jugadores !== 1 ? 'es' : ''}`
  return {
    titulo: `${cerrada ? 'Resultado final' : 'En vivo'} · ${ronda.course_name}`,
    descripcion: [cerrada && resultado(bundle), formatLabel(ronda.formato_juego, ronda.modo_juego), quienes].filter(Boolean).join(' · '),
  }
}
