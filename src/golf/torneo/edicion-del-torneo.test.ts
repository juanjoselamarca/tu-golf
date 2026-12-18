import { describe, it, expect } from 'vitest'
import {
  errorDeLaFechaDeInicio, errorDeLosNombresDeEquipos, explicacionDelHcpPct, formatosParaElegirAlEditar, hcpPctEditable,
  motivoDelHcpPctFijo, motivoDeLaModalidadFija, motivoDeLosEquiposFijos,
  motivoDelFormatoFijo,
} from './edicion-del-torneo'

const valores = (f: string) => formatosParaElegirAlEditar(f).map((o) => o.value)

describe('formatosParaElegirAlEditar — solo entre formatos de la misma estructura', () => {
  it('Stroke Play ↔ Stableford', () => {
    expect(valores('stroke_play')).toEqual(['stroke_play', 'stableford'])
    expect(valores('stableford')).toEqual(['stroke_play', 'stableford'])
  })
  it.each(['match_play', 'scramble', 'best_ball', 'foursome'])('%s: solo el suyo (no ofrece Stroke Play ni Stableford)', (f) => {
    expect(valores(f)).toEqual([f])
  })
  it('un formato fuera de FORMAT_META (personalizado, skins): ninguno', () => {
    expect(valores('personalizado')).toEqual([])
  })
})

describe('motivoDelFormatoFijo', () => {
  it('borrador individual sin golpes: se puede cambiar', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false)).toBeNull()
  })
  it('el estado y los golpes mandan primero', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', true)).toMatch(/comenzaron a scorear/)
    expect(motivoDelFormatoFijo('match_play', 'open', false)).toBe('Para cambiar el formato, vuelve el torneo a borrador.')
    expect(motivoDelFormatoFijo('scramble', 'in_progress', false)).toBe('El formato ya no se puede cambiar: el torneo empezó.')
  })
  it('copa y equipos en borrador: fijo, con el porqué', () => {
    expect(motivoDelFormatoFijo('match_play', 'draft', false)).toMatch(/^En match play el formato queda fijo/)
    expect(motivoDelFormatoFijo('scramble', 'draft', false)).toMatch(/^En un torneo por equipos el formato queda fijo/)
    expect(motivoDelFormatoFijo('personalizado', 'draft', false)).toBe('Este formato no se cambia desde aquí.')
  })
})

describe('motivoDeLaModalidadFija — se edita solo en borrador sin golpes (decisión de Juanjo 10-dic)', () => {
  it('borrador sin golpes (o sin estado): editable', () => {
    expect(motivoDeLaModalidadFija('draft', false)).toBeNull()
    expect(motivoDeLaModalidadFija(null, false)).toBeNull()
  })
  it('golpes anotados mandan, aunque sea borrador', () => {
    expect(motivoDeLaModalidadFija('draft', true)).toMatch(/golpes anotados/)
  })
  it('abierto: explica por qué y cómo volver; en juego o cerrado: ya no', () => {
    expect(motivoDeLaModalidadFija('open', false)).toMatch(/^Con la inscripción abierta queda fija.*vuelve el torneo a borrador\.$/)
    expect(motivoDeLaModalidadFija('in_progress', false)).toBe('Ya no se puede cambiar: el torneo empezó.')
    expect(motivoDeLaModalidadFija('closed', false)).toBe('Ya no se puede cambiar: el torneo empezó.')
  })
})

describe('motivoDeLosEquiposFijos — motivo propio (no repite el de la modalidad)', () => {
  it('borrador sin golpes: se pueden renombrar', () => expect(motivoDeLosEquiposFijos('draft', false)).toBeNull())
  it('abierto: habla de los equipos, no de «cambiarla»', () => {
    const m = motivoDeLosEquiposFijos('open', false)!
    expect(m).toMatch(/equipos/)
    expect(m).not.toBe(motivoDeLaModalidadFija('open', false))
  })
  it('con golpes o en juego: fijos', () => {
    expect(motivoDeLosEquiposFijos('draft', true)).toMatch(/golpes/)
    expect(motivoDeLosEquiposFijos('in_progress', false)).toMatch(/empezó/)
  })
})

describe('errorDeLaFechaDeInicio / errorDeLosNombresDeEquipos (pantalla y servidor)', () => {
  const dos = { total_rounds: 2, fecha_ronda_2: '2026-12-12', date_end: '2026-12-13' }
  it('una ronda: cualquier fecha', () => expect(errorDeLaFechaDeInicio('2027-01-01', { ...dos, total_rounds: 1 })).toBeNull())
  it('hasta el día de la ronda 2', () => {
    expect(errorDeLaFechaDeInicio('2026-12-12', dos)).toBeNull()
    expect(errorDeLaFechaDeInicio('2026-12-13', dos)).toMatch(/ronda 2/)
  })
  it('sin fecha de la ronda 2: contra la última', () => {
    expect(errorDeLaFechaDeInicio('2026-12-14', { ...dos, fecha_ronda_2: null })).toMatch(/última ronda/)
  })
  it('nombres vacíos o repetidos', () => {
    expect(errorDeLosNombresDeEquipos(['A', ' '])).toMatch(/necesita un nombre/)
    expect(errorDeLosNombresDeEquipos(['Leones', 'LEONES '])).toMatch(/llamarse igual/)
    expect(errorDeLosNombresDeEquipos(['Leones', 'Tigres'])).toBeNull()
  })
})

describe('hcpPctEditable — el % se cambia mientras el torneo no empieza (PR 2b)', () => {
  it('borrador e inscripción abierta sin golpes: se puede', () => {
    expect(hcpPctEditable('draft', false)).toBe(true)
    expect(hcpPctEditable('open', false)).toBe(true)
    expect(motivoDelHcpPctFijo('open', false)).toBeNull()
  })
  it('en juego, cerrado o publicado: no (las tarjetas ya heredaron el %)', () => {
    for (const s of ['in_progress', 'closed', 'published']) {
      expect(hcpPctEditable(s, false)).toBe(false)
      expect(motivoDelHcpPctFijo(s, false)).toBe('Ya no se puede cambiar: el torneo empezó.')
    }
  })
  it('con golpes anotados no, aunque el estado diga borrador; sin estado no se asume que se puede', () => {
    expect(hcpPctEditable('draft', true)).toBe(false)
    expect(motivoDelHcpPctFijo('draft', true)).toMatch(/golpes anotados/)
    expect(hcpPctEditable(null, false)).toBe(false)
  })
})

describe('explicacionDelHcpPct — la misma en crear y editar', () => {
  it('best ball habla de la mejor bola; el resto, de match play', () => {
    expect(explicacionDelHcpPct('best_ball')).toMatch(/mejor bola neta/)
    expect(explicacionDelHcpPct('stroke_play')).toMatch(/En Match Play los golpes/)
  })
})
