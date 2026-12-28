// Una consulta que no trae `tournaments.desempate` deja `undefined`, y `desempateDelTorneo` lo lee como «desempatar»: un
// torneo que quedó en empate mostraría un ganador sin avisar. TypeScript no lo ve (las lecturas castean la fila).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('las consultas que arman un tablero traen todo el torneo, y con él su desempate', () => {
  it.each([
    ['en-vivo.ts', 'TORNEO_EN_VIVO_SELECT'],
    ['leaderboard.ts', 'TOURNAMENT_SELECT'],
    ['scoring.ts', 'SCORING_TOURNAMENT_SELECT'],
  ])('%s · %s', (archivo, constante) => {
    const fuente = readFileSync(join(process.cwd(), 'src/lib/data/tournaments', archivo), 'utf8')
    expect(fuente).toMatch(new RegExp(`const ${constante} =\\s*['\`]\\*, `))
    expect(fuente).toContain(`.select(${constante})`)
  })
})
