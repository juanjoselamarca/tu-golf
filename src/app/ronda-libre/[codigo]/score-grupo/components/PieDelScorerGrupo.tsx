'use client'

import type { MatchResult } from '@/golf/formats/match-play'
import { hoyoFueraDelMatch, hoyoPendienteDelMatch, resultadoDelMatchDecidido } from '@/golf/ronda-libre/match-de-la-ronda'
import { AvisoFaltaHoyoDelMatch, AvisoMatchDecidido } from '@/components/ronda/AvisoMatchDecidido'
import { AvisoTarjetaCompleta } from '@/components/ronda/AvisoTarjetaCompleta'
import { GrupoNavBar, type GrupoNavBarProps } from './GrupoNavBar'

interface PieDelScorerGrupoProps extends Omit<GrupoNavBarProps, 'matchDecidido' | 'siguienteSeJuega' | 'esMatch'> {
  /** Match de 2 (`useMatchPlayState`, A = primer jugador); null fuera de match play. */
  matchResult: MatchResult | null
  jugadores: ReadonlyArray<{ id: string; nombre: string }>
  /** Hoyo que sigue en orden de juego (undefined en el último). */
  hoyoSiguiente: number | undefined
  /** «Tarjeta completa»: ya no falta ningún hoyo por anotar. */
  tarjetaCompleta: boolean
  textoTarjetaCompleta?: string
  /** Ir a un hoyo (el que falta anotar para cerrar el match). */
  irAlHoyo: (hoyo: number) => void
}

/**
 * Pie del scorer de grupo: el aviso sobre la barra y la barra (Anterior / Siguiente / Finalizar). Con el match play
 * decidido (4&3) el aviso es el resultado y «Finalizar match» pasa a ser la acción principal: no se recorren los
 * hoyos que no se juegan. Si una corrección devuelve el match a estar vivo, vuelve el pie de siempre.
 */
export function PieDelScorerGrupo({
  matchResult, jugadores, hoyoSiguiente, tarjetaCompleta, textoTarjetaCompleta, irAlHoyo, ...nav
}: PieDelScorerGrupoProps) {
  const resultado = resultadoDelMatchDecidido(matchResult, jugadores)
  const falta = hoyoPendienteDelMatch(matchResult)
  return (
    <>
      {resultado != null
        ? <AvisoMatchDecidido resultado={resultado} />
        : falta != null ? <AvisoFaltaHoyoDelMatch hoyo={falta} onIr={irAlHoyo} />
        : nav.canFinalize && (
          <AvisoTarjetaCompleta completa={tarjetaCompleta && !nav.finalizing} enUltimoHoyo={nav.isLastHole} texto={textoTarjetaCompleta} />
        )}
      <GrupoNavBar
        {...nav}
        matchDecidido={resultado != null}
        esMatch={matchResult != null}
        siguienteSeJuega={hoyoSiguiente != null && !hoyoFueraDelMatch(matchResult, hoyoSiguiente)}
      />
    </>
  )
}
