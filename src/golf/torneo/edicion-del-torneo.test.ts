import { describe, it, expect } from 'vitest'
import {
  errorDeLaFechaDeInicio, errorDeLosNombresDeEquipos, explicacionDelHcpPct, formatosParaElegirAlEditar, hayTarjetasArmadas, hcpPctEditable,
  MOTIVO_FIJO_POR_TARJETAS, MOTIVO_TARJETAS_SIN_LEER, motivoDeLaCanchaFija, motivoDeLaModalidadFija, motivoDeLasTarjetasArmadas,
  motivoDeLosEquiposFijos, motivoDeLosHoyosFijos,
  motivoDelFormatoFijo, MOTIVO_FORMATO_FIJO_POR_LLAVE,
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
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false, [])).toBeNull()
  })
  it('el estado y los golpes mandan primero', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', true, [])).toMatch(/comenzaron a scorear/)
    expect(motivoDelFormatoFijo('match_play', 'open', false, [])).toBe('Para cambiar el formato, vuelve el torneo a borrador.')
    expect(motivoDelFormatoFijo('scramble', 'in_progress', false, [])).toBe('El formato ya no se puede cambiar: el torneo empezó.')
  })
  it('con llave: fijo en match play, con el porqué (golpes y estado mandan antes)', () => {
    expect(motivoDelFormatoFijo('match_play', 'draft', false, [], true)).toBe(MOTIVO_FORMATO_FIJO_POR_LLAVE)
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false, [], true)).toBe(MOTIVO_FORMATO_FIJO_POR_LLAVE)
    expect(motivoDelFormatoFijo('match_play', 'open', false, [], true)).toBe('Para cambiar el formato, vuelve el torneo a borrador.')
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false, [], false)).toBeNull()
  })
  it('copa y equipos en borrador: fijo, con el porqué', () => {
    expect(motivoDelFormatoFijo('match_play', 'draft', false, [])).toMatch(/^En match play el formato queda fijo/)
    expect(motivoDelFormatoFijo('scramble', 'draft', false, [])).toMatch(/^En un torneo por equipos el formato queda fijo/)
    expect(motivoDelFormatoFijo('personalizado', 'draft', false, [])).toBe('Este formato no se cambia desde aquí.')
  })
})

describe('motivoDeLaModalidadFija — se edita solo en borrador sin golpes (decisión de Juanjo 10-dic)', () => {
  it('borrador sin golpes (o sin estado): editable', () => {
    expect(motivoDeLaModalidadFija('draft', false, [])).toBeNull()
    expect(motivoDeLaModalidadFija(null, false, [])).toBeNull()
  })
  it('golpes anotados mandan, aunque sea borrador', () => {
    expect(motivoDeLaModalidadFija('draft', true, [])).toMatch(/golpes anotados/)
  })
  it('abierto: explica por qué y cómo volver; en juego o cerrado: ya no', () => {
    expect(motivoDeLaModalidadFija('open', false, [])).toMatch(/^Con la inscripción abierta queda fija.*vuelve el torneo a borrador\.$/)
    expect(motivoDeLaModalidadFija('in_progress', false, [])).toBe('Ya no se puede cambiar: el torneo empezó.')
    expect(motivoDeLaModalidadFija('closed', false, [])).toBe('Ya no se puede cambiar: el torneo empezó.')
  })
})

describe('motivoDeLosEquiposFijos — motivo propio (no repite el de la modalidad)', () => {
  it('borrador sin golpes: se pueden renombrar', () => expect(motivoDeLosEquiposFijos('draft', false, [])).toBeNull())
  it('abierto: habla de los equipos, no de «cambiarla»', () => {
    const m = motivoDeLosEquiposFijos('open', false, [])!
    expect(m).toMatch(/equipos/)
    expect(m).not.toBe(motivoDeLaModalidadFija('open', false, []))
  })
  it('con golpes o en juego: fijos', () => {
    expect(motivoDeLosEquiposFijos('draft', true, [])).toMatch(/golpes/)
    expect(motivoDeLosEquiposFijos('in_progress', false, [])).toMatch(/empezó/)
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

describe('hcpPctEditable — el % se cambia mientras los grupos no son fijos (PR 2b)', () => {
  const sinTarjetas = [{ ronda_libre_id: null }, { ronda_libre_id: null }]
  it('borrador e inscripción abierta, sin golpes ni tarjetas armadas: se puede', () => {
    expect(hcpPctEditable('draft', false, sinTarjetas)).toBe(true)
    expect(hcpPctEditable('open', false, [])).toBe(true)
  })
  it('en juego, cerrado o publicado: no (las tarjetas ya heredaron el %)', () => {
    for (const s of ['in_progress', 'closed', 'published']) {
      expect(hcpPctEditable(s, false, sinTarjetas)).toBe(false)
    }
  })
  it('un inicio abortado dejó una tarjeta armada con el torneo en borrador: no (serían dos netos)', () => {
    expect(hcpPctEditable('draft', false, [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }])).toBe(false)
    expect(hcpPctEditable('open', false, [{ ronda_libre_id: 'r1' }])).toBe(false)
  })
  it('sin saber si hay tarjetas (lectura falló), o con golpes, o sin estado: no', () => {
    expect(hcpPctEditable('draft', false, null)).toBe(false)
    expect(hcpPctEditable('draft', true, sinTarjetas)).toBe(false)
    expect(hcpPctEditable(null, false, sinTarjetas)).toBe(false)
  })
})

describe('tarjetas armadas por un inicio que falló a medias: todo lo que heredan queda fijo (Fable v2)', () => {
  const armada = [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }]
  it('hayTarjetasArmadas: una basta; lectura fallida cuenta como que sí', () => {
    expect(hayTarjetasArmadas([])).toBe(false)
    expect(hayTarjetasArmadas([{ ronda_libre_id: null }])).toBe(false)
    expect(hayTarjetasArmadas(armada)).toBe(true)
    expect(hayTarjetasArmadas(null)).toBe(true)
  })
  it('el motivo va solo con el torneo sin empezar y sin golpes (ahí lo demás ya explica)', () => {
    expect(motivoDeLasTarjetasArmadas('draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLasTarjetasArmadas('open', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLasTarjetasArmadas('draft', false, null)).toBe(MOTIVO_TARJETAS_SIN_LEER)
    expect(motivoDeLasTarjetasArmadas('draft', false, [])).toBeNull()
    expect(motivoDeLasTarjetasArmadas('in_progress', false, armada)).toBeNull()
    expect(motivoDeLasTarjetasArmadas('draft', true, armada)).toBeNull()
  })
  it('vuelto a borrador con tarjetas (revertToDraft no las borra): formato, modalidad, equipos, cancha y hoyos dan el mismo motivo', () => {
    expect(motivoDelFormatoFijo('stroke_play', 'draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLaModalidadFija('draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLosEquiposFijos('draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLaCanchaFija('draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
    expect(motivoDeLosHoyosFijos('draft', false, armada)).toBe(MOTIVO_FIJO_POR_TARJETAS)
  })
  it('la cancha ya no dice «empezó» en falso: golpes, tarjetas o empezado', () => {
    expect(motivoDeLaCanchaFija('draft', true, [])).toMatch(/golpes anotados/)
    expect(motivoDeLaCanchaFija('in_progress', false, armada)).toMatch(/el torneo empezó/)
  })
  it('hoyos: golpes, abierto o empezado', () => {
    expect(motivoDeLosHoyosFijos('draft', true, [])).toMatch(/comenzaron a scorear/)
    expect(motivoDeLosHoyosFijos('open', false, [])).toBe('Para cambiar los hoyos, vuelve el torneo a borrador.')
    expect(motivoDeLosHoyosFijos('in_progress', false, [])).toMatch(/el torneo empezó/)
  })
})

describe('explicacionDelHcpPct — la misma en crear y editar', () => {
  it('best ball habla de la mejor bola, con tilde en hándicap', () => {
    expect(explicacionDelHcpPct('best_ball')).toMatch(/mejor bola neta/)
    expect(explicacionDelHcpPct('best_ball')).toMatch(/hándicap de cancha/)
  })
  it('la nota de Match Play solo en formatos de match play', () => {
    expect(explicacionDelHcpPct('match_play')).toMatch(/En Match Play los golpes son el 100 % de la diferencia entre hándicaps de juego/)
    for (const f of ['stroke_play', 'stableford', 'scramble', null]) {
      expect(explicacionDelHcpPct(f)).toBe('Cada jugador juega con este porcentaje de su hándicap de cancha.')
    }
  })
})

describe('Editar torneo no deja un Back 9 que el formato no juega', () => {
  it('desde un formato que sale por el 10 (scramble, foursome) solo se elige otro que también sale por el 10', async () => {
    const { formatosParaElegirAlEditar: elegibles } = await import('./edicion-del-torneo')
    const { vuelveAlFront } = await import('./dos-formatos')
    const { SHARED_BALL_FORMAT_KEYS } = await import('@/golf/formats')
    for (const desde of SHARED_BALL_FORMAT_KEYS) {
      for (const a of elegibles(desde)) expect(vuelveAlFront(9, 10, a.value), `${desde} → ${a.value}`).toBe(false)
    }
  })
})

describe('primeraSalidaEditable — mientras el torneo no empieza y no hay salidas armadas (PR 11b)', () => {
  it('borrador y abierto sin grupos sí; empezado, terminado o con golpes no', async () => {
    const { primeraSalidaEditable } = await import('./edicion-del-torneo')
    expect(primeraSalidaEditable('draft', false, [])).toBe(true)
    expect(primeraSalidaEditable('open', false, [])).toBe(true)
    expect(primeraSalidaEditable('in_progress', false, [])).toBe(false)
    expect(primeraSalidaEditable('finished', false, [])).toBe(false)
    expect(primeraSalidaEditable('open', true, [])).toBe(false)
  })

  it('con salidas armadas, o sin poder leerlas, queda fija (no se arriesga)', async () => {
    const { primeraSalidaEditable } = await import('./edicion-del-torneo')
    expect(primeraSalidaEditable('open', false, [{ ronda_libre_id: null }])).toBe(false)
    expect(primeraSalidaEditable('draft', false, null)).toBe(false)
  })

  it('el motivo dice por qué: salidas armadas, sin poder leerlas o torneo empezado', async () => {
    const { motivoDeLaPrimeraSalidaFija, MOTIVO_PRIMERA_SALIDA_FIJA } = await import('./edicion-del-torneo')
    expect(motivoDeLaPrimeraSalidaFija('open', false, [{ ronda_libre_id: null }])).toBe('Las salidas ya están armadas: la hora se cambia en Grupos.')
    expect(motivoDeLaPrimeraSalidaFija('draft', false, null)).toBe('No pudimos revisar las salidas armadas: recarga la página para cambiarla.')
    expect(motivoDeLaPrimeraSalidaFija('in_progress', false, [{ ronda_libre_id: 'r1' }])).toBe(MOTIVO_PRIMERA_SALIDA_FIJA)
    expect(motivoDeLaPrimeraSalidaFija('draft', true, [])).toBe(MOTIVO_PRIMERA_SALIDA_FIJA)
  })
})
