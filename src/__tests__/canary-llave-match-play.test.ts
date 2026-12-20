/**
 * Canario: la migración de las llaves (20261220120000_llaves_match_play) y `src/golf/torneo/llave.ts` dicen lo mismo.
 * DECISIONES_DEL_CRUCE es la fuente única de `tournament_bracket_matches.decision`; `avanzar_llave` acepta todas menos
 * 'bye'; los topes de siembra, ronda y posición salen de JUGADORES_MAX_DE_LA_LLAVE. Si una cambia sin la otra, el
 * esquema acepta una fila que `llaveDesdeFilas` rechaza (o al revés) y la llave se rompe en pleno torneo.
 * La prueba SQL que ejecuta todo esto con roles reales: scripts/ci/pruebas-sql/llave-match-play.sql.
 */
import { describe, expect, it } from 'vitest'
import { DECISIONES_DEL_CRUCE, JUGADORES_MAX_DE_LA_LLAVE } from '@/golf/torneo/llave'
import { readMigration, stripSqlComments } from './helpers/migration-sql'

const sql = stripSqlComments(readMigration('20261220120000_llaves_match_play.sql'))
const literales = (lista: string) => [...lista.matchAll(/'([^']*)'/g)].map(m => m[1])

describe('canario: migración de las llaves ↔ src/golf/torneo/llave.ts', () => {
  it('el CHECK de decision lleva exactamente DECISIONES_DEL_CRUCE', () => {
    const check = sql.match(/decision\s+text\s+CHECK\s*\(\s*decision\s+IN\s*\(([^)]*)\)\s*\)/i)
    expect(check, 'no encontré el CHECK de decision').not.toBeNull()
    expect(literales(check![1])).toEqual([...DECISIONES_DEL_CRUCE])
  })

  it('avanzar_llave acepta todas las decisiones menos bye', () => {
    const lista = sql.match(/p_decision\s+NOT\s+IN\s*\(([^)]*)\)/i)
    expect(lista, 'no encontré la lista de avanzar_llave').not.toBeNull()
    expect(literales(lista![1])).toEqual(DECISIONES_DEL_CRUCE.filter(d => d !== 'bye'))
  })

  it('siembra, ronda y posición topan en JUGADORES_MAX_DE_LA_LLAVE', () => {
    const max = JUGADORES_MAX_DE_LA_LLAVE
    expect(sql).toMatch(new RegExp(String.raw`siembra_a\s+smallint\s+CHECK\s*\(\s*siembra_a\s+BETWEEN\s+1\s+AND\s+${max}\s*\)`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`siembra_b\s+smallint\s+CHECK\s*\(\s*siembra_b\s+BETWEEN\s+1\s+AND\s+${max}\s*\)`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`ronda\s+BETWEEN\s+1\s+AND\s+${Math.log2(max)}\b`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`posicion\s*<\s*\(\s*${max}\s*>>\s*ronda\s*\)`, 'i'))
  })
})
