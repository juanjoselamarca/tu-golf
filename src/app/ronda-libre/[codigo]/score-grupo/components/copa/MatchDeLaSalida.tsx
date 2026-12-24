'use client'

import type { ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { ladoDelInscrito } from '@/lib/data/tournaments/tarjetas-que-anoto'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import { TarjetaDeMatch } from './TarjetaDeMatch'
import { FilaDeJugadorDelMatch } from './FilaDeJugadorDelMatch'
import { enOrdenDelTablero, estadoDelMatchEnElScorer, ganadorDelHoyoConGolpes, type JugadorDelMatchEnElScorer } from './estado-del-match'

/**
 * Cómo se llama el match en su tarjeta y en su botón: «Match 3» si el grupo trae número; si no, el nombre del grupo
 * («Capitanes»), nunca la posición en la salida (el Leaderboard de la copa lo llama igual). Sin grupo: «Match».
 * El botón: «Finalizar match 3», o «Finalizar match» si el grupo no trae número.
 * Un cruce de una llave (`esCruceDeLlave`) se llama como en la llave («Semifinal 2», «Final»): «Match 2» no calzaría con
 * el cuadro (Fable v2 P2-5). Los de la ronda 1 ya se llaman «Match N».
 */
export function tituloDelMatch(grupo: string | null | undefined, esCruceDeLlave = false): { titulo: string; finalizar: string } {
  const nombre = grupo?.trim()
  if (esCruceDeLlave && nombre && !/^match\s*\d+$/i.test(nombre)) {
    return { titulo: nombre, finalizar: /\d/.test(nombre) ? `Finalizar ${nombre}` : 'Finalizar match' }
  }
  const n = nombre?.match(/\d+/)?.[0]
  if (n) return { titulo: `Match ${Number(n)}`, finalizar: `Finalizar match ${Number(n)}` }
  // «Finalizar Capitanes» no se entiende: el botón va al pie de SU tarjeta, que ya dice cuál es.
  if (nombre) return { titulo: nombre, finalizar: 'Finalizar match' }
  return { titulo: 'Match', finalizar: 'Finalizar match' }
}

/** Los dos jugadores del match (con su lado) y cómo va, nombrando al que gana el hoyo dado. */
export function estadoDeLaTarjeta(m: MotorDeTarjeta) {
  const lados = m.torneo?.lados ?? null
  const delMatch = m.jugadores.slice(0, 2).map((j): JugadorDelMatchEnElScorer & { id: string } => ({
    id: j.id, nombre: j.nombre, lado: ladoDelInscrito(m.torneo, j.id),
  }))
  const ganoDado = delMatch.findIndex(j => m.hoyoDadoDe(j.id)?.estado === 'gano')
  const estado = delMatch.length === 2
    ? estadoDelMatchEnElScorer(m.matchResult, lados, [delMatch[0], delMatch[1]], ganoDado === 0 ? 'a' : ganoDado === 1 ? 'b' : null)
    : { texto: '', lado: null }
  return { delMatch, estado }
}

/**
 * Alguna fila del match en pantalla lleva el punto dorado en el hoyo actual: el mismo cálculo que la fila
 * (`strokesEnHoyo` de los jugadores del match). Solo así va la leyenda del punto (UX LB P1-2).
 */
export function algunoRecibeGolpeEnElHoyo(m: MotorDeTarjeta): boolean {
  return estadoDeLaTarjeta(m).delMatch.some(j => m.strokesEnHoyo(j.id, m.currentHole) > 0)
}

/**
 * Qué hace cada cosa, mientras el match no tiene ningún hoyo anotado (simulación LB 9-dic: «¿pongo los golpes o toco
 * Gana el hoyo?»). Va al pie del panel: al desaparecer en el hoyo 2 no mueve los − / + de ese hoyo.
 */
export const AYUDA_GANA_EL_HOYO = 'Anota los golpes de cada uno. «Gana el hoyo» es solo si el otro levantó la bola.'

/** El match todavía no tiene hoyos anotados y ofrece «Gana el hoyo»: va la ayuda (`AyudaGanaElHoyo`). */
export function necesitaAyudaGanaElHoyo(m: MotorDeTarjeta): boolean {
  return m.maxThru === 0 && estadoDeLaTarjeta(m).delMatch.some(j => m.hoyoDadoDe(j.id))
}

/**
 * La ayuda, UNA vez al pie del panel (después de las tarjetas, como la leyenda del punto): dentro de cada match sumaba
 * dos líneas por tarjeta y el segundo match quedaba bajo la barra en el hoyo 1 (inbox 10-dic).
 */
export function AyudaGanaElHoyo({ theme }: { theme: ScorerTheme }) {
  return <p data-testid="ayuda-gana-el-hoyo" style={{ margin: '4px 4px 0', fontSize: '13px', lineHeight: 1.35, color: theme.textMuted }}>{AYUDA_GANA_EL_HOYO}</p>
}

/**
 * La tarjeta de un match que se está anotando: cómo va (color del lado, o gris sin lados), los dos jugadores con − / +,
 * sus golpes de ventaja y el hoyo dado (en match play no hay retiro en la tarjeta: el que se va concede con «Gana el
 * hoyo»; un WD del organizador concede el match en el motor). La usan la salida de la copa (un match por tarjeta) y el scorer de
 * una ronda libre match play (PR-4). Todo va al `motor` de la tarjeta.
 */
export function TarjetaDelMatchEnJuego({ motor: m, titulo = 'Match', detalle, pie, alTocar, theme }: {
  motor: MotorDeTarjeta
  titulo?: string
  detalle?: string
  pie?: ReactNode
  alTocar: () => void
  theme: ScorerTheme
}) {
  const { delMatch, estado } = estadoDeLaTarjeta(m)
  const hoyo = m.currentHole
  // El ganador del hoyo anotado (motor, orden a/b de `delMatch`): su píldora dice «✓ Ganó».
  const ganador = ganadorDelHoyoConGolpes(m.matchResult, hoyo)
  const idGanador = ganador ? delMatch[ganador === 'a' ? 0 : 1]?.id : undefined
  return (
    <TarjetaDeMatch titulo={titulo} estado={estado} detalle={detalle} theme={theme} pie={pie} actualizando={m.repintando} vs={delMatch.length === 2}>
      {/* Equipo 1 (Junior) siempre arriba, como el tablero; el estado del match ya se calculó en el orden del motor. */}
      {enOrdenDelTablero(delMatch).map(j => {
        const dado = m.hoyoDadoDe(j.id)
        return (
          <FilaDeJugadorDelMatch
            key={j.id}
            jugador={j}
            golpes={m.scores[j.id]?.[hoyo]}
            par={m.par}
            golpesQueRecibe={m.strokesEnHoyo(j.id, hoyo)}
            noSeJuega={m.paso.noSeJuega(j.id)}
            faltaGolpe={m.paso.faltaGolpe(j.id)}
            hoyoDado={dado ? { ...dado, onTocar: () => { alTocar(); dado.onTocar() } } : undefined}
            ganoConGolpes={idGanador === j.id}
            onChange={(delta) => { alTocar(); m.anotar(j.id, delta) }}
            theme={theme}
            bloqueada={m.congelada}
          />
        )
      })}
    </TarjetaDeMatch>
  )
}
