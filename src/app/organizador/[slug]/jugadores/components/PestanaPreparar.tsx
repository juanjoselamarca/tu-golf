'use client'

import { torneoSinEmpezar } from '@/golf/tournament-status'
import type { unionPendienteDeLaUrl } from '@/lib/dos-formatos-cliente'
import type { useHoyosDelTorneo } from '../hooks/useHoyosDelTorneo'
import type { useTorneoDosFormatos } from '../hooks/useTorneoDosFormatos'
import type { useTournamentMembers } from '../hooks/useTournamentMembers'
import type { Category, Tournament } from '../types'
import { CupoSection } from './CupoSection'
import { ResumenDelTorneo } from './ResumenDelTorneo'
import { SelectorDeHoyos } from './SelectorDeHoyos'
import { TarjetaDelEvento } from './TarjetaDelEvento'
import { TorneoDosFormatosCard } from './TorneoDosFormatosCard'
import { TournamentMembersCard } from './TournamentMembersCard'
import { UnirEnEvento } from './UnirEnEvento'

interface Props {
  tournament: Tournament
  categories: Category[]
  tournamentStatus: string
  hoyos: ReturnType<typeof useHoyosDelTorneo>
  dosFormatos: ReturnType<typeof useTorneoDosFormatos>
  unionPendiente: ReturnType<typeof unionPendienteDeLaUrl>
  members: ReturnType<typeof useTournamentMembers>
  /** Aprobados: lo que ya ocupa el cupo. */
  aprobadosCount: number
}

/** La pestaña «Preparar»: resumen, hoyos, el evento de dos formatos, cupo y administradores. */
export function PestanaPreparar({ tournament, categories, tournamentStatus, hoyos, dosFormatos, unionPendiente, members, aprobadosCount }: Props) {
  const yaVinculado = dosFormatos.vinculo !== null
  return (
    <>
      <ResumenDelTorneo tournament={tournament} categories={categories} />
      <SelectorDeHoyos {...hoyos} onElegir={(o) => void hoyos.elegir(o)} />
      {/* El evento se maneja desde su panel (Juanjo 9-dic, «casa única»): acá solo el camino hacia allá. Unir a
          mano queda para rescatar una unión que no alcanzó a hacerse al crear el torneo 2 (arriba, avisada) o
          para volver a unir dos separados (abajo y plegado: no compite con preparar el torneo). */}
      {dosFormatos.vinculo ? (
        <TarjetaDelEvento vinculo={dosFormatos.vinculo} torneoId={tournament.id} />
      ) : unionPendiente || dosFormatos.errorDeCarga ? (
        <TorneoDosFormatosCard dos={dosFormatos} tournamentName={tournament.name} unionPendiente={unionPendiente} />
      ) : null}
      {/* En un evento la lista la arma el comité: un tope de inscritos no aplica (simulación LB Open 09-dic). Sin
          saber todavía si es de un evento, no se ofrece. */}
      {!yaVinculado && !dosFormatos.cargando && !dosFormatos.errorDeCarga && (
        <CupoSection slug={tournament.slug} initialMax={tournament.max_players ?? null} approvedCount={aprobadosCount} />
      )}
      <TournamentMembersCard members={members} />
      <UnirEnEvento dos={dosFormatos} tournamentName={tournament.name} unionPendiente={unionPendiente} sinEmpezar={torneoSinEmpezar(tournamentStatus)} />
    </>
  )
}
