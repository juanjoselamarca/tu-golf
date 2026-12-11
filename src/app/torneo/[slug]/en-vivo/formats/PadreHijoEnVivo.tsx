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
import { rondaConFormaDeCopa } from '@/golf/leaderboard/neto-en-vivo'
import type { LiderDeEquipos } from '../posiciones-en-vivo'
import { formatVsPar } from './golf-format'
import { CelebracionConTrofeo, COLORES_DORADOS, FranjaConTrofeo } from './CelebracionConTrofeo'

export interface PadreHijoEnVivoProps extends TeamLeaderboardProps {
  /** Parejas de la competencia (filtradas por categoría, no por grupo): el GWI y el líder se calculan sobre ellas. */
  competencia: LiveTeam[]
  /** El torneo terminó (status finalizado): la columna GWI no se muestra. */
  cerrado?: boolean
}

/**
 * El Padre-Hijo: scramble de parejas de un evento con la forma de una copa de 9 por neto (`rondaConFormaDeCopa`, la
 * misma que decide el neto en vivo). Best ball (golpes por jugador) y foursome no entran.
 */
export function esPadreHijoEnVivo(p: { teams: readonly LiveTeam[]; delEvento: boolean; formato: string | null | undefined; holeCount: number }): boolean {
  return p.delEvento
    && p.formato === 'scramble'
    && p.teams.length > 0
    && p.teams.every((t) => t.modo === 'neto')
    && rondaConFormaDeCopa({ hoyos: p.holeCount, formato: p.formato, modo: 'neto' })
}

export default function PadreHijoEnVivo({ competencia, cerrado = false, ...tabla }: PadreHijoEnVivoProps) {
  const respaldo = <TeamLeaderboard {...tabla} />
  if (!esPadreHijoEnVivo({ teams: competencia, delEvento: !!tabla.delEvento, formato: tabla.formato, holeCount: tabla.holeCount })) return respaldo
  return (
    <SoloPresentacion nombre="padre-hijo" respaldo={respaldo}>
      <ConTransiciones competencia={competencia} cerrado={cerrado} {...tabla} />
    </SoloPresentacion>
  )
}

function ConTransiciones({ competencia, cerrado, teams, posiciones, ...resto }: PadreHijoEnVivoProps) {
  const dato = useMemo(() => ({ competencia, teams, posiciones }), [competencia, teams, posiciones])
  const { foto, presentacion, jugadas, campeon, celebracion, terminarCelebracion } = useTransicionesDelPadreHijo(dato, resto.holeCount, !!cerrado)
  return (
    <>
      {campeon && (
        <SoloPresentacion nombre="franja-del-campeon">
          <div style={{ marginBottom: '12px' }}>
            <FranjaConTrofeo testId="franja-del-campeon" texto={textoDeLaFranja(campeon)} colores={COLORES_DORADOS} />
          </div>
        </SoloPresentacion>
      )}
      <TeamLeaderboard {...resto} teams={foto.teams} posiciones={foto.posiciones} presentacion={presentacion} />
      {presentacion.gwi && (
        <p data-testid="leyenda-del-gwi" style={{ margin: '12px 0 0', fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)", fontSize: '13px', lineHeight: 1.45, color: 'var(--text-2)' }}>
          GWI: % de ganar el torneo según el neto y los hoyos que quedan.{' '}
          <span aria-hidden style={{ color: 'var(--gwi-sube)' }}>▲</span> subió,{' '}
          <span aria-hidden style={{ color: 'var(--gwi-baja)' }}>▼</span> bajó en el último hoyo.
        </p>
      )}
      <TiraDeLaJugada jugadas={jugadas} version={presentacion.version} />
      {celebracion && (
        <SoloPresentacion nombre="celebracion-del-campeon">
          <CelebracionConTrofeo
            key={celebracion.version}
            testId="celebracion-del-campeon"
            titulo={celebracion.campeon.nombres.length > 1 ? 'Empate en el 1º' : celebracion.campeon.nombres[0]}
            subtitulo={celebracion.campeon.nombres.length > 1 ? listaConY(celebracion.campeon.nombres) : 'Campeones'}
            linea={`neto ${formatVsPar(celebracion.campeon.vsPar)}`}
            colores={COLORES_DORADOS}
            onFin={terminarCelebracion}
          />
        </SoloPresentacion>
      )}
    </>
  )
}

/** «Campeones: Lamarca · Lamarca, neto −6»; con un empate que el desempate no resolvió, las parejas empatadas. */
export function textoDeLaFranja(c: LiderDeEquipos): string {
  const neto = `neto ${formatVsPar(c.vsPar)}`
  return c.nombres.length > 1 ? `Empate en el 1º: ${listaConY(c.nombres)}, ${neto}` : `Campeones: ${c.nombres[0]}, ${neto}`
}

/** «A y B», «A, B y C». */
function listaConY(nombres: readonly string[]): string {
  return nombres.length <= 1 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}
