import { describe, expect, it } from 'vitest'
import {
  CAMBIOS_QUE_AFECTAN, cambiosQueAfectanALosInscritos, canchaEnElAviso, fichaEnElAviso, hojaDeCambios, type LoQueVenLosInscritos,
} from './cambios-para-los-inscritos'

const base: LoQueVenLosInscritos = {
  fecha: '2026-12-12', canchaId: 'c1', canchaNombre: 'C.G. Los Leones', holeCount: 9, hoyoInicio: 1,
  formato: 'stroke_play', modo: 'neto', hcpPct: 100,
}
const hoja = (despues: Partial<LoQueVenLosInscritos>, extra: { inscritos?: number | null; salidas?: number; antes?: Partial<LoQueVenLosInscritos> } = {}) =>
  hojaDeCambios({
    antes: { ...base, ...extra.antes }, despues: { ...base, ...extra.antes, ...despues },
    inscritos: extra.inscritos === undefined ? 12 : extra.inscritos, salidasArmadas: extra.salidas ?? 0,
    nombreDelTorneo: 'Copa del Club',
  })

// Un cambio por cada campo que afecta a los inscritos.
const UN_CAMBIO_POR_CAMPO: Array<[string, Partial<LoQueVenLosInscritos>]> = [
  ['fecha', { fecha: '2026-12-19' }],
  ['primera_salida', { primeraSalida: '09:30' }],
  ['cancha', { canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido' }],
  ['hoyos', { holeCount: 18 }],
  ['formato', { formato: 'stableford' }],
  ['modalidad', { modo: 'gross' }],
  ['hcp_pct', { hcpPct: 85 }],
]

describe('cambiosQueAfectanALosInscritos', () => {
  it('cubre cada campo de la lista, y la lista es exactamente esos', () => {
    expect([...CAMBIOS_QUE_AFECTAN].sort()).toEqual(UN_CAMBIO_POR_CAMPO.map(([c]) => c).sort())
    for (const [campo, cambio] of UN_CAMBIO_POR_CAMPO) {
      expect(cambiosQueAfectanALosInscritos(base, { ...base, ...cambio })).toEqual([campo])
    }
  })

  it('sin cambios no hay nada', () => {
    expect(cambiosQueAfectanALosInscritos(base, { ...base })).toEqual([])
  })

  it('el hoyo de salida solo (9 por el 10) también cuenta como hoyos', () => {
    expect(cambiosQueAfectanALosInscritos(base, { ...base, hoyoInicio: 10 })).toEqual(['hoyos'])
  })

  it('el % solo cuenta cuando juega: en gross elegir otro % no afecta a nadie', () => {
    const gross = { ...base, modo: 'gross' as const }
    expect(cambiosQueAfectanALosInscritos(gross, { ...gross, hcpPct: 85 })).toEqual([])
  })

  it('pasar a neto es un cambio de modalidad, no además uno de %', () => {
    const gross = { ...base, modo: 'gross' as const }
    expect(cambiosQueAfectanALosInscritos(gross, { ...base, hcpPct: 85 })).toEqual(['modalidad'])
  })

  it('en un formato sin % (scramble) el % no cuenta', () => {
    const scr = { ...base, formato: 'scramble' }
    expect(cambiosQueAfectanALosInscritos(scr, { ...scr, hcpPct: 85 })).toEqual([])
  })

  it('un % guardado fuera de las opciones juega al 100: elegir 100 no es un cambio', () => {
    expect(cambiosQueAfectanALosInscritos({ ...base, hcpPct: 37 }, { ...base, hcpPct: 100 })).toEqual([])
  })
})

describe('hojaDeCambios', () => {
  it('sin inscritos no se abre, por ningún campo', () => {
    for (const [, cambio] of UN_CAMBIO_POR_CAMPO) expect(hoja(cambio, { inscritos: 0 })).toBeNull()
  })

  it('con inscritos se abre, por cada campo', () => {
    for (const [, cambio] of UN_CAMBIO_POR_CAMPO) expect(hoja(cambio)).not.toBeNull()
  })

  it('con inscritos pero sin cambios que los afecten (nombre, portada) no se abre', () => {
    expect(hoja({})).toBeNull()
  })

  it('sin poder contar los inscritos, se abre igual y lo dice', () => {
    const h = hoja({ holeCount: 18 }, { inscritos: null })!
    expect(h.contexto).toBe('No pudimos contar los inscritos.')
    expect(h.avisar).toBe('Avisar a los inscritos')
    expect(h.lineas[0].texto).toBe('Los HCP se recalculan para 18 hoyos')
  })

  it('la pantalla 13: a 18 hoyos con 12 inscritos y 6 matches armados', () => {
    const h = hoja({ holeCount: 18 }, { salidas: 6, antes: { formato: 'match_play' } })!
    expect(h.titulo).toBe('¿Cambiar a 18 hoyos?')
    expect(h.contexto).toBe('Hay 12 inscritos y 6 salidas armadas.')
    expect(h.lineas).toEqual([
      { tipo: 'cambia', texto: 'Los 12 HCP se recalculan para 18 hoyos' },
      { tipo: 'no-cambia', texto: 'Los matches y las salidas no cambian' },
    ])
    expect(h.avisar).toBe('Avisar a los 12')
    expect(h.boton).toBe('Cambiar a 18')
    expect(h.cambiaElLeaderboard).toBe(false)
  })

  it('singular: 1 inscrito y 1 salida', () => {
    const h = hoja({ holeCount: 18 }, { inscritos: 1, salidas: 1 })!
    expect(h.contexto).toBe('Hay 1 inscrito y 1 salida armada.')
    expect(h.lineas[0].texto).toBe('El HCP se recalcula para 18 hoyos')
    expect(h.lineas[1].texto).toBe('Las salidas no cambian')
    expect(h.avisar).toBe('Avisar al inscrito')
  })

  it('sin salidas armadas: nadie pierde su inscripción', () => {
    const h = hoja({ fecha: '2026-12-19' })!
    expect(h.contexto).toBe('Hay 12 inscritos.')
    expect(h.lineas).toEqual([
      { tipo: 'cambia', texto: 'Se juega el sábado 19 de diciembre' },
      { tipo: 'no-cambia', texto: 'Los 12 siguen inscritos' },
    ])
    expect(h.titulo).toBe('¿Cambiar la fecha?')
    expect(h.boton).toBe('Cambiar la fecha')
  })

  it('formato: avisa que cambia el leaderboard', () => {
    const h = hoja({ formato: 'stableford' })!
    expect(h.cambiaElLeaderboard).toBe(true)
    expect(h.titulo).toBe('¿Cambiar a Stableford?')
    expect(h.lineas[0]).toEqual({ tipo: 'cambia', texto: 'El leaderboard pasa a Stableford' })
  })

  it('modalidad: el leaderboard pasa a gross o a neto', () => {
    expect(hoja({ modo: 'gross' })!.lineas[0].texto).toBe('El leaderboard pasa a gross: el HCP no cuenta')
    const aNeto = hoja({ modo: 'neto' }, { antes: { modo: 'gross' } })!
    expect(aNeto.lineas[0].texto).toBe('El leaderboard pasa a neto, con el 100 % del HCP')
    expect(aNeto.cambiaElLeaderboard).toBe(true)
    expect(aNeto.boton).toBe('Cambiar a Neto')
  })

  it('cancha: HCP y tees', () => {
    const h = hoja({ canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido' })!
    expect(h.lineas.map((l) => l.texto)).toEqual([
      'Los 12 HCP se recalculan para la nueva cancha',
      'Cada jugador sigue en su tee si la nueva cancha lo tiene',
      'Los 12 siguen inscritos',
    ])
    expect(h.titulo).toBe('¿Cambiar la cancha?')
  })

  it('% de hándicap', () => {
    const h = hoja({ hcpPct: 85 })!
    expect(h.titulo).toBe('¿Cambiar al 85 %?')
    expect(h.boton).toBe('Cambiar al 85 %')
    expect(h.lineas[0].texto).toBe('Los 12 HCP de juego pasan al 85 %')
  })

  it('18 hoyos, solo el hoyo de salida (bola compartida por el 10): los HCP no cambian', () => {
    const h = hoja({ hoyoInicio: 10 }, { antes: { formato: 'scramble', holeCount: 18 } })!
    expect(h.titulo).toBe('¿Salir por el hoyo 10?')
    expect(h.boton).toBe('Salir por el 10')
    expect(h.lineas[0].texto).toBe('La salida pasa al hoyo 10')
    expect(h.aviso).toBe('Cambio en Copa del Club: se sale por el hoyo 10.')
  })

  it('9 hoyos, del 1 al 10: es otro nueve, con su nombre, y los HCP se recalculan', () => {
    const h = hoja({ hoyoInicio: 10 }, { antes: { formato: 'scramble' } })!
    expect(h.titulo).toBe('¿Cambiar al Back 9 · In?')
    expect(h.boton).toBe('Cambiar el nueve')
    expect(h.lineas[0]).toEqual({ tipo: 'cambia', texto: 'Los 12 HCP se recalculan para el Back 9 · In' })
    expect(h.aviso).toBe('Cambio en Copa del Club: se juega el Back 9 · In (se sale por el 10).')
  })

  it('9 hoyos, del 10 al 1: el Front 9', () => {
    const h = hoja({ hoyoInicio: 1 }, { antes: { formato: 'scramble', hoyoInicio: 10 } })!
    expect(h.lineas[0].texto).toBe('Los 12 HCP se recalculan para el Front 9 · Out')
    expect(h.aviso).toBe('Cambio en Copa del Club: se juega el Front 9 · Out.')
  })

  it('de 18 a 9 hoyos nombra el nueve', () => {
    const h = hoja({ holeCount: 9, hoyoInicio: 10 }, { antes: { formato: 'scramble', holeCount: 18 } })!
    expect(h.titulo).toBe('¿Cambiar a 9 hoyos?')
    expect(h.lineas[0].texto).toBe('Los 12 HCP se recalculan para el Back 9 · In')
  })

  it('copa: cuenta salidas, no matches (un grupo puede llevar dos)', () => {
    const h = hoja({ fecha: '2026-12-19' }, { salidas: 4, antes: { formato: 'match_play' } })!
    expect(h.contexto).toBe('Hay 12 inscritos y 4 salidas armadas.')
    expect(h.lineas.at(-1)!.texto).toBe('Los matches y las salidas no cambian')
  })

  it('varios cambios: un título general y una línea por cambio', () => {
    const h = hoja({ holeCount: 18, fecha: '2026-12-19' })!
    expect(h.titulo).toBe('¿Guardar 2 cambios?')
    expect(h.boton).toBe('Guardar cambios')
    // Cada cambio se ve en la lista (el título solo dice cuántos): la fecha también.
    expect(h.lineas.map((l) => l.texto)).toEqual([
      'Se juega el sábado 19 de diciembre', 'Los 12 HCP se recalculan para 18 hoyos', 'Los 12 siguen inscritos',
    ])
  })

  // Revisión Fable 11b (3ª vuelta): el aviso nombra el club y lo que se juega, no la ficha cruda («Blanca - Azul
  // (VARONES)»): a 9 hoyos de dos nueves combinados, el nueve que se juega (la vuelta si se sale por el 10).
  it('el aviso nombra el club y el nueve que se juega, sin el género de la ficha', () => {
    const rocas = {
      canchaId: 'c2', canchaNombre: 'C.G. Rocas De Santo Domingo - Blanca - Azul (VARONES)', clubIdFedegolf: 17,
      nuevesCombinados: { ida: 'Blanca', vuelta: 'Azul' },
    }
    expect(hoja({ ...rocas, hoyoInicio: 10 }, { antes: { formato: 'scramble' } })!.aviso)
      .toContain('se juega en C.G. Rocas De Santo Domingo (Azul)')
    expect(hoja(rocas)!.aviso).toContain('se juega en C.G. Rocas De Santo Domingo (Blanca)')
    expect(hoja({ ...rocas, holeCount: 18 })!.aviso).toContain('se juega en C.G. Rocas De Santo Domingo (Blanca - Azul)')
    expect(hoja({ canchaId: 'c2', canchaNombre: 'C.G. Los Leones - Los Leones (VARONES)' })!.aviso)
      .toContain('se juega en C.G. Los Leones.')
  })

  // Revisión 11b (4ª vuelta): el nueve sale del mismo criterio que la pantalla (`recorridosDelClub`, juego limpio).
  it('a 9 hoyos, una ficha que no arma juego de nueves (Marbella «Pacifico Norte - Sur») se nombra entera', () => {
    const marbella = { canchaId: 'c2', canchaNombre: 'Marbella C.C. - Pacifico Norte - Sur (VARONES)', clubIdFedegolf: 20, nuevesCombinados: null }
    const aviso = hoja({ ...marbella, hoyoInicio: 10 }, { antes: { formato: 'scramble' } })!.aviso
    expect(aviso).toContain('se juega en Marbella C.C. (Pacifico Norte - Sur)')
    expect(aviso).not.toContain('(Sur)')
  })

  it('el club del aviso sale del id FedeGolf de la ficha, aunque el nombre no lo diga como el oficial', () => {
    expect(canchaEnElAviso({ canchaNombre: 'Golf Rocas (VARONES)', clubIdFedegolf: 17, holeCount: 18, hoyoInicio: 1 }))
      .toBe('C.G. Rocas De Santo Domingo')
  })

  it('el aviso de WhatsApp dice qué cambió, en el orden de la lista', () => {
    expect(hoja({ holeCount: 18 })!.aviso).toBe('Cambio en Copa del Club: se juega a 18 hoyos.')
    expect(hoja({ fecha: '2026-12-19', canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido' })!.aviso)
      .toBe('Cambio en Copa del Club: ahora es el sábado 19 de diciembre y se juega en C.G. Valle Escondido.')
    expect(hoja({ formato: 'stableford', hcpPct: 85 })!.aviso)
      .toBe('Cambio en Copa del Club: se juega Stableford y el HCP de juego es el 85 %.')
    expect(hoja({ modo: 'gross' })!.aviso).toBe('Cambio en Copa del Club: se juega gross.')
    expect(hoja({ hoyoInicio: 10 })!.aviso).toBe('Cambio en Copa del Club: se juega el Back 9 · In (se sale por el 10).')
  })
})

describe('hojaDeCambios — líneas de HCP sin repetir ni contradecir', () => {
  it('cancha y nueve a la vez: una sola línea de HCP, con el nueve', () => {
    const h = hoja({ canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido', hoyoInicio: 10 }, { antes: { formato: 'scramble' } })!
    const deHcp = h.lineas.filter((l) => /HCP se recalculan/.test(l.texto))
    expect(deHcp.map((l) => l.texto)).toEqual(['Los 12 HCP se recalculan para la nueva cancha (Back 9 · In)'])
    expect(h.lineas.map((l) => l.texto)).toContain('Cada jugador sigue en su tee si la nueva cancha lo tiene')
  })

  it('cancha y de 9 a 18 a la vez: una sola línea de HCP, con los 18 hoyos', () => {
    const h = hoja({ canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido', holeCount: 18 })!
    expect(h.lineas.filter((l) => /HCP se recalculan/.test(l.texto)).map((l) => l.texto))
      .toEqual(['Los 12 HCP se recalculan para la nueva cancha (18 hoyos)'])
  })

  it('el cambio deja el torneo en gross: no anuncia que los HCP se recalculan, pero sí el tee y los hoyos', () => {
    const h = hoja({ canchaId: 'c2', canchaNombre: 'Club de Golf Valle Escondido', hoyoInicio: 10, modo: 'gross' }, { antes: { formato: 'scramble' } })!
    expect(h.lineas.some((l) => /recalcula/.test(l.texto))).toBe(false)
    expect(h.lineas.map((l) => l.texto)).toEqual([
      'Cada jugador sigue en su tee si la nueva cancha lo tiene',
      'Se juega el Back 9 · In',
      'El leaderboard pasa a gross: el HCP no cuenta',
      'Los 12 siguen inscritos',
    ])
  })

  it('ya en gross, solo cambian los hoyos: dice los hoyos, no un recálculo', () => {
    const h = hoja({ holeCount: 18 }, { antes: { modo: 'gross' } })!
    expect(h.lineas[0].texto).toBe('Se juega a 18 hoyos')
  })
})

describe('primera salida (PR 11b)', () => {
  it('sin elegir juega la de la app: null y la de la app no son un cambio; sin el dato, tampoco', () => {
    expect(cambiosQueAfectanALosInscritos({ ...base, primeraSalida: null }, { ...base, primeraSalida: '08:00' })).toEqual([])
    expect(cambiosQueAfectanALosInscritos({ ...base }, { ...base })).toEqual([])
    expect(cambiosQueAfectanALosInscritos({ ...base, primeraSalida: '08:00' }, { ...base, primeraSalida: '08:10' })).toEqual(['primera_salida'])
  })

  it('con inscritos abre la hoja con la hora nueva; sin inscritos no', () => {
    const h = hoja({ primeraSalida: '09:30' })!
    expect(h.titulo).toBe('¿Cambiar la primera salida?')
    expect(h.boton).toBe('Salir a las 09:30')
    expect(h.lineas[0]).toEqual({ tipo: 'cambia', texto: 'La primera salida pasa a las 09:30' })
    expect(h.aviso).toBe('Cambio en Copa del Club: la primera salida es a las 09:30.')
    expect(h.cambiaElLeaderboard).toBe(false)
    expect(hoja({ primeraSalida: '09:30' }, { inscritos: 0 })).toBeNull()
  })

  it('con salidas armadas la primera salida ya no se ofrece: la hoja no promete «mantienen su hora»', () => {
    expect(hoja({ fecha: '2026-12-19' }, { salidas: 3 })!.lineas.at(-1)!.texto).toBe('Las salidas no cambian')
    expect(hoja({ fecha: '2026-12-19' }, { salidas: 3, antes: { formato: 'match_play' } })!.lineas.at(-1)!.texto).toBe('Los matches y las salidas no cambian')
    expect(JSON.stringify(hoja({ primeraSalida: '09:30' }, { salidas: 3 }))).not.toMatch(/mantienen su hora/)
  })
})

describe('fichaEnElAviso', () => {
  const f = (id: string, nombre: string, club: number) => ({ id, nombre, fuente: 'fedegolf', fedegolfClubId: club })
  const rocas = (id: string, rec: string) => f(id, `C.G. Rocas De Santo Domingo - ${rec} (VARONES)`, 17)
  const ROCAS = [rocas('ab', 'Azul - Blanca'), rocas('ba', 'Blanca - Azul'), rocas('ar', 'Azul - Roja'), rocas('ra', 'Roja - Azul'), rocas('n', 'Nueva')]
  const M = (id: string, rec: string) => f(id, `Marbella C.C. - ${rec} (VARONES)`, 20)
  const MARBELLA = [M('m1', 'Andes Pro - Pacifico Norte'), M('m2', 'Pacifico Norte - Sur'), M('m3', 'Pacifico Sur - Andes Pro')]

  it('una combinación de juego limpio trae sus dos nueves y el club', () => {
    expect(fichaEnElAviso(ROCAS, 'ba')).toEqual({ clubIdFedegolf: 17, nuevesCombinados: { ida: 'Blanca', vuelta: 'Azul' } })
  })

  it('una cancha entera, una ficha sin juego limpio o una que no está en el catálogo no traen nueves', () => {
    expect(fichaEnElAviso(ROCAS, 'n')).toEqual({ clubIdFedegolf: 17, nuevesCombinados: null })
    expect(fichaEnElAviso(MARBELLA, 'm2')).toEqual({ clubIdFedegolf: 20, nuevesCombinados: null })
    expect(fichaEnElAviso(ROCAS, 'otra')).toEqual({ clubIdFedegolf: null, nuevesCombinados: null })
    expect(fichaEnElAviso(ROCAS, null)).toEqual({ clubIdFedegolf: null, nuevesCombinados: null })
  })
})
