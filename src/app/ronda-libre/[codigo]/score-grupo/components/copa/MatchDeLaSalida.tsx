'use client'

import type { ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { ladoDelInscrito } from '@/lib/data/tournaments/tarjetas-que-anoto'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import { BotonSeRetiro, FilaDelRetirado } from '../RetiroEnLaTarjeta'
import { TarjetaDeMatch } from './TarjetaDeMatch'
import { FilaDeJugadorDelMatch } from './FilaDeJugadorDelMatch'
import { enOrdenDelTablero, estadoDelMatchEnElScorer, ganadorDelHoyoConGolpes, type JugadorDelMatchEnElScorer } from './estado-del-match'

/**
 * Cómo se llama el match en su tarjeta y en su botón: «Match 3» si el grupo trae número; si no, el nombre del grupo
 * («Capitanes»), nunca la posición en la salida (el Leaderboard de la copa lo llama igual). Sin grupo: «Match».
 * El botón: «Finalizar match 3», o «Finalizar match» si el grupo no trae número.
 */
export function tituloDelMatch(grupo: string | null | undefined): { titulo: string; finalizar: string } {
  const nombre = grupo?.trim()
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

/** El retirado de un torneo lleva su fila de retiro, sin golpes ni puntos de ventaja. */
function sinFilaDeGolpes(m: MotorDeTarjeta, jugadorId: string): boolean {
  return m.retiro.deTorneo && m.retiro.retiradoEn(jugadorId, m.currentHole) != null
}

/**
 * Alguna fila del match en pantalla lleva el punto dorado en el hoyo actual: el mismo cálculo que la fila
 * (`strokesEnHoyo` de los jugadores del match que no se retiraron). Solo así va la leyenda del punto (UX LB P1-2).
 */
export function algunoRecibeGolpeEnElHoyo(m: MotorDeTarjeta): boolean {
  return estadoDeLaTarjeta(m).delMatch.some(j => !sinFilaDeGolpes(m, j.id) && m.strokesEnHoyo(j.id, m.currentHole) > 0)
}

/**
 * Qué hace cada cosa, mientras el match no tiene ningún hoyo anotado (simulación LB 9-dic: «¿pongo los golpes o toco
 * Gana el hoyo?»). Va al pie de la tarjeta: al desaparecer en el hoyo 2 no mueve los − / + de ese hoyo.
 */
export const AYUDA_GANA_EL_HOYO = 'Anota los golpes de cada uno. «Gana el hoyo» es solo si el otro levantó la bola.'

/**
 * La tarjeta de un match que se está anotando: cómo va (color del lado, o gris sin lados), los dos jugadores con − / +,
 * sus golpes de ventaja, el hoyo dado y el retiro. La usan la salida de la copa (un match por tarjeta) y el scorer de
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
  // El ganador del hoyo anotado (motor, orden a/b de `delMatch`): su píldora dice «✓ Ganó el hoyo».
  const ganador = ganadorDelHoyoConGolpes(m.matchResult, hoyo)
  const idGanador = ganador ? delMatch[ganador === 'a' ? 0 : 1]?.id : undefined
  const conAyuda = m.maxThru === 0 && delMatch.some(j => m.hoyoDadoDe(j.id))
  const pieConAyuda = conAyuda ? (
    <>
      <p data-testid="ayuda-gana-el-hoyo" style={{ margin: '4px 0 8px', fontSize: '13px', lineHeight: 1.35, color: theme.textMuted }}>{AYUDA_GANA_EL_HOYO}</p>
      {pie}
    </>
  ) : pie
  return (
    <TarjetaDeMatch titulo={titulo} estado={estado} detalle={detalle} theme={theme} pie={pieConAyuda} actualizando={m.repintando}>
      {/* Equipo 1 (Junior) siempre arriba, como el tablero; el estado del match ya se calculó en el orden del motor. */}
      {enOrdenDelTablero(delMatch).map(j => {
        const desde = m.retiro.retiradoEn(j.id, hoyo)
        if (desde != null && sinFilaDeGolpes(m, j.id)) {
          return (
            <FilaDelRetirado key={j.id} nombre={j.nombre} desde={desde} deTorneo descalificado={m.retiro.descalificado(j.id)}
              onDeshacer={() => m.retiro.deshacer(j.id)} ocupado={m.retiro.enCurso || m.cerrando} />
          )
        }
        const dado = m.hoyoDadoDe(j.id)
        return (
          <FilaDeJugadorDelMatch
            key={j.id}
            jugador={j}
            golpes={m.scores[j.id]?.[hoyo]}
            par={m.par}
            golpesQueRecibe={m.strokesEnHoyo(j.id, hoyo)}
            sinValorPorDefecto={m.paso.sinValorPorDefecto}
            noSeJuega={m.paso.noSeJuega(j.id)}
            faltaGolpe={m.paso.faltaGolpe(j.id)}
            pending={m.pendingScoreConfirm?.jugadorId === j.id && m.pendingScoreConfirm?.hole === hoyo}
            hoyoDado={dado ? { ...dado, onTocar: () => { alTocar(); dado.onTocar() } } : undefined}
            ganoConGolpes={idGanador === j.id}
            onChange={(delta) => { alTocar(); m.anotar(j.id, delta) }}
            theme={theme}
            bloqueada={m.congelada}
            accion={m.retiro.deTorneo && !m.cerrando && !m.congelada && m.retiro.ofrece(j.id) ? (
              <BotonSeRetiro etiqueta="Se retiró" nombre={j.nombre} disabled={m.retiro.enCurso}
                onClick={() => { alTocar(); m.retiro.pedir(j.id) }} />
            ) : undefined}
          />
        )
      })}
    </TarjetaDeMatch>
  )
}
