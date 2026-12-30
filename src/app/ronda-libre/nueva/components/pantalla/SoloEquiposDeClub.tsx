'use client'

import type { ModoJuego } from '@/golf/core/rules'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import type { EquiposDeClubDelFormulario } from '../../hooks/useEquiposDeClub'
import { EquiposDeClub, SelectorQuienAnotaEquipos, SelectorSoloEquipos } from '../EquiposDeClub'

interface Props {
  club: EquiposDeClubDelFormulario
  modo: ModoJuego
  holes: number
}

/**
 * Scramble rápido: «Con jugadores» | «Solo equipos». Con «Solo equipos» cada equipo va con el hándicap del club, los
 * drives y quién anota; con «Con jugadores» solo queda el selector y la página sigue con la lista de jugadores.
 */
export function SoloEquiposDeClub({ club, modo, holes }: Props) {
  return (
    <div>
      <SelectorSoloEquipos soloEquipos={club.soloEquipos} modo={modo} onElegir={club.elegirSoloEquipos} />
      {club.soloEquipos && (
        <>
          <EquiposDeClub
            equipos={club.equipos}
            modo={modo}
            holes={holes}
            puedeAgregar={club.puedeAgregar}
            onAgregar={club.agregar}
            onQuitar={club.quitar}
            onRenombrar={club.renombrar}
            onHandicap={club.escribirHandicap}
            anotarDrives={club.anotarDrives}
            onAnotarDrives={club.elegirAnotarDrives}
            drivesMinimo={club.drivesMinimo}
            drivesMinimoMaximo={club.drivesMinimoMaximo}
            onDrivesMinimo={club.elegirDrivesMinimo}
            onJugador={club.escribirJugador}
          />
          {club.seEligeQuienAnota && (
            <SelectorQuienAnotaEquipos
              quienAnota={club.quienAnota}
              equipoDelCreador={nombreVisibleDeEquipo(club.equipos[0]?.nombre ?? '', 0)}
              onElegir={club.elegirQuienAnota}
            />
          )}
        </>
      )}
    </div>
  )
}
