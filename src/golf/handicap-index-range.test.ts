import { describe, it, expect } from 'vitest'
import {
  sinMarcaDeVacio,
  parsearHandicap as parsearParaMarca,
  tieneUnDecimalComoMaximo,
  presentacionHandicapInscrito,
  leerCampoHandicap,
  campoHandicapEnviable,
  avisoCampoHandicap,
  campoHandicapSePuedeEnviar,
  campoIndiceGuardable,
  mensajeIndiceQueBloquea,
  textoCampoHandicap,
  HANDICAP_INDEX_MAX,
  formatearIndice,
  HANDICAP_INDEX_MIN,
  MENSAJE_INDICE_FUERA_DE_RANGO,
  RANGO_INDICE,
  courseDataDeInscripcion,
  esHandicapDeInscripcionValido,
  esIndiceDeHandicapValido,
  formatearHandicap,
  mensajeHandicapFueraDeRango,
  parsearHandicap,
  rangoDeHandicapDeInscripcion,
  alternarPlus, esTextoPlus,
} from './handicap-index-range'
import { resolverCourseHandicap } from './core/course-handicap'

describe('esIndiceDeHandicapValido', () => {
  it('acepta índices reales, incluido 0, plus y los bordes', () => {
    for (const v of [0, 18.5, 36, -2, HANDICAP_INDEX_MIN, HANDICAP_INDEX_MAX]) {
      expect(esIndiceDeHandicapValido(v)).toBe(true)
    }
  })

  it('rechaza el typo sin coma decimal ("185" por 18.5) y valores fuera de WHS', () => {
    for (const v of [185, 54.1, 99, -10.1, -59]) {
      expect(esIndiceDeHandicapValido(v)).toBe(false)
    }
  })

  it('rechaza lo que no es un número finito', () => {
    for (const v of [NaN, Infinity, -Infinity, '18', null, undefined, {}]) {
      expect(esIndiceDeHandicapValido(v)).toBe(false)
    }
  })

  it('el mensaje muestra el plus con signo + y el máximo WHS', () => {
    expect(MENSAJE_INDICE_FUERA_DE_RANGO).toContain('+10')
    expect(MENSAJE_INDICE_FUERA_DE_RANGO).toContain('54')
  })
})

// Revisión del PR #720: la columna guarda un COURSE HANDICAP en los torneos
// raw/legacy (`players/route.ts` lo pre-convierte), y ese número pasa de 54
// legítimamente. El rango no se inventa: es la imagen del rango de índice por
// la MISMA fórmula que usa el write-path.
describe('rangoDeHandicapDeInscripcion', () => {
  const cancha = { slope: 130, courseRating: 73.5, par: 72 }

  it('WHS: la columna guarda el índice → rango de índice', () => {
    expect(rangoDeHandicapDeInscripcion('whs', cancha)).toBe(RANGO_INDICE)
  })

  it('raw: la imagen del rango de índice por resolverCourseHandicap con la cancha', () => {
    const r = rangoDeHandicapDeInscripcion('raw', cancha)
    expect(r.guarda).toBe('course_handicap')
    expect(r.min).toBe(resolverCourseHandicap(HANDICAP_INDEX_MIN, cancha))
    expect(r.max).toBe(resolverCourseHandicap(HANDICAP_INDEX_MAX, cancha))
    // 54 × 130/113 + 1,5 = 63,6 → 64: un índice 54 en esta cancha ES un course handicap 64.
    expect(r.max).toBe(64)
    expect(r.max).toBeGreaterThan(HANDICAP_INDEX_MAX)
  })

  it('raw sin cancha creíble: la fórmula devuelve el índice → mismo rango que el de índice', () => {
    const r = rangoDeHandicapDeInscripcion('raw', null)
    expect(r.min).toBe(HANDICAP_INDEX_MIN)
    expect(r.max).toBe(HANDICAP_INDEX_MAX)
    expect(r.guarda).toBe('course_handicap')
  })

  it('raw en cancha fácil: el rango no deja afuera el índice que la columna guarda a los invitados', () => {
    const facil = { slope: 105, courseRating: 69, par: 72 }
    // −10 → −12 y 54 → 47 por la fórmula; la unión con el rango de índice cubre ambos.
    const r = rangoDeHandicapDeInscripcion('raw', facil)
    expect(r.min).toBe(-12)
    expect(r.max).toBe(HANDICAP_INDEX_MAX)
    expect(esHandicapDeInscripcionValido(50, r)).toBe(true)
  })

  it('modo nulo o desconocido se trata como raw (igual que el leaderboard)', () => {
    expect(rangoDeHandicapDeInscripcion(null, cancha).max).toBe(64)
    expect(rangoDeHandicapDeInscripcion('legacy', cancha).max).toBe(64)
  })

  it('el predicado y el mensaje siguen al rango, no a una constante', () => {
    const raw = rangoDeHandicapDeInscripcion('raw', cancha)
    expect(esHandicapDeInscripcionValido(60, raw)).toBe(true)
    expect(esHandicapDeInscripcionValido(60, RANGO_INDICE)).toBe(false)
    expect(esHandicapDeInscripcionValido(65, raw)).toBe(false)
    expect(mensajeHandicapFueraDeRango(RANGO_INDICE)).toBe(MENSAJE_INDICE_FUERA_DE_RANGO)
    expect(mensajeHandicapFueraDeRango(raw)).toContain('handicap de cancha')
    expect(mensajeHandicapFueraDeRango(raw)).toContain('64')
    expect(mensajeHandicapFueraDeRango(raw)).toContain('+10')
  })
})

// Revisión del PR #720: un plus 2 se mostraba "-2" (el crudo de la base) y el
// mensaje pedía "+10" en un input que no acepta el "+". Una sola notación.
describe('formatearHandicap', () => {
  it('los plus van con signo +, nunca en negativo', () => {
    expect(formatearHandicap(-2)).toBe('+2')
    expect(formatearHandicap(-2.4)).toBe('+2.4')
    expect(formatearHandicap(-10)).toBe('+10')
  })

  it('los demás se muestran como vienen', () => {
    expect(formatearHandicap(0)).toBe('0')
    expect(formatearHandicap(12.4)).toBe('12.4')
    expect(formatearHandicap(54)).toBe('54')
    expect(formatearHandicap('18.5')).toBe('18.5')
  })

  it('sin dato → "--"', () => {
    for (const v of [null, undefined, '', NaN, 'abc']) {
      expect(formatearHandicap(v as never)).toBe('--')
    }
  })
})

describe('parsearHandicap', () => {
  it('acepta el plus con signo (+2 → −2) y el negativo con que lo guarda la app', () => {
    expect(parsearHandicap('+2')).toBe(-2)
    expect(parsearHandicap('+2.4')).toBe(-2.4)
    expect(parsearHandicap('-2')).toBe(-2)
    expect(parsearHandicap(' +10 ')).toBe(-10)
  })

  it('acepta la coma decimal chilena', () => {
    expect(parsearHandicap('18,5')).toBe(18.5)
    expect(parsearHandicap('12.4')).toBe(12.4)
    expect(parsearHandicap('12.')).toBe(12)
    expect(parsearHandicap('.5')).toBe(0.5)
  })

  it('+0 y -0 son 0, no −0', () => {
    expect(Object.is(parsearHandicap('+0'), 0)).toBe(true)
    expect(Object.is(parsearHandicap('-0'), 0)).toBe(true)
  })

  it('lo que no es un número es NaN (el caller muestra el mensaje)', () => {
    for (const t of ['', '   ', 'abc', '1e3', '+-2', '2+', '18.5.1', '1,2,3']) {
      expect(Number.isNaN(parsearHandicap(t))).toBe(true)
    }
  })

  it('ida y vuelta: lo que se muestra se puede volver a tipear', () => {
    for (const v of [-2, -2.4, 0, 12.4, 54]) {
      expect(parsearHandicap(formatearHandicap(v))).toBe(v)
    }
  })
})

describe('courseDataDeInscripcion', () => {
  it('arma la cancha del motor desde las columnas de courses, con par 72 si falta', () => {
    expect(courseDataDeInscripcion({ slope_rating: 130, course_rating: 73.5, par_total: 71 })).toEqual({ slope: 130, courseRating: 73.5, par: 71 })
    expect(courseDataDeInscripcion({ slope_rating: 130, course_rating: 73.5, par_total: null })?.par).toBe(72)
  })

  it('sin slope o sin course rating no hay cancha creíble', () => {
    expect(courseDataDeInscripcion({ slope_rating: null, course_rating: 73.5, par_total: 72 })).toBeNull()
    expect(courseDataDeInscripcion({ slope_rating: 130, course_rating: null, par_total: 72 })).toBeNull()
    expect(courseDataDeInscripcion(null)).toBeNull()
  })
})

describe('formatearIndice', () => {
  it('un decimal fijo y los plus con "+"', () => {
    expect(formatearIndice(18)).toBe('18.0')
    expect(formatearIndice(17.24)).toBe('17.2')
    expect(formatearIndice(0)).toBe('0.0')
    expect(formatearIndice(-1)).toBe('+1.0')
  })
})

describe('formatearIndice — plus que redondea a cero', () => {
  it('−0.04 y −0.0 se muestran "0.0", no "+0.0"', () => {
    expect(formatearIndice(-0.04)).toBe('0.0')
    expect(formatearIndice(-0)).toBe('0.0')
    expect(formatearIndice(-0.05)).toBe('+0.1')
    expect(formatearIndice(-1)).toBe('+1.0')
  })
})


describe('leerCampoHandicap — estado del campo mientras se tipea', () => {
  it.each([
    ['', 'vacio', null], ['  ', 'vacio', null],
    ['+', 'incompleto', null], ['-', 'incompleto', null], ['.', 'incompleto', null], ['+,', 'incompleto', null],
    ['abc', 'invalido', null], ['1a', 'invalido', null], ['++2', 'invalido', null],
    ['+1.5', 'ok', -1.5], ['18,5', 'ok', 18.5], ['-2', 'ok', -2], ['12.', 'ok', 12], ['0', 'ok', 0],
  ])('%j → %s (%s)', (texto, estado, valor) => {
    expect(leerCampoHandicap(texto)).toEqual({ estado, valor })
  })
})

describe('textoCampoHandicap — precarga del campo', () => {
  it('un plus guardado (−2) se precarga "+2"; null → vacío', () => {
    expect(textoCampoHandicap(-2)).toBe('+2')
    expect(textoCampoHandicap(12.3)).toBe('12.3')
    expect(textoCampoHandicap(null)).toBe('')
    expect(textoCampoHandicap(undefined)).toBe('')
  })

  it.each([NaN, Infinity, -Infinity])('un valor no finito (%s) da el campo vacío, no "NaN"', v => {
    expect(textoCampoHandicap(v)).toBe('')
  })
})

describe('campoHandicapEnviable — vacío o número, sin mirar el rango', () => {
  it.each([
    ['', true], ['  ', true], ['+2', true], ['18,5', true], ['60', true],
    ['+', false], ['-', false], ['.', false], [',', false], ['abc', false], ['1O', false],
  ])('%j → %s', (texto, enviable) => {
    expect(campoHandicapEnviable(texto)).toBe(enviable)
  })
})

describe('avisoCampoHandicap / campoIndiceGuardable — campo de índice WHS (opcional)', () => {
  const REGLA = { opcional: true, rango: 'indice' as const }
  it.each([
    ['', null, true], ['+', null, false], ['abc', 'Escribe un número (12.4, o +2 si es plus) o déjalo vacío.', false],
    ['+2', null, true], ['18,5', null, true], ['54', null, true], ['60', 'rango', false], ['+11', 'rango', false],
  ])('%j → aviso %s, guardable %s', (texto, aviso, guardable) => {
    const a = avisoCampoHandicap(texto, REGLA)
    if (aviso === 'rango') expect(a).toMatch(/^Revisa el índice de handicap/)
    else expect(a).toBe(aviso)
    expect(campoIndiceGuardable(texto)).toBe(guardable)
    expect(campoHandicapSePuedeEnviar(texto, REGLA)).toBe(guardable)
  })

  it('obligatorio: sin "o déjalo vacío"; sin rango: "60" no avisa y se envía', () => {
    expect(avisoCampoHandicap('abc', { opcional: false, rango: 'indice' })).toBe('Escribe un número (12.4, o +2 si es plus).')
    expect(avisoCampoHandicap('60', { opcional: true, rango: null })).toBeNull()
    expect(campoHandicapSePuedeEnviar('60', { opcional: true, rango: null })).toBe(true)
    expect(campoHandicapSePuedeEnviar('+', { opcional: true, rango: null })).toBe(false)
  })

  it('un campo obligatorio vacío no se puede enviar; uno opcional vacío sí', () => {
    expect(campoHandicapSePuedeEnviar('', { opcional: false, rango: 'indice' })).toBe(false)
    expect(campoHandicapSePuedeEnviar('  ', { opcional: false, rango: null })).toBe(false)
    expect(campoHandicapSePuedeEnviar('', { opcional: true, rango: 'indice' })).toBe(true)
    expect(campoHandicapSePuedeEnviar('12', { opcional: false, rango: 'indice' })).toBe(true)
  })
})

describe('mensajeIndiceQueBloquea — aviso bajo "Revisar" en ronda libre', () => {
  it('nombra al creador como "tu índice" y a un rival por su nombre', () => {
    expect(mensajeIndiceQueBloquea(null)).toBe('Revisa tu índice: escribe un número (12.4, o +2 si es plus) o déjalo vacío.')
    expect(mensajeIndiceQueBloquea('Pedro')).toBe('Revisa el índice de Pedro: escribe un número (12.4, o +2 si es plus) o déjalo vacío.')
  })
})

describe('presentacionHandicapInscrito', () => {
  it('WHS: rótulo Índice y un decimal fijo, plus con "+"', () => {
    const p = presentacionHandicapInscrito('whs')
    expect(p.rotulo).toBe('Índice')
    expect(p.formatear(8.5)).toBe('8.5')
    expect(p.formatear(18)).toBe('18.0')
    expect(p.formatear(-2)).toBe('+2.0')
  })

  it('fuera de WHS (o sin modo): rótulo HCP y el número tal cual', () => {
    for (const modo of ['raw', null, undefined]) {
      const p = presentacionHandicapInscrito(modo)
      expect(p.rotulo).toBe('HCP')
      expect(p.formatear(9)).toBe('9')
      expect(p.formatear(-2)).toBe('+2')
    }
  })
})

describe('tieneUnDecimalComoMaximo (la columna es numeric(4,1))', () => {
  it.each([12, 12.4, -2, -2.5, 0, 54, 0.1, 36.3])('%s → sí', (v) => expect(tieneUnDecimalComoMaximo(v)).toBe(true))
  it.each([12.45, -2.25, 0.05, NaN, Infinity])('%s → no', (v) => expect(tieneUnDecimalComoMaximo(v)).toBe(false))
})

// Ensayo LB Open (7-dic): editar el índice de alguien con «--» y escribir «12.0» dio «Índice inválido».
describe('sinMarcaDeVacio (solo la entrada; leer sigue siendo parsearHandicap)', () => {
  it('la marca sola (o el «—» del iPhone) es vacío', () => {
    expect(sinMarcaDeVacio('--')).toBe('')
    expect(sinMarcaDeVacio(' -- ')).toBe('')
    expect(sinMarcaDeVacio('—')).toBe('')
  })

  it.each(['12.0', '12,0', ' 12 ', '+2', '-2'])('%j no cambia', (texto) => expect(sinMarcaDeVacio(texto)).toBe(texto))

  // Quitar la marca o los espacios podía perder un plus («--2» → 2) o leer 25 («2 5»): siguen inválidos.
  it.each(['--2', '—2', '2 5', '--12.0'])('%j sigue inválido', (texto) => {
    expect(parsearParaMarca(sinMarcaDeVacio(texto))).toBeNaN()
  })
})

describe('el rango del índice en SQL es el mismo que en TypeScript (#777)', () => {
  it('indice_de_metadata usa HANDICAP_INDEX_MIN..HANDICAP_INDEX_MAX', async () => {
    const { readFileSync } = await import('node:fs')
    const sql = readFileSync('supabase/migrations/20261222150000_indice_del_registro.sql', 'utf8')
    const m = sql.match(/BETWEEN\s+(-?\d+)\s+AND\s+(-?\d+)/)
    expect(m && [Number(m[1]), Number(m[2])]).toEqual([HANDICAP_INDEX_MIN, HANDICAP_INDEX_MAX])
  })
})

describe('alternarPlus', () => {
  it('pone el «+» y lo quita, también si el plus se escribió con «-»', () => {
    expect(alternarPlus('2.1')).toBe('+2.1')
    expect(alternarPlus('+2.1')).toBe('2.1')
    expect(alternarPlus('-2')).toBe('2')
    expect(alternarPlus('')).toBe('+')
    expect(alternarPlus('+')).toBe('')
  })
  it('lo que arma se lee como plus', () => {
    expect(leerCampoHandicap(alternarPlus('2.1')).valor).toBe(-2.1)
    expect([esTextoPlus('+2'), esTextoPlus('-2'), esTextoPlus('2'), esTextoPlus('')]).toEqual([true, true, false, false])
  })
})
