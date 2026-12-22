// Ranking de equipos (best_ball / scramble / foursome). Consolida los 3 bloques
// casi-duplicados del monolito en un componente con switch por formato. Verbatim
// en la construcción de cada formato.
import TeamLeaderboard from '@/components/TeamLeaderboard'
import { GwiScramble } from './GwiScramble'
import Scorecard from '@/components/Scorecard'
import {
  calcularBestBall, ordenarEquiposBestBall,
  calcularScramble, ordenarEquiposScramble,
  calcularFoursome, ordenarEquiposFoursome,
  teePlayerEnHoyo, hoyosDelMotor,
} from '@/golf/formats'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { conNetoEnVivo } from '@/golf/leaderboard/neto-en-vivo'
import { nombreDelModo } from '@/golf/core/rules'
import type { BestBallPlayer, ScrambleTeam, FoursomeTeam } from '@/golf/formats'
import type { RondaLibre } from '@/types/ronda'
import type { Equipo } from '@/app/ronda-libre/[codigo]/types'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { equiposSinHandicapDeClub, faltaHandicapDeClub, integrantesQueSeMuestran } from '@/golf/ronda-libre/equipos-de-club'

export interface TeamLeaderboardsProps {
  ronda: RondaLibre
  equipos: Equipo[]
  parMap: Record<number, number>
  siMap: Record<number, number>
  courseHcpMap: Record<string, number>
  /** HCP a mostrar en el scorecard expandido (`crearHcpAMostrar`): `null` = sin etiqueta (#511). */
  hcpAMostrar: HcpAMostrar
  fechaDisplay: string
  /** Expand de tarjeta de equipo (fix 126): best ball, scramble y foursome. */
  expandedTeam: string | null
  onToggleTeam: (teamId: string) => void
  /** Ronda en juego: muestra el % de ganar del scramble (al terminar, el ganador lo dice el cuadro de arriba). */
  enVivo?: boolean
  /**
   * Copa de 9 en juego (`netoEnVivoDeLaTarjeta`): el neto de cada equipo resta su HCP completo desde el primer hoyo
   * (`conNetoEnVivo`), el mismo de la tabla del torneo. Sin él, el neto de siempre (strokes por SI).
   */
  netoEnVivoConHcpCompleto?: boolean
}

export function TeamLeaderboards({ ronda, equipos, parMap, siMap, courseHcpMap, hcpAMostrar, fechaDisplay, expandedTeam, onToggleTeam, enVivo = false, netoEnVivoConHcpCompleto = false }: TeamLeaderboardsProps) {
  // Timba libre: sin ranking genérico (spec, "Para el PR C").
  // Timba libre: la página muestra `TimbaEnVivo` (puntos de GET /juego); esta tabla por golpes daría un ganador falso.
  if (esJuegoConPlata(ronda.formato_juego)) return null
  if (equipos.length === 0 || Object.keys(parMap).length === 0) return null

  // Orden de juego: un 9h que parte en el 10 son los hoyos 10-18 (antes 1-9 → 0 jugados).
  const holeData = hoyosDelMotor(hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes), h => parMap[h], h => siMap[h])
  const parTotal = holeData.reduce((s, h) => s + h.par, 0)

  // Fix 126: al expandir un equipo en best ball se muestran las tarjetas
  // (Scorecard estándar) de cada miembro — igual que al tocar un jugador individual.
  const modoSuffix = nombreDelModo(ronda.modo_juego)
  const renderTeamDetail = (teamId: string) => {
    const eq = equipos.find(e => e.id === teamId)
    if (!eq) return null
    const members = eq.jugadorIds
      .map(jid => ronda.ronda_libre_jugadores.find(j => j.id === jid))
      .filter((m): m is NonNullable<typeof m> => !!m)
    return (
      <div style={{ background: 'var(--bg)', padding: '4px 0 8px' }}>
        {members.map(m => (
          <Scorecard
            key={m.id}
            holes={holeData}
            scores={m.scores}
            courseHandicap={courseHcpMap[m.id] ?? Math.round(m.handicap ?? 0)}
            displayHandicap={hcpAMostrar(m.id)}
            modo={ronda.modo_juego as 'gross' | 'neto'}
            formato="best_ball"
            playerName={m.nombre}
            courseName={ronda.course_name}
            date={fechaDisplay}
            formatLabel={`Best Ball ${modoSuffix}`}
          />
        ))}
      </div>
    )
  }

  // El HCP que se MUESTRA es el guardado del equipo; sin HCP (o sin el dato en esta vista) no hay etiqueta.
  // El motor juega un HCP ausente como 0 (`calcularScramble`), pero ese 0 no es un HCP (ensayo 24-nov: «HCP 0» falso).
  const hcpGuardadoDe = (teamId: string): number | undefined => equipos.find(e => e.id === teamId)?.handicap_equipo ?? undefined
  // Equipo de club en neto sin su hándicap (se pone en la ronda): «Sin HCP · gross» en la fila.
  const sinHandicapDe = (teamId: string): boolean => {
    const equipo = equipos.find(e => e.id === teamId)
    return !!equipo && faltaHandicapDeClub(equipo, ronda.modo_juego)
  }

  const nombresDe = (teamId: string): string[] => {
    const equipo = equipos.find(e => e.id === teamId)
    if (!equipo) return []
    return integrantesQueSeMuestran(
      equipo,
      equipo.jugadorIds.map(jid => ronda.ronda_libre_jugadores.find(j => j.id === jid)?.nombre || '').filter(Boolean),
    )
  }

  if (ronda.formato_juego === 'best_ball') {
    const teams = equipos.map(eq => ({
      id: eq.id,
      nombre: eq.nombre,
      jugadores: eq.jugadorIds
        .map(jid => {
          const j = ronda.ronda_libre_jugadores.find(jj => jj.id === jid)
          if (!j) return null
          return {
            id: j.id,
            nombre: j.nombre,
            // Course handicap RESUELTO al nº de hoyos (9h cuando 9h), no el índice
            // crudo — paridad con el torneo (fetchBestBallTeams) y el scorer
            // (score-grupo), que ya resuelven vía resolverCourseHandicap.
            handicapIndex: courseHcpMap[j.id] ?? Math.round(j.handicap ?? 0),
            scores: j.scores || {},
          } as BestBallPlayer
        })
        .filter(Boolean) as BestBallPlayer[],
    }))
    const results = teams.map(t => calcularBestBall(t, holeData, parTotal))
    const sorted = ordenarEquiposBestBall(results, ronda.formato_juego, ronda.modo_juego)
    return (
      <TeamLeaderboard
        teams={sorted.map(r => ({
          teamId: r.teamId,
          teamNombre: r.teamNombre,
          totalGross: r.totalGross,
          totalNeto: r.totalNeto,
          totalStableford: r.totalStableford,
          overUnderGross: r.overUnderGross,
          overUnderNeto: r.overUnderNeto,
          holesPlayed: r.holesPlayed,
          jugadores: nombresDe(r.teamId),
        }))}
        modoJuego={ronda.modo_juego}
        formatoJuego={ronda.formato_juego}
        totalHoles={ronda.holes}
        formato="best_ball"
        expandedTeamId={expandedTeam}
        onToggleTeam={onToggleTeam}
        renderTeamDetail={renderTeamDetail}
      />
    )
  }

  if (ronda.formato_juego === 'scramble') {
    const teams: ScrambleTeam[] = equipos.map(eq => ({
      id: eq.id,
      nombre: eq.nombre,
      scores: eq.scores,
      // Handicap de equipo ALMACENADO: el mismo que juega el scorer (paridad #602).
      teamHandicap: eq.handicap_equipo,
      teamHandicapJuego: eq.handicap_equipo_juego,
    }))
    // El resultado del motor (neto por SI) queda aparte: el % de ganar suma él mismo los golpes que faltan recibir, y
    // con el neto en vivo de la copa (que ya los restó todos) los contaría dos veces (revisión Fable #1028).
    const motor = teams.map(t => calcularScramble(t, holeData, parTotal))
    const results = motor.map(r => netoEnVivoConHcpCompleto ? conNetoEnVivo(r) : r)
    const sorted = ordenarEquiposScramble(results, ronda.formato_juego, ronda.modo_juego)
    const motorPorEquipo = new Map(motor.map(r => [r.teamId, r]))

    // Tarjeta del equipo al tocar su fila: hoyo a hoyo con el par, en GROSS (los golpes que anotó el equipo). El neto
    // del equipo lo da la tabla; la tarjeta no reparte golpes de HCP por hoyo para no mostrar un segundo neto.
    const renderScrambleDetail = (teamId: string) => {
      const eq = equipos.find(e => e.id === teamId)
      if (!eq) return null
      return (
        <div style={{ background: 'var(--bg)', padding: '4px 0 8px' }}>
          <Scorecard
            holes={holeData}
            scores={eq.scores}
            courseHandicap={0}
            displayHandicap={null}
            modo="gross"
            formato="scramble"
            playerName={eq.nombre}
            sinInicial
            courseName={ronda.course_name}
            date={fechaDisplay}
            formatLabel="Scramble · golpes del equipo"
          />
        </div>
      )
    }
    // % de ganar, debajo de la tabla (2 equipos, en juego, con par de cancha; gross o neto). En neto lleva los golpes de HCP que a cada
    // equipo le quedan por recibir en los hoyos que no juega: el motor los reparte por índice de dificultad.
    const neto = ronda.modo_juego === 'neto'
    // Mientras a un equipo de club le falte el hándicap, el % se oculta entero: con su neto = gross, el número le daría
    // al otro equipo una ventaja que no existe (docs/claude/gwi-scramble.md).
    const conGwi = enVivo && sorted.length === 2 && Object.keys(parMap).length > 0
      && (ronda.modo_juego === 'gross' || neto)
      && equiposSinHandicapDeClub(equipos, ronda.modo_juego).length === 0
    return (
      <>
      <TeamLeaderboard
        teams={sorted.map(r => ({
          teamId: r.teamId,
          teamNombre: r.teamNombre,
          totalGross: r.totalGross,
          totalNeto: r.totalNeto,
          totalStableford: r.totalStableford,
          overUnderGross: r.overUnderGross,
          overUnderNeto: r.overUnderNeto,
          holesPlayed: r.holesPlayed,
          jugadores: nombresDe(r.teamId),
          teamHandicap: hcpGuardadoDe(r.teamId),
          sinHandicap: sinHandicapDe(r.teamId),
        }))}
        modoJuego={ronda.modo_juego}
        formatoJuego={ronda.formato_juego}
        totalHoles={ronda.holes}
        formato="scramble"
        expandedTeamId={expandedTeam}
        onToggleTeam={onToggleTeam}
        renderTeamDetail={renderScrambleDetail}
      />
      {conGwi && (
        <GwiScramble
          totalHoyos={holeData.length}
          equipos={sorted.map(enTabla => motorPorEquipo.get(enTabla.teamId) ?? enTabla).map(r => ({
            nombre: r.teamNombre,
            diff: neto ? r.overUnderNeto : r.overUnderGross,
            holesPlayed: r.holesPlayed,
            // La mezcla de pares de lo jugado y de lo que falta: con salidas separadas, a uno le pueden quedar los par 5.
            paresJugados: r.holes.filter(h => h.gross != null).map(h => h.par),
            paresRestantes: r.holes.filter(h => h.gross == null).map(h => h.par),
            ...(neto ? {
              golpesHcpTotal: r.holes.reduce((s, h) => s + h.strokesRecibidos, 0),
              golpesHcpRestantes: r.holes.reduce((s, h) => s + (h.gross == null ? h.strokesRecibidos : 0), 0),
            } : {}),
          }))}
        />
      )}
      </>
    )
  }

  if (ronda.formato_juego === 'foursome') {
    const teams: FoursomeTeam[] = equipos.map(eq => {
      const members = eq.jugadorIds.map(jid => ronda.ronda_libre_jugadores.find(j => j.id === jid))
      return {
        id: eq.id,
        nombre: eq.nombre,
        nombreA: members[0]?.nombre ?? '?',
        nombreB: members[1]?.nombre ?? '?',
        scores: eq.scores,
        teamHandicap: eq.handicap_equipo,
        teamHandicapJuego: eq.handicap_equipo_juego,
      }
    })
    const results = teams.map(t => calcularFoursome(t, holeData, parTotal)).map(r => netoEnVivoConHcpCompleto ? conNetoEnVivo(r) : r)
    const sorted = ordenarEquiposFoursome(results, ronda.formato_juego, ronda.modo_juego)

    // Expandable detail: scorecard with A/B tee-off indicators per hole.
    const resultsByTeam = new Map(sorted.map(r => [r.teamId, r]))
    const renderFoursomeDetail = (teamId: string) => {
      const res = resultsByTeam.get(teamId)
      if (!res) return null
      return (
        <div style={{ background: 'var(--bg)', padding: '8px 12px 12px' }}>
          {/* Mini grid showing score + who teed off */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(ronda.holes, 9)}, 1fr)`, gap: '2px', fontSize: '13px' }}>
            {/* Hole numbers */}
            {res.holes.slice(0, Math.min(ronda.holes, 9)).map(h => (
              <div key={`h-${h.numero}`} style={{ textAlign: 'center', color: 'var(--text-3)', fontWeight: 600 }}>{h.numero}</div>
            ))}
            {/* Scores */}
            {res.holes.slice(0, Math.min(ronda.holes, 9)).map(h => (
              <div key={`s-${h.numero}`} style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums lining-nums' }}>
                {h.gross ?? '—'}
              </div>
            ))}
            {/* A/B indicator */}
            {res.holes.slice(0, Math.min(ronda.holes, 9)).map(h => (
              <div key={`t-${h.numero}`} style={{
                textAlign: 'center', fontWeight: 600, fontSize: '13px',
                color: h.teePlayer === res.nombreA ? 'var(--brand-on-bg)' : 'var(--text-3)',
              }}>
                {h.teePlayer === res.nombreA ? 'A' : 'B'}
              </div>
            ))}
          </div>
          {/* Back 9 if 18 holes */}
          {ronda.holes > 9 && (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(9, 1fr)`, gap: '2px', fontSize: '13px', marginTop: '6px' }}>
              {res.holes.slice(9, 18).map(h => (
                <div key={`h2-${h.numero}`} style={{ textAlign: 'center', color: 'var(--text-3)', fontWeight: 600 }}>{h.numero}</div>
              ))}
              {res.holes.slice(9, 18).map(h => (
                <div key={`s2-${h.numero}`} style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums lining-nums' }}>
                  {h.gross ?? '—'}
                </div>
              ))}
              {res.holes.slice(9, 18).map(h => (
                <div key={`t2-${h.numero}`} style={{
                  textAlign: 'center', fontWeight: 600, fontSize: '13px',
                  color: h.teePlayer === res.nombreA ? 'var(--brand-on-bg)' : 'var(--text-3)',
                }}>
                  {h.teePlayer === res.nombreA ? 'A' : 'B'}
                </div>
              ))}
            </div>
          )}
          {/* Legend */}
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '6px', fontSize: '13px', color: 'var(--text-3)' }}>
            <span><span style={{ color: 'var(--brand-on-bg)', fontWeight: 700 }}>A</span> {res.nombreA}</span>
            <span><span style={{ color: 'var(--text-3)', fontWeight: 700 }}>B</span> {res.nombreB}</span>
          </div>
        </div>
      )
    }

    return (
      <TeamLeaderboard
        teams={sorted.map(r => ({
          teamId: r.teamId,
          teamNombre: r.teamNombre,
          totalGross: r.totalGross,
          totalNeto: r.totalNeto,
          totalStableford: r.totalStableford,
          overUnderGross: r.overUnderGross,
          overUnderNeto: r.overUnderNeto,
          holesPlayed: r.holesPlayed,
          jugadores: [r.nombreA, r.nombreB],
          teamHandicap: hcpGuardadoDe(r.teamId),
        }))}
        modoJuego={ronda.modo_juego}
        formatoJuego={ronda.formato_juego}
        totalHoles={ronda.holes}
        formato="foursome"
        expandedTeamId={expandedTeam}
        onToggleTeam={onToggleTeam}
        renderTeamDetail={renderFoursomeDetail}
      />
    )
  }

  return null
}
