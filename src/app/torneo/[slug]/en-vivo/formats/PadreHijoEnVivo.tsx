'use client'

// src/app/torneo/[slug]/en-vivo/formats/PadreHijoEnVivo.tsx
// La tabla de equipos del en vivo. En el Padre-Hijo (tabla por neto de un evento, diseño cerrado 10-dic, SPEC §1)
// suma sus transiciones: columna GWI con flecha, la pareja que sube marcada, filas que se deslizan, la tira de nuevo
// líder y la leyenda del GWI. Fuera del Padre-Hijo (o en la vista bruta, que no calcula con un neto oculto), la tabla
// de siempre.
//
// Las transiciones son SOLO presentación: si algo de ellas revienta, `SoloPresentacion` muestra la misma tabla sin
// ellas (posiciones y netos de las props, nunca en blanco). Sin consultas nuevas: todo sale del polling que ya hay.

import { useMemo } from 'react'
import type { LiveTeam } from '../types'
import TeamLeaderboard, { type TeamLeaderboardProps } from './TeamLeaderboard'
import { SoloPresentacion } from '@/components/en-vivo/SoloPresentacion'
import { TiraDeLaJugada } from '@/components/en-vivo/TiraDeLaJugada'
import { useTransicionesDelPadreHijo } from '@/hooks/en-vivo/useTransicionesDelPadreHijo'

export interface PadreHijoEnVivoProps extends TeamLeaderboardProps {
  /** Parejas de la competencia (filtradas por categoría, no por grupo): el GWI y el líder se calculan sobre ellas. */
  competencia: LiveTeam[]
}

/** El Padre-Hijo: tabla de equipos de un evento que se juega por neto. */
export function esPadreHijoEnVivo(teams: readonly LiveTeam[], delEvento: boolean): boolean {
  return delEvento && teams.length > 0 && teams.every((t) => t.modo === 'neto')
}

export default function PadreHijoEnVivo({ competencia, ...tabla }: PadreHijoEnVivoProps) {
  const respaldo = <TeamLeaderboard {...tabla} />
  if (!esPadreHijoEnVivo(competencia, !!tabla.delEvento)) return respaldo
  return (
    <SoloPresentacion nombre="padre-hijo" respaldo={respaldo}>
      <ConTransiciones competencia={competencia} {...tabla} />
    </SoloPresentacion>
  )
}

function ConTransiciones({ competencia, teams, posiciones, ...resto }: PadreHijoEnVivoProps) {
  const dato = useMemo(() => ({ competencia, teams, posiciones }), [competencia, teams, posiciones])
  const { foto, presentacion, jugadas } = useTransicionesDelPadreHijo(dato, resto.holeCount)
  return (
    <>
      <TeamLeaderboard {...resto} teams={foto.teams} posiciones={foto.posiciones} presentacion={presentacion} />
      {presentacion.gwi && (
        <p data-testid="leyenda-del-gwi" style={{ margin: '12px 0 0', fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)", fontSize: '13px', lineHeight: 1.45, color: 'var(--text-2)' }}>
          GWI: % de ganar el torneo según el neto y los hoyos que quedan.{' '}
          <span aria-hidden style={{ color: 'var(--gwi-sube)' }}>▲</span> subió,{' '}
          <span aria-hidden style={{ color: 'var(--gwi-baja)' }}>▼</span> bajó en el último hoyo.
        </p>
      )}
      <TiraDeLaJugada jugadas={jugadas} version={presentacion.version} />
    </>
  )
}
