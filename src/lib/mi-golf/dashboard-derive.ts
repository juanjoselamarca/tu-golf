/**
 * Funciones puras de derivación del dashboard (Mi Golf). Antes vivían inline en
 * `src/app/dashboard/page.tsx` sin tests. Extraídas acá para testearlas y para
 * que los view-models de Mi Golf (`view-models.ts`) las reusen.
 * Sin I/O: reciben datos ya traídos por `src/lib/data/mi-golf.ts`.
 */
import type { Tournament } from './types'
import { estadoDelTorneo, diasHastaFecha, type EstadoDelTorneo } from '@/golf/tournament-live-status'
import { badgeDelTorneo, contarInscritos } from '@/golf/tournament-status'

const DIAS_INMINENTE = 7

export type PlayingTournament = Tournament & { horaSalida: string | null; diasRestantes: number; estado: EstadoDelTorneo }
export type OrganizingTournament = Tournament & {
  inscritos: number
  hoyoActual: number | null
  estado: EstadoDelTorneo
  /** Label del organizador (`badgeDelTorneo`): "Fecha vencida" para un open que nunca se inició. */
  etiqueta: string
}
export type FinishedTournament = Tournament & { posicionFinal: string | null; totalJugadores: number | null }

/** Por jugar o en curso según `estadoDelTorneo` (la fuente única): lo que sigue vivo para el usuario. */
const sigueVivo = (estado: EstadoDelTorneo) => estado === 'por_jugar' || estado === 'en_curso'

/**
 * Torneos donde el usuario juega que siguen vivos (por jugar o en curso), con días
 * restantes en días calendario de Chile. Un torneo de abril que nadie cerró ya no
 * aparece en "Jugando en": sale por `estadoDelTorneo` y cae en finalizados.
 *
 * `conVencidos`: también los `open` que pasaron su fecha sin iniciarse («Sin iniciar» para el jugador). Los pide la
 * lista «Juegas» de Mi Golf: el torneo no desaparece mientras el organizador no lo inicia o lo borra. La franja en
 * juego y el próximo torneo no (no se juega ni está por jugarse).
 */
export function enrichPlaying<T extends Tournament>(activeTournaments: T[], now: number, { conVencidos = false } = {}): (T & PlayingTournament)[] {
  const ahora = new Date(now)
  return activeTournaments
    .map((t) => ({ t, estado: estadoDelTorneo(t, ahora) }))
    .filter(({ estado }) => sigueVivo(estado) || (conVencidos && estado === 'vencido'))
    .map(({ t, estado }) => ({ ...t, horaSalida: null, diasRestantes: diasHastaFecha(t.date_start, ahora) ?? 0, estado }))
}

/**
 * Próximo torneo (el del hero): primero uno EN CURSO (aunque haya empezado ayer: sábado
 * sin cerrar visto el domingo, o el día 2 de un torneo de varios días); si no, el más
 * cercano por jugar dentro de DIAS_INMINENTE días. Ordena por `date_start` (desempate por
 * id): la lectura no trae ORDER, y con dos torneos la semana elegía uno cualquiera.
 */
export function proximoTorneo<T extends PlayingTournament>(enrichedPlaying: T[]): T | null {
  const porFecha = [...enrichedPlaying].sort((a, b) =>
    (a.date_start ?? '9999').localeCompare(b.date_start ?? '9999') || a.id.localeCompare(b.id))
  return porFecha.find((t) => t.estado === 'en_curso')
    ?? porFecha.find((t) => !!t.date_start && t.diasRestantes >= 0 && t.diasRestantes <= DIAS_INMINENTE)
    ?? null
}

/** Torneos que el usuario organiza y siguen vivos (o vencidos sin iniciar), con la cantidad de inscritos (`contarInscritos`). */
export function enrichOrganizing(organizedTournaments: Tournament[], now: number): OrganizingTournament[] {
  const ahora = new Date(now)
  return organizedTournaments
    .map((t) => ({ t, estado: estadoDelTorneo(t, ahora) }))
    // El organizador también ve sus `open` vencidos ("Fecha vencida"): es quien tiene que iniciarlos o borrarlos.
    .filter(({ estado }) => sigueVivo(estado) || estado === 'vencido')
    .map(({ t, estado }) => ({
      ...t, inscritos: contarInscritos(t.players), hoyoActual: null, estado,
      etiqueta: badgeDelTorneo(t, ahora, 'organizer').label,
    }))
}

/**
 * Torneos finalizados (jugados u organizados), del más reciente al más viejo; los
 * últimos `limite` (2 en la sección de Mi Golf; null = todos, para la pestaña Torneos).
 * Finalizado = `estadoDelTorneo`: incluye los que nadie cerró pasada la fecha.
 * Un torneo que el usuario juega Y organiza aparece una vez.
 */
export function buildFinalizados(
  playedTournaments: Tournament[],
  organizedTournaments: Tournament[],
  now: number,
  limite: number | null = 2,
): FinishedTournament[] {
  const ahora = new Date(now)
  const vistos = new Set<string>()
  const fin = (t: Tournament) => (t.date_end ?? t.date_start ?? '').slice(0, 10)
  return [...playedTournaments, ...organizedTournaments]
    .filter((t) => {
      if (vistos.has(t.id) || estadoDelTorneo(t, ahora) !== 'finalizado') return false
      vistos.add(t.id)
      return true
    })
    .sort((a, b) => fin(b).localeCompare(fin(a)))
    .slice(0, limite ?? undefined)
    .map((t) => ({ ...t, posicionFinal: null, totalJugadores: null }))
}
