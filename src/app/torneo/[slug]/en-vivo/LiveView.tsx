'use client'

// src/app/torneo/[slug]/en-vivo/LiveView.tsx
// Cliente raiz del Live polimorfico. Orquesta:
//   - Filtros (categoria, grupo, "solo mi grupo")
//   - Tabs por ronda
//   - TV mode (toggle + autoswitch de categoria)
//   - Switch de sub-componente segun tournament.format
//
// Los datos iniciales (players/teams/matches) vienen del server component como props;
// mientras el torneo está en vivo, useTorneoEnVivo los reemplaza por polling a la
// ruta cacheable /api/torneo/[slug]/live (sin Supabase Realtime ni router.refresh;
// el estado del cliente —tabs, filtros, scroll— no se toca).

import { useMemo, useState } from 'react'
import { isTeamFormat } from '@/golf/formats'
import { useEntitlement } from '@/hooks/useEntitlement'
import Link from 'next/link'
import { RefreshStatus } from '@/components/RefreshStatus'
import { loginUrl } from '@/lib/auth/login-url'
import type { LivePlayer, LiveTeam, LiveMatch, LiveTournament } from './types'
import { useTorneoEnVivo, INTERVALO_TORNEO_S } from './use-live-scores'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import LiveHeader from './LiveHeader'
import { CabeceraDelEvento } from '@/components/torneo/CabeceraDelEvento'
import { TarjetaRegistrada } from './TarjetaRegistrada'
import { SiguientePasoDelAnotador } from './SiguientePasoDelAnotador'
import type { SiguientePasoDelAnotador as SiguientePasoDelAnotadorTipo } from '@/lib/torneo/siguiente-del-anotador'
import type { EventoDelEnVivo } from '@/golf/torneo/dos-formatos'
import { progresoDelEnVivo, quedaAlguienEnCancha, yaSeJuegaAlgunHoyo } from './progreso-en-vivo'
import { matchDeCopaTerminado } from '@/golf/formats/copa-match-play'
import type { StatusAudience } from '@/golf/tournament-status'
import { estadoDelTorneo, FINALIZADO_STATUSES } from '@/golf/tournament-live-status'
import LiveTabs, { type LiveTabValue } from './LiveTabs'
import LiveFilterBar from './LiveFilterBar'
import TVMode from './TVMode'
import { TournamentWithdrawnList } from '../components/TournamentWithdrawnList'
import IndividualLeaderboard from './formats/IndividualLeaderboard'
import PadreHijoEnVivo from './formats/PadreHijoEnVivo'
import {
  applyFilters, applyFiltersTeams, applyFiltersMatches, applyFiltersFuera,
  posicionesDeLaCompetencia, posicionesDeEquiposEnLaCompetencia,
  type ExtendedPlayer, type ExtendedTeam, type ExtendedMatch,
} from './filtros-en-vivo'
import MatchPlayHeadToHead from './formats/MatchPlayHeadToHead'
import MatchPlayBracket from './formats/MatchPlayBracket'
import CopaRyder from './formats/CopaRyder'

// Tipo extendido local para campos opcionales que viven en BD pero no en types.ts (no podemos tocarlo en este wave).
type ExtendedTournament = TorneoEnVivo['tournament'] & {
  bracket_mode?: 'single_elimination' | 'round_robin' | 'one_vs_one' | null
}
export interface LiveViewProps {
  tournament: ExtendedTournament
  players: ExtendedPlayer[]
  teams?: ExtendedTeam[]
  matches?: ExtendedMatch[]
  /** Match play por grupos (LB-4): matches y marcador de la copa; después los trae el polling. */
  copa?: TorneoEnVivo['copa']
  /** Quien mira tiene sesión. Sin sesión (LB-14) se pollea la ruta pública `/live`. */
  conSesion?: boolean
  categories: Array<{ id: string; name: string }>
  groups: Array<{ id: string; name: string }>
  /** Retirados y descalificados del primer render (#813); después los trae el polling. */
  fuera?: TorneoEnVivo['fuera']
  /** Si el viewer es uno de los players, su player.id. Habilita "Solo mi grupo". */
  initialUserId?: string
  /** Vocabulario de la cabecera: el organizador lee "En curso"/"Por cerrar"; el espectador, "En vivo"/"Resultados provisorios". */
  audiencia?: StatusAudience
  /** `?match=` (LB-I): el match de la copa que llega abierto (quien acaba de finalizar su tarjeta). */
  matchAbierto?: string | null
  /** Código de la tarjeta de ese match (`?tarjeta=`, solo en la URL de quien la anotó): «Ver la tarjeta». */
  tarjetaDelMatch?: string | null
  /**
   * El torneo es parte de un evento de dos formatos (LB Open, diseño v26): cabecera oscura del evento y pestañas
   * entre sus dos torneos, sin la tarjeta del torneo, el progreso ni el Modo TV. null/undefined = en vivo normal.
   */
  evento?: EventoDelEnVivo | null
  /** En un evento, la tarjeta (o las tarjetas) que anota quien mira (`siguientePasoDelAnotador`). */
  siguientePaso?: SiguientePasoDelAnotadorTipo | null
  /** Quien anota llega desde «Finalizar» su tarjeta: se le confirma que quedó registrada (`TarjetaRegistrada`). */
  tarjetaRegistrada?: boolean
}

export default function LiveView({
  tournament: tournamentInicial,
  players: playersInicial,
  teams: teamsInicial = [],
  matches = [],
  copa: copaInicial,
  conSesion = true,
  categories: categoriesInicial,
  groups: groupsInicial,
  audiencia = 'player',
  fuera: fueraInicial,
  initialUserId,
  matchAbierto = null,
  tarjetaDelMatch = null,
  evento = null,
  siguientePaso = null,
  tarjetaRegistrada = false,
}: LiveViewProps) {
  const [selectedRound, setSelectedRound] = useState<LiveTabValue>('cumulative')
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const [myViewEnabled, setMyViewEnabled] = useState<boolean>(false)
  const [tvMode, setTvMode] = useState<boolean>(false)
  // El en vivo es de cualquier cuenta, pero el Modo TV sigue PRO (misma feature que /tv).
  // Sin acceso (o mientras se lee el plan) no hay botón y `tvMode` no se respeta.
  const { allowed: puedeModoTV } = useEntitlement('tournament-tv')

  // selectedRound se preserva para cuando agreguemos slicing por ronda (Wave 3 tanda 2).
  // Por ahora los datos llegan ya agregados desde el server component.
  void selectedRound

  // ── Polling a la ruta cacheable (sin Supabase Realtime, incidente Los Leones 04-oct-2026) ──
  // `live` ya es `torneoEnVivo` (iniciado y no finalizado, aunque la fecha diga mañana): no se re-filtra por status.
  const isLive = tournamentInicial.live
  const { data, lastUpdate, refresh, countdown, sinSesion, equiposFallaDesde } = useTorneoEnVivo(
    tournamentInicial.slug,
    {
      tournament: tournamentInicial, players: playersInicial, teams: teamsInicial, categories: categoriesInicial, groups: groupsInicial,
      ...(fueraInicial?.length ? { fuera: fueraInicial } : {}),
      ...(copaInicial ? { copa: copaInicial } : {}),
    },
    isLive,
    // Camino de ronda libre: la ruta pública oculta lo neto (regla canónica), así que un visor con
    // sesión pollea la privada. Si el torneo publica el neto completo (LB-5) o el visor no tiene
    // sesión (LB-14), la pública basta: es la misma respuesta, cacheada en el CDN.
    conSesion && tournamentInicial.caminoRondaLibre && !tournamentInicial.publicaNetoCompleto,
  )
  const tournament: ExtendedTournament = useMemo(() => ({ ...tournamentInicial, ...data.tournament }), [tournamentInicial, data.tournament])
  const { players, teams, groups } = data
  // Sin ningún jugador/equipo con categoría (p. ej. el camino de ronda libre), el
  // filtro sólo vaciaría el board: no se ofrece.
  const categories = useMemo(
    () => (
      players.some((p) => (p as ExtendedPlayer).category_id)
      || teams.some((t) => (t as ExtendedTeam).category_id)
      || matches.some((m) => m.category_id)
        ? data.categories
        : []
    ),
    [players, teams, matches, data.categories],
  )

  // Progreso: cuántos terminaron (THRU = total hoyos = "F"); en equipos cuenta equipos (LB-17).
  // Copa: un match decidido antes del último hoyo (4&3) también terminó.
  const progreso = useMemo(() => {
    const terminados = new Set((data.copa?.matches ?? []).filter((m) => matchDeCopaTerminado(m.estado)).map((m) => m.id))
    return progresoDelEnVivo(tournament.format, tournament.hole_count, players, teams, terminados, data.copa?.matches.length)
  }, [tournament.format, tournament.hole_count, players, teams, data.copa])
  const empezado = useMemo(
    () => yaSeJuegaAlgunHoyo(players, teams, { matchesDeLaCopa: data.copa?.matches, tablaDeEquiposCaida: equiposFallaDesde !== undefined }),
    [players, teams, data.copa?.matches, equiposFallaDesde],
  )

  const canEnableMyView = useMemo(() => {
    if (!initialUserId) return false
    const me = players.find((p) => p.id === initialUserId)
    return Boolean(me?.group_id)
  }, [players, initialUserId])

  const filteredPlayers = useMemo(
    () => applyFilters(players, { categoryFilter, groupFilter, myViewEnabled, userId: initialUserId }),
    [players, categoryFilter, groupFilter, myViewEnabled, initialUserId]
  )
  const filteredTeams = useMemo(
    () => applyFiltersTeams(teams, { categoryFilter, groupFilter }),
    [teams, categoryFilter, groupFilter]
  )
  // Posiciones dentro de la competencia (la categoría sí, el grupo de salida no).
  const posicionesJugadores = useMemo(
    () => posicionesDeLaCompetencia(players, categoryFilter, tournament.format === 'stableford'),
    [players, categoryFilter, tournament.format]
  )
  // La competencia (categoría, sin el filtro de grupo): sobre ella se calculan el GWI y el líder del Padre-Hijo.
  const equiposDeLaCompetencia = useMemo(
    () => applyFiltersTeams(teams, { categoryFilter, groupFilter: null }),
    [teams, categoryFilter]
  )
  const posicionesEquipos = useMemo(
    () => posicionesDeEquiposEnLaCompetencia(teams, categoryFilter),
    [teams, categoryFilter]
  )
  const filteredMatches = useMemo(
    () => applyFiltersMatches(matches, { categoryFilter }),
    [matches, categoryFilter]
  )

  const body = useMemo(() => {
    const format = tournament.format || 'stroke_play'
    if (format === 'stroke_play' || format === 'stableford') {
      return (
        <IndividualLeaderboard
          players={filteredPlayers}
          format={format}
          modo={tournament.modo || 'gross'}
          holeCount={tournament.hole_count}
          soloBruto={!!data.tournament.vista?.soloBruto}
          sinNeto={!!data.tournament.vista?.sinNeto}
          posiciones={posicionesJugadores}
        />
      )
    }
    if (isTeamFormat(format)) {
      // Sin ninguna tabla buena todavía y el servidor no pudo armarla: sólo el aviso
      // de arriba (nada de "Aún no hay equipos", que contradiría el aviso).
      if (equiposFallaDesde === null && filteredTeams.length === 0) return null
      // Misma regla que la ficha (`seVeComoEvento`): `evento` llega null si no es de uno o si la lectura cayó → la de siempre.
      return <PadreHijoEnVivo teams={filteredTeams} competencia={equiposDeLaCompetencia} holeCount={tournament.hole_count} posiciones={posicionesEquipos} formato={tournament.format} delEvento={!!evento} cerrado={FINALIZADO_STATUSES.has(tournament.status ?? '')} />
    }
    if (format === 'match_play') {
      // Match play por grupos (Ryder del LB Open): la copa con sus matches reales.
      if (data.copa) return <CopaRyder copa={data.copa} enVivo audiencia={audiencia} matchInicial={matchAbierto} tarjetaDelMatch={tarjetaDelMatch} llevarAlMatch={!siguientePaso} />
      const bracketMode = tournament.bracket_mode || 'one_vs_one'
      if (bracketMode === 'one_vs_one') {
        return <MatchPlayHeadToHead matches={filteredMatches} />
      }
      return <MatchPlayBracket matches={filteredMatches} bracketMode={bracketMode} />
    }
    // Fallback defensivo: torneos viejos sin formato definido se renderizan como stroke_play gross.
    return <IndividualLeaderboard players={filteredPlayers} format="stroke_play" modo="gross" holeCount={tournament.hole_count} posiciones={posicionesJugadores} />
  }, [tournament, filteredPlayers, filteredTeams, filteredMatches, equiposFallaDesde, data.copa, audiencia, matchAbierto, tarjetaDelMatch, siguientePaso, data.tournament.vista, posicionesJugadores, posicionesEquipos, equiposDeLaCompetencia, evento])

  // Aviso de tabla de equipos no disponible / desactualizada: en la vista normal Y en
  // modo TV (las dos ramas: sin tabla previa, o con la última buena y su hora).
  // En la TV del club, 13 px fijos son ilegibles: hereda el tamaño grande de TVMode.
  const avisoEquipos = equiposFallaDesde !== undefined ? (
    <p role="status" style={{ margin: 0, fontSize: tvMode ? 'inherit' : '13px', color: 'var(--text-2)' }}>
      {equiposFallaDesde === null
        ? 'No pudimos cargar la tabla de equipos. Reintentando…'
        : `No pudimos actualizar la tabla de equipos; se muestra la de las ${new Date(equiposFallaDesde).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}.`}
    </p>
  ) : null

  // Retirados (WD) y descalificados (DQ): al pie, fuera del ranking (#813). Misma pieza que /torneo.
  const fueraFiltrados = useMemo(
    () => applyFiltersFuera(data.fuera ?? [], players, { categoryFilter, groupFilter, myViewEnabled, userId: initialUserId }),
    [data.fuera, players, categoryFilter, groupFilter, myViewEnabled, initialUserId],
  )
  const avisoSesion = sinSesion || (!conSesion && data.tournament.vista?.sinNeto && tournament.modoReal === 'neto') ? (
    <Link href={loginUrl(`/torneo/${tournament.slug}/en-vivo`)} style={{ color: 'var(--brand-on-bg)', textDecoration: 'underline', textUnderlineOffset: '3px', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}>
      Inicia sesión para seguir el neto
    </Link>
  ) : undefined
  const pie = fueraFiltrados.length > 0 ? <TournamentWithdrawnList withdrawnPlayers={fueraFiltrados} tv={tvMode} /> : null

  if (tvMode && puedeModoTV) {
    return (
      <TVMode
        categories={categories}
        onCategoryAutoswitch={setCategoryFilter}
        onExit={() => setTvMode(false)}
      >
        {avisoEquipos}
        {body}
        {pie}
      </TVMode>
    )
  }

  return (
    <main
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        maxWidth: '1200px',
        margin: '0 auto',
        padding: '24px 16px',
        fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
        color: 'var(--text-primary)',
      }}
    >
      {evento ? (
        <>
          {/* El estado sale de lo último sondeado (`tournament`), no de `isLive` del servidor: si el comité cierra, deja de decir «EN VIVO». */}
          <CabeceraDelEvento evento={evento} torneo={tournament} estado={tournament.live ? 'en_curso' : estadoDelTorneo(tournament, new Date(lastUpdate))} lastUpdate={lastUpdate} />
          {tarjetaRegistrada && <TarjetaRegistrada />}
          {siguientePaso && <SiguientePasoDelAnotador paso={siguientePaso} />}
        </>
      ) : (
        <>
          <LiveHeader
            tournament={tournament}
            lastUpdate={lastUpdate}
            audiencia={audiencia}
            progreso={progreso}
            empezado={empezado}
          />
          {tarjetaRegistrada && <TarjetaRegistrada />}
        </>
      )}
      {/* Arriba solo si hay algo que avisar (sesión vencida); el contador normal va al pie, bajo la tabla: el
          espectador abre esto para ver el marcador, no el refresco (revisión LB Open, 10-dic). En un evento la
          frescura ya va en la cabecera («hace 8 s»). */}
      {isLive && avisoSesion && (
        <RefreshStatus
          countdown={countdown}
          maxCountdown={INTERVALO_TORNEO_S}
          onRefresh={refresh}
          aviso={avisoSesion}
        />
      )}
      <LiveTabs
        totalRounds={tournament.total_rounds || 1}
        selected={selectedRound}
        onChange={setSelectedRound}
      />
      {/* Copa por iniciar (sin matches): no hay nada que filtrar. */}
      {!(data.copa && data.copa.matches.length === 0) && <LiveFilterBar
        categories={categories}
        // Copa o torneo de un evento (diseño v26): sin el filtro por grupo; la tabla del evento va completa.
        groups={data.copa || evento ? [] : groups}
        selectedCategory={categoryFilter}
        selectedGroup={groupFilter}
        myViewEnabled={myViewEnabled}
        canEnableMyView={canEnableMyView}
        onCategoryChange={setCategoryFilter}
        onGroupChange={setGroupFilter}
        onMyViewToggle={setMyViewEnabled}
        onTVMode={puedeModoTV && !evento ? () => setTvMode(true) : undefined}
      />}
      {avisoEquipos}
      <div>{body}</div>
      {pie}
      {isLive && !evento && !avisoSesion && (
        <RefreshStatus countdown={countdown} maxCountdown={INTERVALO_TORNEO_S} onRefresh={refresh} alPie />
      )}

      {/* Hint sutil cuando hay pocos jugadores en curso y de verdad queda alguien jugando (LB-33) */}
      {(filteredPlayers.length + filteredTeams.length) > 0
        && (filteredPlayers.length + filteredTeams.length) < 10
        && tournament.live && !evento && quedaAlguienEnCancha(progreso) && (
        <p style={{
          color: 'var(--text-3)',
          textAlign: 'center',
          padding: '2rem 0 0',
          fontStyle: 'italic',
          fontSize: '14px',
          margin: 0,
        }}>
          Los demás jugadores están en cancha…
        </p>
      )}
    </main>
  )
}
