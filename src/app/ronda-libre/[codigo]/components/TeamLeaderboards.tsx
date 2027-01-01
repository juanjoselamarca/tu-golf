// Ranking de equipos (best_ball / scramble / foursome). Consolida los 3 bloques
// casi-duplicados del monolito en un componente con switch por formato. Verbatim
// en la construcción de cada formato.
import type { ReactNode } from 'react'
import { DESEMPATE_DE_RONDA_LIBRE } from '@/golf/core/desempate'
import TeamLeaderboard from '@/components/TeamLeaderboard'
import { GwiScramble } from './GwiScramble'
import Scorecard from '@/components/Scorecard'
import {
  calcularBestBall, ordenarEquiposBestBall,
  calcularScramble, ordenarEquiposScramble,
  calcularFoursome, ordenarEquiposFoursome,
  hoyosDelMotor,
} from '@/golf/formats'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { nombreDelModo } from '@/golf/core/rules'
import type { BestBallPlayer, ScrambleTeam, FoursomeTeam } from '@/golf/formats'
import type { RondaLibre } from '@/types/ronda'
import type { Equipo } from '@/app/ronda-libre/[codigo]/types'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { conMenos, SIN_DATO, type ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { formatOverUnder } from '@/golf/core/rules'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { COPY_SIN_GANADOR_NETO, etiquetaDelResultadoDeEquipos } from '@/golf/ronda-libre/resultado-de-equipos'
import type { TeamEntry } from '@/components/TeamLeaderboard'
import { TablaDelResultado, type FilaDelResultado } from './TablaDelResultado'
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
  /** Ronda en juego: muestra el % de ganar del scramble (al terminar, el ganador lo dice la tabla). */
  enVivo?: boolean
  /** Ronda cerrada: la imagen que se comparte (`imagenDeEquipos`), de donde salen columnas, lugares y números. */
  resultado?: ImagenDelResultado | null
}

export function TeamLeaderboards({ ronda, equipos, parMap, siMap, courseHcpMap, hcpAMostrar, fechaDisplay, expandedTeam, onToggleTeam, enVivo = false, resultado = null }: TeamLeaderboardsProps) {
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
  // En la tabla del resultado el fondo lo pone la fila abierta.
  const fondoDelDetalle = resultado ? undefined : { background: 'var(--bg)', padding: '4px 0 8px' }
  const renderTeamDetail = (teamId: string) => {
    const eq = equipos.find(e => e.id === teamId)
    if (!eq) return null
    const members = eq.jugadorIds
      .map(jid => ronda.ronda_libre_jugadores.find(j => j.id === jid))
      .filter((m): m is NonNullable<typeof m> => !!m)
    return (
      <div style={fondoDelDetalle}>
        {members.map(m => (
          <div key={m.id}>
          {resultado && <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)', padding: '8px 0 4px' }}>{m.nombre}</div>}
          <Scorecard
            rotulos={!!resultado}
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
          </div>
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

  /** La tabla de los tres formatos: en vivo (vs par y Thru) o, cerrada, la del resultado. */
  const tabla = (
    formato: 'best_ball' | 'scramble' | 'foursome', teams: TeamEntry[], detalle: (teamId: string) => ReactNode,
  ) => {
    if (!resultado) {
      return (
        <TeamLeaderboard
          teams={teams}
          modoJuego={ronda.modo_juego}
          formatoJuego={ronda.formato_juego}
          totalHoles={ronda.holes}
          formato={formato}
          expandedTeamId={expandedTeam}
          onToggleTeam={onToggleTeam}
          renderTeamDetail={detalle}
        />
      )
    }
    const { columnas } = resultado
    const porId = new Map(resultado.filas.map(f => [f.id, f]))
    const filas = teams.map((t): FilaDelResultado => {
      const f = porId.get(t.teamId)
      // Con distinta cantidad de hoyos no hay columna Gross: en neto va en esta línea.
      const gross = f && ronda.modo_juego === 'neto' && !columnas.includes('Gross') ? ` ${conMenos(formatOverUnder(t.overUnderGross))}` : ''
      const segundaLinea = t.sinHandicap
        ? `Sin HCP · gross${gross}`
        : [t.teamHandicap != null ? `HCP ${formatearHandicap(t.teamHandicap)}` : '', gross && `Gross${gross}`].filter(Boolean).join(' · ')
      return {
        id: t.teamId,
        posicion: f ? f.posicion : SIN_DATO,
        nombre: t.teamNombre,
        detalle: (t.jugadores.length > 0 || segundaLinea !== '') && (
          <>
            {t.jugadores.length > 0 && <span style={{ display: 'block' }}>{t.jugadores.join(' · ')}</span>}
            {segundaLinea && <span style={{ whiteSpace: 'nowrap' }}>{segundaLinea}</span>}
          </>
        ),
        celdas: columnas.map((_, i) => f?.valores[i] ?? SIN_DATO),
        gana: !!f?.gana,
        conTarjeta: !!f,
      }
    })
    const ganadores = filas.filter(f => f.gana).length
    const etiqueta = etiquetaDelResultadoDeEquipos(filas.length, ganadores > 1, ganadores === 0)
    return (
      <TablaDelResultado
        quien="Equipo"
        // El ganador ya se ve destacado.
        nota={etiqueta === 'Equipo ganador' ? undefined : etiqueta === 'Sin ganador neto' ? COPY_SIN_GANADOR_NETO : etiqueta}
        columnas={columnas}
        filas={filas}
        abierta={expandedTeam}
        onAbrir={onToggleTeam}
        renderTarjeta={detalle}
      />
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
    const sorted = ordenarEquiposBestBall(results, ronda.formato_juego, ronda.modo_juego, DESEMPATE_DE_RONDA_LIBRE)
    return tabla('best_ball', sorted.map(r => ({
      teamId: r.teamId,
      teamNombre: r.teamNombre,
      totalGross: r.totalGross,
      totalNeto: r.totalNeto,
      totalStableford: r.totalStableford,
      overUnderGross: r.overUnderGross,
      overUnderNeto: r.overUnderNeto,
      holesPlayed: r.holesPlayed,
      jugadores: nombresDe(r.teamId),
    })), renderTeamDetail)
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
    const results = teams.map(t => calcularScramble(t, holeData, parTotal))
    const sorted = ordenarEquiposScramble(results, ronda.formato_juego, ronda.modo_juego, DESEMPATE_DE_RONDA_LIBRE)

    // Tarjeta del equipo al tocar su fila: hoyo a hoyo con el par, en GROSS (los golpes que anotó el equipo). El neto
    // del equipo lo da la tabla; la tarjeta no reparte golpes de HCP por hoyo para no mostrar un segundo neto.
    const renderScrambleDetail = (teamId: string) => {
      const eq = equipos.find(e => e.id === teamId)
      if (!eq) return null
      return (
        <div style={fondoDelDetalle}>
          <Scorecard
            rotulos={!!resultado}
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
      {tabla('scramble', sorted.map(r => ({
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
        })), renderScrambleDetail)}
      {conGwi && (
        <GwiScramble
          totalHoyos={holeData.length}
          equipos={sorted.map(r => ({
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
    const results = teams.map(t => calcularFoursome(t, holeData, parTotal))
    const sorted = ordenarEquiposFoursome(results, ronda.formato_juego, ronda.modo_juego, DESEMPATE_DE_RONDA_LIBRE)

    // La tarjeta del equipo, con quién sale en cada hoyo.
    const resultsByTeam = new Map(sorted.map(r => [r.teamId, r]))
    const renderFoursomeDetail = (teamId: string) => {
      const res = resultsByTeam.get(teamId)
      const eq = equipos.find(e => e.id === teamId)
      if (!res || !eq) return null
      return (
        <div style={resultado ? undefined : { background: 'var(--bg)', padding: '8px 12px 12px' }}>
          <Scorecard
            rotulos
            salidas={Object.fromEntries(res.holes.map(h => [h.numero, h.teePlayer === res.nombreA ? 'A' : 'B']))}
            holes={holeData}
            scores={eq.scores}
            courseHandicap={0}
            displayHandicap={null}
            modo="gross"
            formato="foursome"
            playerName={eq.nombre}
            sinInicial
            courseName={ronda.course_name}
            date={fechaDisplay}
            formatLabel="Foursome · golpes del equipo"
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: '8px', fontSize: '13px', color: 'var(--text-2)' }}>
            <span><b>A</b> {res.nombreA}</span>
            <span><b>B</b> {res.nombreB}</span>
          </div>
        </div>
      )
    }

    return tabla('foursome', sorted.map(r => ({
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
    })), renderFoursomeDetail)
  }

  return null
}
