'use client'

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { isMatchPlayFormat, isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { inscritoAprobado } from '@/golf/tournament-status'
import { ladoDeLaCategoria, type LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { candidatosAlCambio } from '../hooks/cambioDeJugadores'
import { candidatosDelGrupo, candidatosPorEquipo, type TrioDelGrupo } from '../hooks/candidatosPorEquipo'
import type { useAnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import { inscritosSinPareja, type useArmadoRapido } from '../hooks/useArmadoRapido'
import type { useGroups } from '../hooks/useGroups'
import type { useHandicapDeParejas } from '../hooks/useHandicapDeParejas'
import type { useHcpDeJuegoDelMatch } from '../hooks/useHcpDeJuegoDelMatch'
import { torneoConLlave } from '@/lib/torneo/componente-del-leaderboard'
import type { Player, Tournament, TournamentGroup } from '../types'
import { CapitanesDeLaCopaSection } from './CapitanesDeLaCopaSection'
import { GroupsSection } from './GroupsSection'
import { PestanaLlave } from './PestanaLlave'
import { EnlaceDelPanel } from './PiezasDelPaso'
import { PuntajeDeLaCopaSection } from './PuntajeDeLaCopaSection'

interface Props {
  tournament: Tournament
  tournamentStatus: string
  players: Player[]
  grupos: ReturnType<typeof useGroups>
  /** Ids de los inscritos aprobados. */
  aprobados: Set<string>
  anotador: ReturnType<typeof useAnotadorDeGrupos>
  armado: ReturnType<typeof useArmadoRapido>
  handicapDeParejas: ReturnType<typeof useHandicapDeParejas>
  /** El HCP de pareja se edita (bola compartida, antes de iniciar). */
  parejasActivas: boolean
  hcpDeJuego: ReturnType<typeof useHcpDeJuegoDelMatch>
  /** Copa por equipos: sus dos lados; null fuera de ella. */
  ladosDeCopa: Record<LadoDeCopa, LadoDeLaCopa> | null
  teamFormat: boolean
  teamSize: number
  capacidadDelGrupo: (g: TournamentGroup) => number | null
  /** El trío de un scramble de parejas (`trioDeLosGrupos`). */
  trioDelGrupo: (g: TournamentGroup) => TrioDelGrupo
  /** Los grupos se pueden rearmar (no cerrado y sin grupos fijos). */
  rearmable: boolean
  /** Con llave, reincorporar a un retirado cambia la lista de inscritos: el panel la relee. */
  onInscritosCambiaron: () => void | Promise<void>
  /** «Falta índice» en un match: ir a escribirlo. null = el torneo ya no admite cambios. */
  onFaltaIndice: ((playerId: string) => void) | null
}

/** La pestaña «Grupos»: armar matches/grupos, horarios, anotadores, puntaje y capitanes de la copa, Hoja de salida. */
export function PestanaGrupos({
  tournament, tournamentStatus, players, grupos, aprobados, anotador, armado, handicapDeParejas, parejasActivas, hcpDeJuego,
  ladosDeCopa, teamFormat, teamSize, capacidadDelGrupo, trioDelGrupo, rearmable, onInscritosCambiaron, onFaltaIndice,
}: Props) {
  const { groups, notaGruposFijos, handleAssignPlayer } = grupos
  const formato = resolveFormatoJuego(tournament)
  const esMatchPlay = isMatchPlayFormat(formato)
  // Con llave, los matches los arma la llave: no se agregan, borran ni llenan a mano; aquí van su hora y su anotador.
  const conLlave = torneoConLlave(formato, tournament.bracket_mode)
  const inscritoPorId = new Map(players.map((p) => [p.id, p]))

  // Atajos del armado (08-dic): «Armar matches» de la copa, parejas de a dos toques, horarios + anotador por salida y
  // cambiar a un jugador por otro. Solo mientras los grupos se rearman.
  const enAlgunGrupo = new Set(groups.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libresAprobados = players.filter((p) => inscritoAprobado(p.status) && !enAlgunGrupo.has(p.id))
  const libresConEquipo = ladosDeCopa ? libresAprobados.filter((p) => ladoDeLaCategoria(p.category_id, ladosDeCopa) != null).length : 0
  const armaParejas = teamFormat && teamSize === 2
  const atajosDelArmado = rearmable && (ladosDeCopa || armaParejas) ? {
    copa: ladosDeCopa ? { libres: libresConEquipo, sinEquipo: libresAprobados.length - libresConEquipo, onArmar: () => void armado.armarMatches() } : null,
    parejas: armaParejas ? {
      sinPareja: inscritosSinPareja(libresAprobados, tournament.hcp_calc_mode),
      onArmar: armado.armarPareja,
    } : null,
    ocupado: armado.ocupado,
  } : null

  return (
    <>
      {conLlave && (
        <PestanaLlave
          slug={tournament.slug}
          tournamentId={tournament.id}
          status={tournamentStatus}
          onCambio={async () => { await Promise.all([grupos.fetchGroups(), onInscritosCambiaron()]) }}
        />
      )}
      {(!conLlave || groups.length > 0) && <GroupsSection
        tournamentStatus={tournamentStatus}
        groups={groups}
        aprobados={aprobados}
        creatingGroup={grupos.creatingGroup}
        onCreateGroup={conLlave ? null : grupos.handleCreateGroup}
        teeStartTime={grupos.teeStartTime}
        setTeeStartTime={grupos.setTeeStartTime}
        teeInterval={grupos.teeInterval}
        setTeeInterval={grupos.setTeeInterval}
        generatingTees={grupos.generatingTees}
        onGenerateTeeTimes={async () => {
          await grupos.handleGenerateTeeTimes()
          if (anotador) await anotador.emparejarSalidas()
        }}
        gruposPorSalida={grupos.gruposPorSalida}
        setGruposPorSalida={grupos.setGruposPorSalida}
        onSetTeeTime={async (id, hhmm) => {
          const ok = await grupos.handleSetTeeTime(id, hhmm)
          // Uno por salida: si el match cambió de salida, cada salida queda con un anotador que juegue en ella.
          if (ok && anotador) await anotador.emparejarSalidas()
          return ok
        }}
        onRenameGroup={grupos.handleRenameGroup}
        anotador={anotador}
        esMatchPlay={esMatchPlay}
        onDeleteGroup={conLlave ? null : grupos.handleDeleteGroup}
        notaGruposFijos={notaGruposFijos}
        isTeam={teamFormat}
        teamSize={teamSize}
        capacidadDelGrupo={capacidadDelGrupo}
        trioDelGrupo={trioDelGrupo}
        copa={ladosDeCopa ? { lados: ladosDeCopa, ladoDe: (id) => ladoDeLaCategoria(inscritoPorId.get(id)?.category_id, ladosDeCopa) } : null}
        hcpDeJuego={hcpDeJuego}
        onFaltaIndice={onFaltaIndice}
        handicapDeParejas={isSharedBallFormat(formato) ? { ...handicapDeParejas, editable: parejasActivas } : null}
        armado={atajosDelArmado}
        organizerId={tournament.organizer_id ?? null}
        ponerHorarios={atajosDelArmado ? { onPoner: () => void armado.completarSalidas(), poniendo: armado.ocupado === 'salidas' } : null}
        cambio={rearmable && (ladosDeCopa || armaParejas) ? {
          candidatos: (id) => candidatosAlCambio(id, groups, players, ladosDeCopa),
          onCambiar: armado.cambiar,
          guardando: armado.ocupado === 'cambio',
        } : null}
        asignacion={
          tournamentStatus !== 'closed' && !notaGruposFijos && !conLlave
            ? {
              sinGrupo: candidatosPorEquipo(players, groups),
              // Copa: el «Agregar jugador» de cada match ofrece solo el equipo que le falta.
              delGrupo: (g) => candidatosDelGrupo(players, groups, ladosDeCopa ? { lados: ladosDeCopa, grupo: g } : null),
              onAsignar: (jugador: string, grupo: string) => handleAssignPlayer(jugador, grupo, handicapDeParejas.releer),
            }
            : null
        }
      />}
      {/* Copa match play: cada grupo es un match y puede valer 1, 2 o 3 puntos (decisión 01-dic). En la llave, no. */}
      {esMatchPlay && !conLlave && <PuntajeDeLaCopaSection slug={tournament.slug} clave={groups.map((g) => g.id).join(',')} />}
      {/* Copa: el capitán de cada equipo, uno por equipo (inbox 10-dic). */}
      {esMatchPlay && ladosDeCopa && (
        <CapitanesDeLaCopaSection slug={tournament.slug} clave={players.map((p) => `${p.id}:${p.category_id}:${p.status}`).join(',')} />
      )}
      <EnlaceDelPanel href={`/organizador/${tournament.slug}/salida`}>Hoja de salida</EnlaceDelPanel>
    </>
  )
}
