/**
 * Canario: la migración de las llaves (20261220120000_llaves_match_play) y `src/golf/torneo/llave.ts` dicen lo mismo.
 * DECISIONES_DEL_CRUCE es la fuente única de `tournament_bracket_matches.decision`; `avanzar_llave` acepta todas menos
 * 'bye' y `adjudicar_con_la_tarjeta` exactamente las que dependen de la tarjeta (`decisionSobreLaTarjeta`) (el CHECK
 * y las funciones vigentes: los de la última migración que los define, hoy 20261223150000_llave_decision_comite); los topes de siembra, ronda y posición salen de JUGADORES_MAX_DE_LA_LLAVE.
 * Si una cambia sin la otra, el esquema acepta una fila que `llaveDesdeFilas` rechaza (o al revés) y la llave se rompe en pleno torneo.
 * La prueba SQL que ejecuta todo esto con roles reales: scripts/ci/pruebas-sql/llave-match-play.sql.
 */
import { describe, expect, it } from 'vitest'
import { DECISIONES_DEL_CRUCE, JUGADORES_MAX_DE_LA_LLAVE, decisionSobreLaTarjeta } from '@/golf/torneo/llave'
import { MODOS_DE_MATCH_PLAY_GUARDADOS } from '@/lib/draft/modos-de-match-play'
import { functionDefinition, migrationFiles, readMigration, stripSqlComments } from './helpers/migration-sql'

const sql = stripSqlComments(readMigration('20261220120000_llaves_match_play.sql'))
const migraciones = migrationFiles().sort().map((f) => stripSqlComments(readMigration(f)))
/** El SQL de la última migración donde aparece `patron` (la definición vigente). */
const ultimaQue = (patron: RegExp) => [...migraciones].reverse().find((m) => patron.test(m))
const literales = (lista: string) => [...lista.matchAll(/'([^']*)'/g)].map(m => m[1])

describe('canario: migración de las llaves ↔ src/golf/torneo/llave.ts', () => {
  it('el CHECK de decision lleva exactamente DECISIONES_DEL_CRUCE', () => {
    const patron = /decision(?:\s+text|_check)\s+CHECK\s*\(\s*decision\s+IN\s*\(([^)]*)\)\s*\)/i
    const check = ultimaQue(patron)?.match(patron)
    expect(check, 'no encontré el CHECK de decision').not.toBeNull()
    expect(literales(check![1])).toEqual([...DECISIONES_DEL_CRUCE])
  })

  it('avanzar_llave acepta todas las decisiones menos bye', () => {
    const avanzar = functionDefinition(ultimaQue(/function\s+public\.avanzar_llave\s*\(/i) ?? '', 'avanzar_llave')
    const lista = avanzar?.match(/p_decision\s+NOT\s+IN\s*\(([^)]*)\)/i)
    expect(lista, 'no encontré la lista de avanzar_llave').not.toBeNull()
    expect(literales(lista![1])).toEqual(DECISIONES_DEL_CRUCE.filter(d => d !== 'bye'))
  })

  it('adjudicar_con_la_tarjeta acepta exactamente las decisiones sobre la tarjeta (decisionSobreLaTarjeta)', () => {
    const adjudicar = functionDefinition(ultimaQue(/function\s+public\.adjudicar_con_la_tarjeta\s*\(/i) ?? '', 'adjudicar_con_la_tarjeta')
    const lista = adjudicar?.match(/p_decision\s+NOT\s+IN\s*\(([^)]*)\)/i)
    expect(lista, 'no encontré la lista de adjudicar_con_la_tarjeta').not.toBeNull()
    expect(literales(lista![1]).sort()).toEqual(DECISIONES_DEL_CRUCE.filter((d) => decisionSobreLaTarjeta(d)).sort())
  })

  it('siembra, ronda y posición topan en JUGADORES_MAX_DE_LA_LLAVE', () => {
    const max = JUGADORES_MAX_DE_LA_LLAVE
    expect(sql).toMatch(new RegExp(String.raw`siembra_a\s+smallint\s+CHECK\s*\(\s*siembra_a\s+BETWEEN\s+1\s+AND\s+${max}\s*\)`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`siembra_b\s+smallint\s+CHECK\s*\(\s*siembra_b\s+BETWEEN\s+1\s+AND\s+${max}\s*\)`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`ronda\s+BETWEEN\s+1\s+AND\s+${Math.log2(max)}\b`, 'i'))
    expect(sql).toMatch(new RegExp(String.raw`posicion\s*<\s*\(\s*${max}\s*>>\s*ronda\s*\)`, 'i'))
  })

  it('el CHECK de tournaments.bracket_mode lleva exactamente MODOS_DE_MATCH_PLAY_GUARDADOS', () => {
    const check = sql.match(/tournaments_bracket_mode_check\s+CHECK\s*\(\s*bracket_mode\s+IS\s+NULL\s+OR\s+bracket_mode\s+IN\s*\(([^)]*)\)/i)
    expect(check, 'no encontré tournaments_bracket_mode_check').not.toBeNull()
    expect(literales(check![1])).toEqual([...MODOS_DE_MATCH_PLAY_GUARDADOS])
  })
})
