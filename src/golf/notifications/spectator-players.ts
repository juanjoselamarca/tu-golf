// src/golf/notifications/spectator-players.ts
//
// Jugadores del aviso del espectador en el CLIENTE (marcador abierto, botón
// "Seguir"), con la MISMA fuente que el servidor (loadRoundForPush): una fila
// por jugador, desde el leaderboard. Bola compartida (scramble / foursome): sin
// filas, cada equipo se avisa aparte y solo desde el servidor (`showSpectatorNotification`).
//
// Puro.

import { isSharedBallFormat } from '@/golf/formats'
import type { SpectatorPlayer } from './spectator'

/**
 * Lo que el aviso necesita de una fila del leaderboard individual. El vs-par del
 * aviso es siempre BRUTO: el servidor (calcularScoreRonda) lo es, y los dos
 * avisos comparten el tag, así que un marcador en neto que mandara `vsPar`
 * (neto) alternaría líder y cifras con cada push.
 */
export interface SpectatorLeaderboardRow {
  nombre: string
  vsParGross: number
  holesPlayed: number
}

export interface SpectatorPlayersInput {
  formato: string
  totalHoles: number
  leaderboard: SpectatorLeaderboardRow[]
}

export function buildSpectatorPlayers({ formato, totalHoles, leaderboard }: SpectatorPlayersInput): SpectatorPlayer[] {
  if (isSharedBallFormat(formato)) return []
  return leaderboard.map(j => ({ nombre: j.nombre, vsPar: j.vsParGross, holesCompleted: j.holesPlayed, totalHoles }))
}
