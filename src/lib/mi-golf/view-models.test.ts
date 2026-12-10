import { describe, it, expect } from 'vitest'
import type { Bloque, DatosMiGolf, RondaMiGolf, RondaEnJuegoFila, TorneoQueJuego } from '@/lib/data/mi-golf'
import type { RondaParaSerie } from '@/golf/stats/serie-diferenciales'
import type { FedegolfStatus } from '@/lib/data/perfil'
import { armarResumenVM, armarRondasVM, armarTorneosVM, rotuloDelMes, ROTULO_CATEGORIA_FEDEGOLF, ROTULO_CATEGORIA_GOLFERS } from './view-models'

import { rutaDeEnJuego, textosDeEnJuego } from './resumen-presentacion'
import { estadoEnJuegas } from './rondas-torneos-presentacion'

const juegaVacio = { miInscripcion: null, estadoDelTorneo: 'por_jugar' as const, etiquetaDias: null, etiqueta: '' }

// Mediodía en Chile del miércoles 9-dic-2026.
const AHORA = new Date('2026-12-09T15:00:00Z')
const ok = <T,>(data: T): Bloque<T> => ({ ok: true, data })
const KO = { ok: false } as const

const VINCULADO: FedegolfStatus = { vinculado: true, requiereReconexion: false, ultimoIndice: 8.5, ultimoSync: '2026-12-09T11:00:00Z', sinIndiceDesde: null }
const SIN_VINCULO: FedegolfStatus = { vinculado: false, requiereReconexion: false, ultimoIndice: null, ultimoSync: null, sinIndiceDesde: null }

function ronda(over: Partial<RondaMiGolf> = {}): RondaMiGolf {
  const tarjeta = over.tarjeta ?? Array.from({ length: 18 }, () => 5)
  return {
    id: 'r1', course_name: 'C.G. Los Leones', played_at: '2026-12-06', scores: tarjeta.filter((x): x is number => x != null),
    total_gross: 90, holes_played: 18, import_source: null, parPerHole: null, vsPar: 18,
    tarjeta, pares: tarjeta.map(() => 4), hoyosEstimados: [], bucket: 18, fueraDePromedios: null, cuentaHoyoAHoyo: true,
    tee: 'Azul', clubIdFedegolf: null, formatoJuego: 'stroke_play', modoJuego: null,
    ...over,
  }
}

/** Fila para la serie/tendencia: cuenta para el índice salvo que se diga otra cosa. */
function paraIndice(id: string, played_at: string, diferencial: number, over: Partial<RondaParaSerie> = {}): RondaParaSerie {
  return { id, played_at, diferencial, slope_rating: 130, course_rating: 72, excluded_from_handicap: false, total_gross: 90, holes_played: 18, ...over }
}

const torneo = (over: Partial<TorneoQueJuego> = {}): TorneoQueJuego => ({
  id: 'T1', name: 'PRUEBA Ryder', slug: 'prueba-ryder', status: 'open', date_start: '2026-12-10', date_end: null, courses: { nombre: 'C.G. Los Leones' },
  miInscripcion: 'approved', ...over,
})

function datos(over: Partial<DatosMiGolf> = {}): DatosMiGolf {
  return {
    perfil: ok({ indiceGolfers: 10.4, indiceGolfersActualizado: '2026-12-07T12:00:00Z', genero: 'M' }),
    fedegolf: ok({ status: VINCULADO, ultimoSyncTarjetas: '2026-12-09T11:00:00Z' }),
    rondas: ok({ normalizadas: [ronda()], paraIndice: [paraIndice('r1', '2026-12-06', 14.2)] }),
    tarjetasFedegolf: ok([{ id: 't1', course_name: 'C.G. Los Leones', course_id: null, played_at: '2026-11-15', total_gross: 98, diferencial: 20.5, holes_played: 18, tee_color: null, clubIdFedegolf: null }]),
    torneosQueJuego: ok([]),
    torneosQueOrganizo: ok([]),
    eventosQueOrganizo: ok([]),

    rondasEnJuego: ok([]),
    ...over,
  }
}

describe('Resumen — índices del hero', () => {
  it('muestra los dos índices, cada uno con su «Actualizado …»', () => {
    const { indices } = armarResumenVM(datos(), AHORA)
    expect(indices.golfers).toMatchObject({ estado: 'ok', indice: { estado: 'con-indice', valor: 10.4 }, actualizado: 'Actualizado hace 2 días' })
    expect(indices.fedegolf).toMatchObject({ estado: 'ok', vinculo: 'vinculado', indice: { valor: 8.5 }, actualizado: 'Actualizado hoy' })
  })

  it('sin índice Golfers+: sin-indice y sin fecha', () => {
    const vm = armarResumenVM(datos({ perfil: ok({ indiceGolfers: null, indiceGolfersActualizado: '2026-12-07T12:00:00Z', genero: null }) }), AHORA)
    expect(vm.indices.golfers).toEqual({ estado: 'ok', indice: { estado: 'sin-indice' }, actualizado: null })
  })

  it('sin vínculo FedeGolf: el hero muestra solo el Golfers+', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.indices.fedegolf).toEqual({ estado: 'no_vinculado' })
  })

  it('requiere reconexión: conserva el último índice', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: { ...VINCULADO, vinculado: false, requiereReconexion: true }, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.indices.fedegolf).toMatchObject({ estado: 'ok', vinculo: 'requiere_reconexion', indice: { valor: 8.5 } })
  })

  it('sin índice vigente: NUNCA «Actualizado hoy» junto al índice viejo', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: { ...VINCULADO, sinIndiceDesde: '2026-11-20T12:00:00Z' }, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.indices.fedegolf).toMatchObject({ estado: 'ok', vinculo: 'sin_indice_vigente', indice: { valor: 8.5 } })
    const actualizado = vm.indices.fedegolf.estado === 'ok' ? vm.indices.fedegolf.actualizado : null
    expect(actualizado).toMatch(/^Sin índice vigente desde el /)
  })

  it('error de cada fuente queda en su índice', () => {
    const vm = armarResumenVM(datos({ perfil: KO, fedegolf: KO }), AHORA)
    expect(vm.indices).toEqual({ golfers: { estado: 'error' }, fedegolf: { estado: 'error' } })
  })
})

describe('Resumen — categoría', () => {
  it('con vínculo, según el índice FedeGolf (con rótulo)', () => {
    expect(armarResumenVM(datos(), AHORA).categoria).toMatchObject({ estado: 'ok', fuente: 'fedegolf', rotuloFuente: ROTULO_CATEGORIA_FEDEGOLF, nivel: { nombre: 'Avanzado' } })
  })

  it('sin vínculo, según el Golfers+ (sin rótulo)', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.categoria).toMatchObject({ estado: 'ok', fuente: 'golfers', rotuloFuente: null, nivel: { nombre: 'Intermedio' } })
  })

  it('vinculado pero aún sin índice FedeGolf: cae al Golfers+', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: { ...VINCULADO, ultimoIndice: null }, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.categoria).toMatchObject({ fuente: 'golfers', rotuloFuente: ROTULO_CATEGORIA_GOLFERS })
  })

  it('sin ningún índice: sin-indice', () => {
    const vm = armarResumenVM(datos({
      fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }),
      perfil: ok({ indiceGolfers: null, indiceGolfersActualizado: null, genero: null }),
    }), AHORA)
    expect(vm.categoria).toEqual({ estado: 'sin-indice' })
  })

  it('sin poder leer el vínculo no cae al Golfers+ (sería la categoría equivocada): error', () => {
    expect(armarResumenVM(datos({ fedegolf: KO }), AHORA).categoria).toEqual({ estado: 'error' })
  })

  it('perfil caído: con índice FedeGolf sigue; sin él, error', () => {
    expect(armarResumenVM(datos({ perfil: KO }), AHORA).categoria).toMatchObject({ estado: 'ok', fuente: 'fedegolf' })
    expect(armarResumenVM(datos({ perfil: KO, fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }) }), AHORA).categoria).toEqual({ estado: 'error' })
  })
})

describe('Resumen — perfil sin fila y reconexión (decisiones 9-dic)', () => {
  it('sin fila en profiles: estados vacíos, no error', () => {
    const vm = armarResumenVM(datos({ perfil: ok(null), fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.indices.golfers).toEqual({ estado: 'ok', indice: { estado: 'sin-indice' }, actualizado: null })
    expect(vm.categoria).toEqual({ estado: 'sin-indice' })
  })

  it('requiere reconexión CON último índice: la categoría sigue «según tu índice FedeGolf»', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: { ...VINCULADO, vinculado: false, requiereReconexion: true }, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.categoria).toMatchObject({ estado: 'ok', fuente: 'fedegolf', rotuloFuente: ROTULO_CATEGORIA_FEDEGOLF, nivel: { nombre: 'Avanzado' } })
    expect(vm.indices.fedegolf).toMatchObject({ vinculo: 'requiere_reconexion', actualizado: 'Actualizado hoy' })
  })

  it('requiere reconexión + sin índice vigente: nunca «Actualizado hoy», y la categoría cae al Golfers+', () => {
    const status = { ...VINCULADO, vinculado: false, requiereReconexion: true, sinIndiceDesde: '2026-11-20T12:00:00Z' }
    const vm = armarResumenVM(datos({ fedegolf: ok({ status, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.indices.fedegolf).toMatchObject({ estado: 'ok', vinculo: 'requiere_reconexion', indice: { valor: 8.5 } })
    const actualizado = vm.indices.fedegolf.estado === 'ok' ? vm.indices.fedegolf.actualizado : null
    expect(actualizado).toMatch(/^Sin índice vigente desde el /)
    expect(vm.categoria).toMatchObject({ estado: 'ok', fuente: 'golfers', rotuloFuente: ROTULO_CATEGORIA_GOLFERS })
  })

  it('sin índice vigente (vinculado): el último índice se muestra pero no define la categoría', () => {
    const vm = armarResumenVM(datos({ fedegolf: ok({ status: { ...VINCULADO, sinIndiceDesde: '2026-11-20T12:00:00Z' }, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.categoria).toMatchObject({ estado: 'ok', fuente: 'golfers', rotuloFuente: ROTULO_CATEGORIA_GOLFERS })
  })

  it('requiere reconexión SIN último índice: la categoría cae al Golfers+', () => {
    const status = { ...VINCULADO, vinculado: false, requiereReconexion: true, ultimoIndice: null }
    const vm = armarResumenVM(datos({ fedegolf: ok({ status, ultimoSyncTarjetas: null }) }), AHORA)
    expect(vm.categoria).toMatchObject({ estado: 'ok', fuente: 'golfers', rotuloFuente: ROTULO_CATEGORIA_GOLFERS })
  })
})

describe('Resumen — gráfico y tendencia', () => {
  const cuatro = [
    paraIndice('a', '2026-11-01', 12), paraIndice('b', '2026-11-10', 18),
    paraIndice('c', '2026-11-20', 14), paraIndice('d', '2026-12-01', 13),
    paraIndice('x', '2026-12-05', 2, { excluded_from_handicap: true }),
  ]

  it('con 3+ rondas que cuentan: puntos cronológicos, sin la excluida, línea = Golfers+', () => {
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [ronda()], paraIndice: cuatro }) }), AHORA)
    expect(vm.grafico).toMatchObject({ estado: 'ok', referencia: 10.4, rangoY: { min: 10, max: 20 } })
    expect(vm.grafico.estado === 'ok' && vm.grafico.puntos.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('el rango Y incluye la línea del índice aunque quede fuera de los diferenciales', () => {
    const vm = armarResumenVM(datos({
      perfil: ok({ indiceGolfers: 4.1, indiceGolfersActualizado: null, genero: null }),
      rondas: ok({ normalizadas: [ronda()], paraIndice: cuatro }),
    }), AHORA)
    expect(vm.grafico).toMatchObject({ estado: 'ok', referencia: 4.1, rangoY: { min: 0, max: 20 } })
  })

  it('sin índice Golfers+, gráfico sin línea de referencia', () => {
    const vm = armarResumenVM(datos({
      perfil: ok({ indiceGolfers: null, indiceGolfersActualizado: null, genero: null }),
      rondas: ok({ normalizadas: [ronda()], paraIndice: cuatro }),
    }), AHORA)
    expect(vm.grafico).toMatchObject({ estado: 'ok', referencia: null })
  })

  it.each([0, 1, 2])('con %i rondas que cuentan: texto, no gráfico', (n) => {
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [], paraIndice: cuatro.slice(0, n) }) }), AHORA)
    expect(vm.grafico).toEqual({ estado: 'insuficiente' })
  })

  it('tendencia null (menos de 3 por ventana): sin-tendencia', () => {
    expect(armarResumenVM(datos(), AHORA).tendencia).toEqual({ estado: 'sin-tendencia' })
  })

  it('tendencia: el texto canónico y el sentido del DIFERENCIAL (mejora = baja)', () => {
    const recientes = ['2026-12-01', '2026-12-03', '2026-12-05'].map((f, i) => paraIndice(`n${i}`, f, 10))
    const anteriores = ['2026-10-25', '2026-10-28', '2026-11-01'].map((f, i) => paraIndice(`v${i}`, f, 14))
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [], paraIndice: [...recientes, ...anteriores] }) }), AHORA)
    expect(vm.tendencia).toEqual({ estado: 'ok', sentido: 'baja', texto: 'Tu diferencial promedio bajó 4.0 frente a los 30 días anteriores.' })
  })

  it('tendencia estable: sin flecha', () => {
    const recientes = ['2026-12-01', '2026-12-03', '2026-12-05'].map((f, i) => paraIndice(`n${i}`, f, 12))
    const anteriores = ['2026-10-25', '2026-10-28', '2026-11-01'].map((f, i) => paraIndice(`v${i}`, f, 12.5))
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [], paraIndice: [...recientes, ...anteriores] }) }), AHORA)
    expect(vm.tendencia).toMatchObject({ estado: 'ok', sentido: 'estable' })
  })

  it('rondas caídas: gráfico y tendencia en error (no "sin rondas")', () => {
    const vm = armarResumenVM(datos({ rondas: KO }), AHORA)
    expect(vm.grafico).toEqual({ estado: 'error' })
    expect(vm.tendencia).toEqual({ estado: 'error' })
  })
})

describe('Resumen — última ronda', () => {
  it('la más reciente aunque no sea de hoy, con club oficial, monograma, tee y conteo', () => {
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [ronda({ played_at: '2026-11-02', course_name: 'Los Leones' })], paraIndice: [paraIndice('r1', '2026-11-02', 14.2)] }) }), AHORA)
    expect(vm.ultimaRonda).toMatchObject({
      estado: 'ok', fecha: '2026-11-02', tee: 'Azul', hoyos: 18, gross: 90, vsPar: 18, diferencial: 14.2, soloTotal: false,
      club: { nombre: 'C.G. Los Leones', monograma: 'LL' }, conteo: { bogeys: 18, pars: 0 },
    })
  })

  it('9 hoyos', () => {
    const t = Array.from({ length: 9 }, () => 4)
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [ronda({ tarjeta: t, pares: t, bucket: 9, total_gross: 36, vsPar: 0 })], paraIndice: [] }) }), AHORA)
    expect(vm.ultimaRonda).toMatchObject({ estado: 'ok', hoyos: 9, vsPar: 0, conteo: { pars: 9 } })
  })

  it('scramble / match play: sin vs par; sin fila que cuente para el índice, sin diferencial', () => {
    for (const motivo of ['bola_compartida', 'match_play'] as const) {
      const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [ronda({ fueraDePromedios: motivo, cuentaHoyoAHoyo: false })], paraIndice: [] }) }), AHORA)
      expect(vm.ultimaRonda).toMatchObject({ estado: 'ok', vsPar: null, diferencial: null, fueraDePromedios: motivo, conteo: null })
    }
  })

  it('solo total: sin hoyo a hoyo', () => {
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [ronda({ tarjeta: [], pares: [], cuentaHoyoAHoyo: false })], paraIndice: [] }) }), AHORA)
    expect(vm.ultimaRonda).toMatchObject({ estado: 'ok', soloTotal: true, conteo: null, gross: 90 })
  })

  it('sin rondas: vacío; rondas caídas: error', () => {
    expect(armarResumenVM(datos({ rondas: ok({ normalizadas: [], paraIndice: [] }) }), AHORA).ultimaRonda).toEqual({ estado: 'vacio' })
    expect(armarResumenVM(datos({ rondas: KO }), AHORA).ultimaRonda).toEqual({ estado: 'error' })
  })
})

describe('Resumen — la franja de conteo cuadra con la tarjeta pintada', () => {
  it('un hoyo estimado se muestra en la tarjeta y se cuenta (sin aviso aparte): 18 hoyos pintados = 18 en la franja', () => {
    const tarjeta = [...Array.from({ length: 16 }, () => 4), 6, 5]
    const r = ronda({ tarjeta, hoyosEstimados: [16, 17], vsPar: 3 })
    const vm = armarResumenVM(datos({ rondas: ok({ normalizadas: [r], paraIndice: [paraIndice('r1', '2026-12-06', 14.2)] }) }), AHORA)
    expect(vm.ultimaRonda).toMatchObject({ estado: 'ok', tarjeta, conteo: { eagles: 0, birdies: 0, pars: 16, bogeys: 1, doubles: 1 } })
    expect(vm.ultimaRonda).not.toHaveProperty('hoyosEstimados')
  })
})

describe('Resumen — diferencial de la última ronda (mismo predicado que el gráfico)', () => {
  const ultima = (r: RondaMiGolf, fila: ReturnType<typeof paraIndice>) =>
    armarResumenVM(datos({ rondas: ok({ normalizadas: [r], paraIndice: [fila] }) }), AHORA).ultimaRonda

  it('excluida del hándicap a mano: sin diferencial (aunque cuente para el vs par)', () => {
    const vm = ultima(ronda(), paraIndice('r1', '2026-12-06', 14.2, { excluded_from_handicap: true }))
    expect(vm).toMatchObject({ estado: 'ok', vsPar: 18, diferencial: null })
  })

  it('match play con diferencial válido: muestra el diferencial (cuenta para el índice) pero no el vs par', () => {
    const vm = ultima(ronda({ fueraDePromedios: 'match_play' }), paraIndice('r1', '2026-12-06', 14.2))
    expect(vm).toMatchObject({ estado: 'ok', vsPar: null, diferencial: 14.2 })
  })

  it('sin slope/rating: sin diferencial', () => {
    expect(ultima(ronda(), paraIndice('r1', '2026-12-06', 14.2, { slope_rating: null }))).toMatchObject({ diferencial: null })
  })
})

describe('Resumen — panel FedeGolf (estadoFedegolf)', () => {
  const panel = (over: Partial<DatosMiGolf>) => armarResumenVM(datos(over), AHORA).fedegolf

  it('vinculado con tarjetas: club oficial, fecha, score, diferencial y «Actualizado hoy»', () => {
    expect(panel({})).toMatchObject({
      estado: 'ok', vinculo: { estado: 'vinculado' }, actualizado: 'Actualizado hoy',
      tarjetas: { estado: 'ok', filas: [{ id: 't1', club: { nombre: 'C.G. Los Leones' }, fecha: '2026-11-15', gross: 98, diferencial: 20.5 }] },
    })
  })

  it('no vinculado (invitación)', () => {
    expect(panel({ fedegolf: ok({ status: SIN_VINCULO, ultimoSyncTarjetas: null }), tarjetasFedegolf: ok([]) }))
      .toMatchObject({ estado: 'ok', vinculo: { estado: 'no_vinculado' }, actualizado: null })
  })

  it('requiere reconexión', () => {
    expect(panel({ fedegolf: ok({ status: { ...VINCULADO, vinculado: false, requiereReconexion: true }, ultimoSyncTarjetas: null }) }))
      .toMatchObject({ vinculo: { estado: 'requiere_reconexion', ultimoIndice: 8.5 } })
  })

  it('sin índice vigente', () => {
    expect(panel({ fedegolf: ok({ status: { ...VINCULADO, sinIndiceDesde: '2026-11-20T12:00:00Z' }, ultimoSyncTarjetas: null }) }))
      .toMatchObject({ vinculo: { estado: 'sin_indice_vigente' } })
  })

  it('vinculado sin tarjetas', () => {
    expect(panel({ tarjetasFedegolf: ok([]) })).toMatchObject({ vinculo: { estado: 'vinculado_sin_tarjetas' }, tarjetas: { estado: 'ok', filas: [] } })
  })

  it('tarjetas caídas: error de la lista, sin afirmar "sin tarjetas"', () => {
    expect(panel({ tarjetasFedegolf: KO })).toMatchObject({ vinculo: { estado: 'vinculado' }, tarjetas: { estado: 'error' } })
  })

  it('vínculo caído: panel en error', () => {
    expect(panel({ fedegolf: KO })).toEqual({ estado: 'error' })
  })
})

describe('franja en juego', () => {
  const r = (over: Partial<RondaEnJuegoFila>): RondaEnJuegoFila => ({
    id: 'rl1', codigo: 'ABC', courseName: 'C.G. Los Leones', fecha: '2026-12-09', estado: 'en_curso', anoto: false, anotaSuFila: false, torneo: null, formatoJuego: 'scramble', holes: 9, clubIdFedegolf: null, ...over,
  })

  it('la ronda que anoto gana a la que solo juego y al torneo en curso', () => {
    const vm = armarResumenVM(datos({
      rondasEnJuego: ok([r({ id: 'juego' }), r({ id: 'anoto', codigo: 'XYZ', anoto: true, formatoJuego: 'stroke_play', holes: 18 })]),
      torneosQueJuego: ok([torneo({ status: 'in_progress', date_start: '2026-12-09' })]),
    }), AHORA)
    expect(vm.enJuego).toMatchObject({ estado: 'ok', tipo: 'ronda', id: 'anoto', codigo: 'XYZ', anoto: true, holes: 18, club: { nombre: 'C.G. Los Leones' } })
  })

  it('sin rondas, el torneo en curso', () => {
    const vm = armarResumenVM(datos({ torneosQueJuego: ok([torneo({ status: 'in_progress', date_start: '2026-12-09' })]) }), AHORA)
    expect(vm.enJuego).toEqual({ estado: 'ok', tipo: 'torneo', id: 'T1', slug: 'prueba-ryder', nombre: 'PRUEBA Ryder', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
  })

  it('torneo en curso: el anotador lleva el código de SU tarjeta de ese torneo; la de otro torneo no cuenta', () => {
    // La más reciente gana la franja (anota: rango 0); la de otro torneo, más vieja, no cuenta para este.
    const tarjeta = (codigo: string, slug: string | null, fecha = '2026-12-08') =>
      r({ id: `r-${codigo}`, codigo, anoto: true, fecha, torneo: slug ? { slug, nombre: slug, status: 'in_progress', evento: null } : null })
    const torneos = ok([torneo({ status: 'in_progress', date_start: '2026-12-09' })])
    const anota = armarResumenVM(datos({ torneosQueJuego: torneos, rondasEnJuego: ok([tarjeta('OTRO', 'padre-hijo', '2026-12-07'), tarjeta('SUYA', 'prueba-ryder')]) }), AHORA)
    expect(anota.enJuego).toMatchObject({ tipo: 'torneo', slug: 'prueba-ryder', tarjetaQueAnoto: 'SUYA' })
    const ajena = armarResumenVM(datos({ torneosQueJuego: torneos, rondasEnJuego: ok([tarjeta('OTRO', 'padre-hijo', '2026-12-01'), tarjeta('LIBRE', null, '2026-12-01')]) }), AHORA)
    expect(ajena.enJuego).toMatchObject({ tipo: 'torneo', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
    // Sin la lectura de rondas no se adivina: va a la vista en vivo (no es error: el torneo sí se sabe).
    expect(armarResumenVM(datos({ torneosQueJuego: torneos, rondasEnJuego: KO }), AHORA).enJuego).toMatchObject({ estado: 'ok', tipo: 'torneo', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
  })

  it('la tarjeta del grupo de un torneo es el torneo: quien no anota va al en vivo del torneo, con su nombre', () => {
    // `materializeGroupScorecard` pone a cada inscrito en `ronda_libre_jugadores`: la tarjeta llega como ronda donde juega.
    const grupo = (anoto: boolean) => r({ id: 'g1', codigo: 'GRP1', anoto, formatoJuego: 'stroke_play', torneo: { slug: 'lb-open', nombre: 'LB Open 2026', status: 'in_progress', evento: null } })
    const torneos = ok([torneo({ status: 'in_progress', date_start: '2026-12-09' })])
    const noAnota = armarResumenVM(datos({ rondasEnJuego: ok([grupo(false)]), torneosQueJuego: torneos }), AHORA).enJuego
    expect(noAnota).toEqual({ estado: 'ok', tipo: 'torneo', id: 'g1', slug: 'lb-open', nombre: 'LB Open 2026', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
    expect(noAnota.estado === 'ok' && rutaDeEnJuego(noAnota)).toBe('/torneo/lb-open/en-vivo')
    expect(noAnota.estado === 'ok' && textosDeEnJuego(noAnota)).toEqual({ titulo: 'Torneo en juego', detalle: 'LB Open 2026' })
    // Quien la anota va a su scorer, y la franja también dice el torneo.
    const anota = armarResumenVM(datos({ rondasEnJuego: ok([grupo(true)]) }), AHORA).enJuego
    expect(anota).toMatchObject({ tipo: 'torneo', nombre: 'LB Open 2026', tarjetaQueAnoto: 'GRP1' })
    expect(anota.estado === 'ok' && rutaDeEnJuego(anota)).toBe('/ronda-libre/GRP1/score-grupo')
  })

  it('juega en una tarjeta del torneo y anota otra del mismo torneo: misma regla que la rama del torneo (su tarjeta)', () => {
    const juega = r({ id: 'g1', codigo: 'GRP1', anoto: false, fecha: '2026-12-09', formatoJuego: 'stroke_play', torneo: { slug: 'lb-open', nombre: 'LB Open 2026', status: 'in_progress', evento: null } })
    const anotaOtra = r({ id: 'g2', codigo: 'GRP2', anoto: true, fecha: '2026-12-09', formatoJuego: 'stroke_play', torneo: { slug: 'lb-open', nombre: 'LB Open 2026', status: 'in_progress', evento: null } })
    const vm = armarResumenVM(datos({ rondasEnJuego: ok([juega, anotaOtra]) }), AHORA).enJuego
    expect(vm).toMatchObject({ tipo: 'torneo', slug: 'lb-open', tarjetaQueAnoto: 'GRP2' })
    expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/ronda-libre/GRP2/score-grupo')
  })

  it('torneo de varias rondas: la tarjeta de ayer que nadie cerró no le gana a la de hoy', () => {
    const lb = { slug: 'lb-open', nombre: 'LB Open 2026', status: 'in_progress', evento: null }
    // Día 1 sin anotador (anotaba su fila), sigue en curso; día 2 la anota otro jugador.
    const dia1 = r({ id: 'd1', codigo: 'DIA1', anoto: false, anotaSuFila: true, fecha: '2026-12-08', torneo: lb })
    const dia2 = r({ id: 'd2', codigo: 'DIA2', anoto: false, anotaSuFila: false, fecha: '2026-12-09', torneo: lb })
    const vm = armarResumenVM(datos({ rondasEnJuego: ok([dia1, dia2]) }), AHORA).enJuego
    expect(vm).toMatchObject({ tipo: 'torneo', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
    expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/torneo/lb-open/en-vivo')
    // Ayer la anotaba entera y nadie la cerró; hoy juega en otra: el scorer de ayer no.
    const ayerAnota = r({ id: 'a1', codigo: 'AYER', anoto: true, fecha: '2026-12-08', torneo: lb })
    const hoyJuega = (anotaSuFila: boolean) => r({ id: 'h1', codigo: 'HOY', anoto: false, anotaSuFila, fecha: '2026-12-09', torneo: lb })
    const sinFila = armarResumenVM(datos({ rondasEnJuego: ok([ayerAnota, hoyJuega(false)]) }), AHORA).enJuego
    expect(sinFila).toMatchObject({ tipo: 'torneo', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
    expect(sinFila.estado === 'ok' && rutaDeEnJuego(sinFila)).toBe('/torneo/lb-open/en-vivo')
    const conFila = armarResumenVM(datos({ rondasEnJuego: ok([ayerAnota, hoyJuega(true)]) }), AHORA).enJuego
    expect(conFila.estado === 'ok' && rutaDeEnJuego(conFila)).toBe('/ronda-libre/HOY/score')
    // Una tarjeta que anota, pero vencida (fuera de DIAS_MAXIMOS_RONDA_EN_JUEGO), tampoco manda al scorer.
    const vieja = r({ id: 'v', codigo: 'VIEJA', anoto: true, fecha: '2026-12-01', torneo: lb })
    const torneos = ok([torneo({ status: 'in_progress', date_start: '2026-12-09', slug: 'lb-open' })])
    const conVieja = armarResumenVM(datos({ rondasEnJuego: ok([vieja]), torneosQueJuego: torneos }), AHORA).enJuego
    expect(conVieja.estado === 'ok' && rutaDeEnJuego(conVieja)).toBe('/torneo/lb-open/en-vivo')
  })

  describe('anota tarjetas en dos torneos (Ryder 1-9 y Padre-Hijo 10-18): la regla del evento, nunca el id', () => {
    const LB = { slug: 'lb-open-2026', nombre: 'LB Open 2026' }
    const ryder = (over: Partial<RondaEnJuegoFila> = {}) => r({ id: 'zz-ryder', codigo: 'RYD', anoto: true, formatoJuego: 'match_play',
      torneo: { slug: 'lb-ryder', nombre: 'LB Open 2026 · Ryder', status: 'in_progress', evento: LB }, ...over })
    const padreHijo = (over: Partial<RondaEnJuegoFila> = {}) => r({ id: 'aa-ph', codigo: 'PH', anoto: true, formatoJuego: 'stroke_play',
      torneo: { slug: 'lb-padre-hijo', nombre: 'LB Open 2026 · Padre-Hijo', status: 'in_progress', evento: LB }, ...over })

    it('las dos el mismo día y los dos torneos aceptan golpes: «Ir» a la portada del evento a elegir', () => {
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([ryder(), padreHijo()]) }), AHORA).enJuego
      expect(vm).toEqual({ estado: 'ok', tipo: 'evento', id: 'lb-open-2026', slug: 'lb-open-2026', nombre: 'LB Open 2026' })
      expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/evento/lb-open-2026?portada=1')
      expect(vm.estado === 'ok' && textosDeEnJuego(vm)).toEqual({ titulo: 'Torneo en juego', detalle: 'LB Open 2026' })
      // El orden de lectura no cambia nada.
      expect(armarResumenVM(datos({ rondasEnJuego: ok([padreHijo(), ryder()]) }), AHORA).enJuego).toEqual(vm)
    })

    it('un torneo ya no acepta golpes (el Ryder se cerró): la del otro, a su scorer', () => {
      const cerrado = ryder({ torneo: { slug: 'lb-ryder', nombre: 'LB Open 2026 · Ryder', status: 'completed', evento: LB } })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([cerrado, padreHijo()]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'lb-padre-hijo', tarjetaQueAnoto: 'PH' })
      expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/ronda-libre/PH/score-grupo')
    })

    it('ayer anotó el Ryder (no se cerró) y hoy anota el Padre-Hijo: el de hoy', () => {
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([ryder({ fecha: '2026-12-08' }), padreHijo()]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'lb-padre-hijo', tarjetaQueAnoto: 'PH' })
    })

    it('ayer anotó A y hoy juega B sin anotarla: B (su en vivo), nunca el scorer de ayer', () => {
      const hoyJuega = padreHijo({ anoto: false, codigo: 'PH-J' })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([ryder({ fecha: '2026-12-08' }), hoyJuega]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'lb-padre-hijo', tarjetaQueAnoto: null })
      expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/torneo/lb-padre-hijo/en-vivo')
    })

    it('sin evento leído (o de eventos distintos) no se inventa la portada: manda elegirEnJuego', () => {
      const sinEvento = (f: RondaEnJuegoFila) => ({ ...f, torneo: f.torneo && { ...f.torneo, evento: null } })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([sinEvento(ryder()), sinEvento(padreHijo())]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', tarjetaQueAnoto: expect.any(String) })
    })

    it('juega (sin anotar) tarjetas de los dos torneos el mismo día: la misma regla, nunca el id', () => {
      const juegaR = ryder({ anoto: false, codigo: 'RYD-J' })
      const juegaPH = padreHijo({ anoto: false, codigo: 'PH-J' })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([juegaR, juegaPH]) }), AHORA).enJuego
      expect(vm).toEqual({ estado: 'ok', tipo: 'evento', id: 'lb-open-2026', slug: 'lb-open-2026', nombre: 'LB Open 2026' })
      expect(armarResumenVM(datos({ rondasEnJuego: ok([juegaPH, juegaR]) }), AHORA).enJuego).toEqual(vm)
      // El Ryder ya no acepta golpes: el Padre-Hijo, con su nombre, a su en vivo (no la anota).
      const cerrado = ryder({ anoto: false, codigo: 'RYD-J', torneo: { slug: 'lb-ryder', nombre: 'LB Open 2026 · Ryder', status: 'completed', evento: LB } })
      const unaVm = armarResumenVM(datos({ rondasEnJuego: ok([cerrado, juegaPH]) }), AHORA).enJuego
      expect(unaVm).toMatchObject({ tipo: 'torneo', slug: 'lb-padre-hijo', nombre: 'LB Open 2026 · Padre-Hijo', tarjetaQueAnoto: null, tarjetaDeSuFila: null })
      expect(unaVm.estado === 'ok' && rutaDeEnJuego(unaVm)).toBe('/torneo/lb-padre-hijo/en-vivo')
      // Si en esa anota su propia fila desde /score: a /score.
      const conFila = armarResumenVM(datos({ rondasEnJuego: ok([cerrado, padreHijo({ anoto: false, anotaSuFila: true, codigo: 'PH-F' })]) }), AHORA).enJuego
      expect(conFila.estado === 'ok' && rutaDeEnJuego(conFila)).toBe('/ronda-libre/PH-F/score')
    })

    it('anota una y juega la otra: manda la que anota (el rol que más pesa)', () => {
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([ryder(), padreHijo({ anoto: false, codigo: 'PH-J' })]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'lb-ryder', tarjetaQueAnoto: 'RYD' })
    })

    it('el domingo, con las tarjetas del sábado sin cerrar y los dos torneos en curso: la regla del evento, no el id del torneo', () => {
      const DOMINGO = new Date('2026-12-10T15:00:00Z')
      const torneos = ok([
        torneo({ id: 'T-R', slug: 'lb-ryder', name: 'LB Open 2026 · Ryder', status: 'in_progress', date_start: '2026-12-09' }),
        torneo({ id: 'T-P', slug: 'lb-padre-hijo', name: 'LB Open 2026 · Padre-Hijo', status: 'in_progress', date_start: '2026-12-09' }),
      ])
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([ryder(), padreHijo()]), torneosQueJuego: torneos }), DOMINGO).enJuego
      expect(vm).toEqual({ estado: 'ok', tipo: 'evento', id: 'lb-open-2026', slug: 'lb-open-2026', nombre: 'LB Open 2026' })
    })

    it('un torneo en curso sin tarjetas suyas no se cambia por la tarjeta de ayer de otro torneo', () => {
      const DOMINGO = new Date('2026-12-10T15:00:00Z')
      const otro = ok([torneo({ id: 'T-X', slug: 'copa-x', name: 'Copa X', status: 'in_progress', date_start: '2026-12-10' })])
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([padreHijo()]), torneosQueJuego: otro }), DOMINGO).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'copa-x', nombre: 'Copa X' })
    })

    it('ganó un torneo en curso: una tarjeta sin cerrar de otro torneo sin relación no le quita la franja', () => {
      const DOMINGO = new Date('2026-12-10T15:00:00Z')
      const juegaA = r({ id: 'a1', codigo: 'A-J', anoto: false, torneo: { slug: 'copa-a', nombre: 'Copa A', status: 'in_progress', evento: null } })
      const anotaB = r({ id: 'b1', codigo: 'B-A', anoto: true, torneo: { slug: 'copa-b', nombre: 'Copa B', status: 'in_progress', evento: null } })
      const torneos = ok([torneo({ id: 'T-A', slug: 'copa-a', name: 'Copa A', status: 'in_progress', date_start: '2026-12-09' })])
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([juegaA, anotaB]), torneosQueJuego: torneos }), DOMINGO).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'copa-a', nombre: 'Copa A', tarjetaQueAnoto: null })
      expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/torneo/copa-a/en-vivo')
    })
  })

  describe('lo que se juega hoy antes que lo agendado para mañana (torneo iniciado antes de su fecha)', () => {
    it('juega hoy una tarjeta de A y anota la de mañana de B: la franja es A (su en vivo), nunca el scorer de mañana', () => {
      const hoyA = r({ id: 'zz-a', codigo: 'A-J', anoto: false, torneo: { slug: 'copa-a', nombre: 'Copa A', status: 'in_progress', evento: null } })
      const mananaB = r({ id: 'aa-b', codigo: 'B-A', anoto: true, fecha: '2026-12-10', torneo: { slug: 'copa-b', nombre: 'Copa B', status: 'in_progress', evento: null } })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([mananaB, hoyA]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'copa-a', tarjetaQueAnoto: null })
      expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/torneo/copa-a/en-vivo')
    })

    it('mismo torneo: hoy juega y la tarjeta de mañana la anota → hoy (en vivo), no el scorer de mañana', () => {
      const t = { slug: 'copa-a', nombre: 'Copa A', status: 'in_progress', evento: null }
      const hoy = r({ id: 'zz-hoy', codigo: 'A-J', anoto: false, torneo: t })
      const manana = r({ id: 'aa-man', codigo: 'A-M', anoto: true, fecha: '2026-12-10', torneo: t })
      const vm = armarResumenVM(datos({ rondasEnJuego: ok([manana, hoy]) }), AHORA).enJuego
      expect(vm).toMatchObject({ tipo: 'torneo', slug: 'copa-a', tarjetaQueAnoto: null })
      // Solo la de mañana: esa sí (no hay otra cosa que jugar).
      const solo = armarResumenVM(datos({ rondasEnJuego: ok([manana]) }), AHORA).enJuego
      expect(solo).toMatchObject({ tipo: 'torneo', slug: 'copa-a', tarjetaQueAnoto: 'A-M' })
    })
  })

  it('tarjeta de grupo sin anotador único (cada uno anota su fila): «Ir» a su /score, no al en vivo', () => {
    const fila = r({ id: 'g1', codigo: 'GRP1', anoto: false, anotaSuFila: true, formatoJuego: 'stroke_play', torneo: { slug: 'lb-open', nombre: 'LB Open 2026', status: 'in_progress', evento: null } })
    const vm = armarResumenVM(datos({ rondasEnJuego: ok([fila]) }), AHORA).enJuego
    expect(vm).toMatchObject({ tipo: 'torneo', nombre: 'LB Open 2026', tarjetaQueAnoto: null, tarjetaDeSuFila: 'GRP1' })
    expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/ronda-libre/GRP1/score')
    // Elegido el torneo (inscrito y en curso): misma regla.
    const torneos = ok([torneo({ status: 'in_progress', date_start: '2026-12-09', slug: 'lb-open' })])
    const porTorneo = armarResumenVM(datos({ rondasEnJuego: ok([fila]), torneosQueJuego: torneos }), AHORA).enJuego
    expect(porTorneo.estado === 'ok' && rutaDeEnJuego(porTorneo)).toBe('/ronda-libre/GRP1/score')
  })

  it('ronda libre común sin admin_mode: «Ir» al /score de su fila', () => {
    const vm = armarResumenVM(datos({ rondasEnJuego: ok([r({ anotaSuFila: true, formatoJuego: 'stroke_play' })]) }), AHORA).enJuego
    expect(vm).toMatchObject({ tipo: 'ronda', anoto: false, anotaSuFila: true })
    expect(vm.estado === 'ok' && rutaDeEnJuego(vm)).toBe('/ronda-libre/ABC/score')
  })

  it('una ronda en curso abandonada (de hace días) no está en juego', () => {
    expect(armarResumenVM(datos({ rondasEnJuego: ok([r({ fecha: '2026-12-01' })]) }), AHORA).enJuego).toEqual({ estado: 'nada' })
  })

  it('nada en juego pero una fuente cayó: error (no se sabe), y lo leído igual se ofrece', () => {
    expect(armarResumenVM(datos({ rondasEnJuego: KO }), AHORA).enJuego).toEqual({ estado: 'error' })
    expect(armarResumenVM(datos({ torneosQueJuego: KO, rondasEnJuego: ok([r({})]) }), AHORA).enJuego).toMatchObject({ estado: 'ok', tipo: 'ronda' })
  })

  it('la pestaña Rondas lleva la misma franja', () => {
    const d = datos({ rondasEnJuego: ok([r({})]) })
    expect(armarRondasVM(d, AHORA).enJuego).toEqual(armarResumenVM(d, AHORA).enJuego)
  })
})

describe('Resumen — próximo torneo', () => {
  it('el más cercano por fecha, con «Mañana»', () => {
    const vm = armarResumenVM(datos({ torneosQueJuego: ok([torneo({ id: 'T9', date_start: '2026-12-14' }), torneo()]) }), AHORA)
    expect(vm.proximoTorneo).toMatchObject({ estado: 'ok', id: 'T1', etiquetaDias: 'Mañana', club: { nombre: 'C.G. Los Leones', monograma: 'LL' }, estadoDelTorneo: 'por_jugar' })
  })

  it('sin torneo próximo: ninguno (la sección se oculta); lectura caída: error', () => {
    expect(armarResumenVM(datos(), AHORA).proximoTorneo).toEqual({ estado: 'ninguno' })
    expect(armarResumenVM(datos({ torneosQueJuego: KO }), AHORA).proximoTorneo).toEqual({ estado: 'error' })
  })
})

describe('Rondas', () => {
  it('una parcial cargada solo con el total (sin hoyo a hoyo, sin bucket): sus hoyos salen de holes_played y se rotula', () => {
    const soloTotal = ronda({ id: 'p12', tarjeta: [], scores: [], pares: [], bucket: null, holes_played: 12, total_gross: 58, fueraDePromedios: 'parcial', vsPar: null })
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [soloTotal], paraIndice: [] }) }), AHORA)
    if (vm.lista.estado !== 'ok') throw new Error('la lista debía cargar')
    const fila = vm.lista.porFiltro.todas[0].rondas[0]
    expect(fila).toMatchObject({ id: 'p12', hoyos: 12, gross: 58, fueraDePromedios: 'parcial' })
  })

  const dieciocho = (i: number, vsPar: number) => ronda({ id: `a${i}`, played_at: `2026-11-${String(10 + i).padStart(2, '0')}`, vsPar, total_gross: 72 + vsPar })
  const nueve = (i: number, vsPar: number) => ronda({ id: `n${i}`, played_at: `2026-10-${String(10 + i).padStart(2, '0')}`, bucket: 9, vsPar, total_gross: 36 + vsPar, tarjeta: Array(9).fill(4), pares: Array(9).fill(4) })

  it('total = todas las filas (sin tope de 50), récord = mejor vs par, filtros 18/9', () => {
    const muchas = Array.from({ length: 60 }, (_, i) => ronda({ id: `m${i}`, played_at: '2026-09-01', vsPar: 20 }))
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [dieciocho(1, 8), dieciocho(2, 15), nueve(1, 2), ...muchas], paraIndice: [] }) }), AHORA)
    if (vm.lista.estado !== 'ok') throw new Error('esperaba ok')
    expect(vm.lista.total).toBe(63)
    expect(vm.lista.record18).toMatchObject({ score: 80, vsPar: 8, roundId: 'a1', fecha: '2026-11-11', club: { nombre: 'C.G. Los Leones', monograma: 'LL' } })
    expect(vm.lista.record9).toMatchObject({ score: 38, vsPar: 2, roundId: 'n1' })
    const ids = (f: 'todas' | '18' | '9') => vm.lista.estado === 'ok' ? vm.lista.porFiltro[f].flatMap((m) => m.rondas.map((r) => r.id)) : []
    expect(ids('todas')).toHaveLength(63)
    expect(ids('9')).toEqual(['n1'])
    expect(ids('18')).not.toContain('n1')
    expect(vm.lista.porFiltro.todas.map((m) => m.mes)).toEqual(['2026-11', '2026-10', '2026-09'])
  })

  it('con una sola ronda, el récord ES esa ronda: mismo score, vs par, fecha, club e id que su fila (prod 9-dic: 88 en Los Leones)', () => {
    const tarjeta = [5, 4, 6, 5, 4, 5, 6, 3, 5, 5, 4, 6, 5, 4, 5, 6, 4, 6]
    for (const unica of [
      ronda({ id: 'u1', course_name: 'C.G. Los Leones - Los Leones (VARONES)', played_at: '2026-12-08', tarjeta, total_gross: 88, vsPar: 16, clubIdFedegolf: 5 }),
      ronda({ id: 'u9', played_at: '2026-11-15', tarjeta: tarjeta.slice(0, 9), total_gross: 43, holes_played: 9, bucket: 9, vsPar: 7 }),
    ]) {
      const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [unica], paraIndice: [] }) }), AHORA)
      if (vm.lista.estado !== 'ok') throw new Error('la lista debía cargar')
      const fila = vm.lista.porFiltro.todas[0].rondas[0]
      const record = unica.bucket === 18 ? vm.lista.record18 : vm.lista.record9
      expect(vm.lista.total).toBe(1)
      expect(record).toEqual({ score: fila.gross, vsPar: fila.vsPar, fecha: fila.fecha, roundId: fila.id, club: fila.club })
      expect(unica.bucket === 18 ? vm.lista.record9 : vm.lista.record18).toBeNull()
    }
  })

  it('el récord muestra el club OFICIAL por el id FedeGolf de su cancha, no el nombre crudo', () => {
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [ronda({ course_name: 'Cancha rara', clubIdFedegolf: 5 })], paraIndice: [] }) }), AHORA)
    expect(vm.lista.estado === 'ok' && vm.lista.record18?.club.nombre).toBe('C.G. Los Leones')
  })

  it('una ronda fuera de números no muestra vs par en la lista', () => {
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [ronda({ fueraDePromedios: 'bola_compartida' })], paraIndice: [] }) }), AHORA)
    expect(vm.lista.estado === 'ok' && vm.lista.porFiltro.todas[0].rondas[0].vsPar).toBeNull()
  })

  it('la fila lleva el formato y por qué no cuenta: scramble (del equipo), match play y parcial (sus hoyos marcados)', () => {
    const scramble = ronda({ id: 's', formatoJuego: 'scramble', fueraDePromedios: 'bola_compartida', total_gross: 64 })
    const match = ronda({ id: 'm', played_at: '2026-12-05', formatoJuego: 'match_play', modoJuego: 'neto', fueraDePromedios: 'match_play' })
    const tarjeta = [...Array.from({ length: 12 }, () => 5), ...Array.from({ length: 6 }, () => null)]
    const parcial = ronda({ id: 'p', played_at: '2026-12-04', tarjeta, bucket: null, fueraDePromedios: 'parcial', total_gross: 60, vsPar: null })
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [scramble, match, parcial], paraIndice: [] }) }), AHORA)
    if (vm.lista.estado !== 'ok') throw new Error('esperaba ok')
    const porId = Object.fromEntries(vm.lista.porFiltro.todas[0].rondas.map((r) => [r.id, r]))
    expect(porId.s).toMatchObject({ formatoJuego: 'scramble', fueraDePromedios: 'bola_compartida', gross: 64, hoyos: 18, vsPar: null })
    expect(porId.m).toMatchObject({ formatoJuego: 'match_play', modoJuego: 'neto', fueraDePromedios: 'match_play', vsPar: null })
    expect(porId.p).toMatchObject({ fueraDePromedios: 'parcial', hoyos: 12, gross: 60 })
    // Ninguna de las tres es récord: no son un score tuyo contra el par.
    expect(vm.lista.record18).toBeNull()
  })

  it('el total es exactamente las filas de «Todas», también con rondas sin hoyos conocidos (bucket null)', () => {
    const rara = ronda({ id: 'x', bucket: null })
    const vm = armarRondasVM(datos({ rondas: ok({ normalizadas: [ronda(), rara], paraIndice: [] }) }), AHORA)
    if (vm.lista.estado !== 'ok') throw new Error('esperaba ok')
    const filas = (f: 'todas' | '18' | '9') => vm.lista.estado === 'ok' ? vm.lista.porFiltro[f].reduce((n, m) => n + m.rondas.length, 0) : -1
    expect(filas('todas')).toBe(vm.lista.total)
    expect(filas('18') + filas('9')).toBe(1)
  })

  it('cabecera del mes: sin año el año en curso (en Chile), con año los anteriores', () => {
    expect(rotuloDelMes('2026-12', AHORA)).toBe('Diciembre')
    expect(rotuloDelMes('2025-12', AHORA)).toBe('Diciembre 2025')
    // 31-dic 23:30 en Chile ya es 1-ene en UTC: manda Chile.
    expect(rotuloDelMes('2026-12', new Date('2027-01-01T02:30:00Z'))).toBe('Diciembre')
  })

  it('sin rondas: total 0 y listas vacías; caídas: error', () => {
    const vacio = armarRondasVM(datos({ rondas: ok({ normalizadas: [], paraIndice: [] }) }), AHORA)
    expect(vacio.lista).toMatchObject({ estado: 'ok', total: 0, record18: null, record9: null, porFiltro: { todas: [], 18: [], 9: [] } })
    expect(armarRondasVM(datos({ rondas: KO }), AHORA).lista).toEqual({ estado: 'error' })
  })
})

describe('Torneos', () => {
  it('Juegas (vivos, por fecha) / Organizas (con inscritos) / Terminados (sin repetir)', () => {
    const fin = torneo({ id: 'F1', status: 'closed', date_start: '2026-11-01' })
    const vm = armarTorneosVM(datos({
      torneosQueJuego: ok([torneo({ id: 'T2', date_start: '2026-12-14' }), torneo(), fin]),
      torneosQueOrganizo: ok([torneo({ id: 'O1', players: [{ status: 'approved' }, { status: 'approved' }, { status: 'pending' }] }), fin]),
    }), AHORA)
    expect(vm.juegas.estado === 'ok' && vm.juegas.torneos.map((t) => [t.id, t.etiquetaDias])).toEqual([['T1', 'Mañana'], ['T2', 'En 5 días']])
    expect(vm.organizas).toMatchObject({ estado: 'ok', filas: [{ tipo: 'torneo', torneo: { id: 'O1', inscritos: 2, etiqueta: 'Inscripciones abiertas' } }] })
    expect(vm.terminados).toMatchObject({ estado: 'ok', torneos: [{ id: 'F1', estadoDelTorneo: 'finalizado' }] })
  })

  it('un torneo que pasó su fecha sin iniciarse (vencido) sigue en Juegas, «Sin iniciar»; no está en juego ni es el próximo', () => {
    const vencido = torneo({ id: 'V1', status: 'open', date_start: '2026-12-01' })
    const d = datos({ torneosQueJuego: ok([vencido]) })
    const vm = armarTorneosVM(d, AHORA)
    expect(vm.juegas).toMatchObject({ estado: 'ok', torneos: [{ id: 'V1', estadoDelTorneo: 'vencido', etiqueta: 'Sin iniciar', etiquetaDias: null }] })
    expect(estadoEnJuegas(vm.juegas.estado === 'ok' ? vm.juegas.torneos[0] : juegaVacio)).toEqual({ texto: 'Sin iniciar', destacado: false })
    expect(vm.terminados).toEqual({ estado: 'ok', torneos: [] })
    const resumen = armarResumenVM(d, AHORA)
    expect(resumen.enJuego).toEqual({ estado: 'nada' })
    expect(resumen.proximoTorneo).toEqual({ estado: 'ninguno' })
  })

  it('orden de Juegas: en curso → por jugar por fecha → vencidos al final', () => {
    const vm = armarTorneosVM(datos({ torneosQueJuego: ok([
      torneo({ id: 'V-viejo', status: 'open', date_start: '2026-11-20' }),
      torneo({ id: 'P-lejos', status: 'open', date_start: '2026-12-20' }),
      torneo({ id: 'V-reciente', status: 'open', date_start: '2026-12-05' }),
      torneo({ id: 'C', status: 'in_progress', date_start: '2026-12-09' }),
      torneo({ id: 'P-cerca', status: 'open', date_start: '2026-12-12' }),
    ]) }), AHORA)
    expect(vm.juegas.estado === 'ok' && vm.juegas.torneos.map((t) => [t.id, t.estadoDelTorneo])).toEqual([
      ['C', 'en_curso'], ['P-cerca', 'por_jugar'], ['P-lejos', 'por_jugar'], ['V-viejo', 'vencido'], ['V-reciente', 'vencido'],
    ])
  })

  it('sin terminados: lista vacía (no error)', () => {
    expect(armarTorneosVM(datos(), AHORA)).toEqual({
      juegas: { estado: 'ok', torneos: [] }, organizas: { estado: 'ok', filas: [] }, terminados: { estado: 'ok', torneos: [] },
    })
  })

  it('Juegas trae la etiqueta del jugador (badgeDelTorneo, la de la ficha): «En vivo» si se juega', () => {
    const vm = armarTorneosVM(datos({
      torneosQueJuego: ok([torneo({ id: 'A' }), torneo({ id: 'B', status: 'in_progress', date_start: '2026-12-09' })]),
    }), AHORA)
    expect(vm.juegas.estado === 'ok' && vm.juegas.torneos.map((t) => [t.id, t.etiqueta])).toEqual([['B', 'En vivo'], ['A', 'Inscripciones abiertas']])

  })

  it('Organizas: los dos torneos de un evento de dos formatos van en UNA fila, a la portada', () => {
    const vm = armarTorneosVM(datos({
      torneosQueOrganizo: ok([
        torneo({ id: 'R', name: 'LB Open 2026 — Ryder' }), torneo({ id: 'S', name: 'Suelto' }), torneo({ id: 'P', name: 'LB Open 2026 — Padre-Hijo' }),
      ]),
      eventosQueOrganizo: ok([{ id: 'E', slug: 'lb-open', nombre: 'LB Open 2026', torneo_primero: 'R', torneo_segundo: 'P' }]),
    }), AHORA)
    expect(vm.organizas).toEqual({
      estado: 'ok',
      filas: [
        { tipo: 'evento', evento: { id: 'E', slug: 'lb-open', nombre: 'LB Open 2026', formatos: ['Ryder', 'Padre-Hijo'], etiqueta: 'Inscripciones abiertas' } },
        expect.objectContaining({ tipo: 'torneo', torneo: expect.objectContaining({ id: 'S' }) }),
      ],
    })
  })

  it('Organizas: sin la lista de eventos, los torneos se listan sueltos (no error)', () => {
    const vm = armarTorneosVM(datos({ torneosQueOrganizo: ok([torneo({ id: 'R' })]), eventosQueOrganizo: KO }), AHORA)
    expect(vm.organizas).toMatchObject({ estado: 'ok', filas: [{ tipo: 'torneo', torneo: { id: 'R' } }] })
  })

  it('un torneo sin fecha no dice «Hoy»', () => {
    const vm = armarTorneosVM(datos({ torneosQueJuego: ok([torneo({ date_start: null })]) }), AHORA)
    expect(vm.juegas.estado === 'ok' && vm.juegas.torneos[0].etiquetaDias).toBeNull()
  })

  it('cada lista cae con su lectura; Terminados necesita las dos', () => {
    const sinJuego = armarTorneosVM(datos({ torneosQueJuego: KO }), AHORA)
    expect(sinJuego).toMatchObject({ juegas: { estado: 'error' }, organizas: { estado: 'ok' }, terminados: { estado: 'error' } })
    const sinOrganizo = armarTorneosVM(datos({ torneosQueOrganizo: KO }), AHORA)
    expect(sinOrganizo).toMatchObject({ juegas: { estado: 'ok' }, organizas: { estado: 'error' }, terminados: { estado: 'error' } })
  })
})

describe('club oficial por id FedeGolf en tarjetas, en juego y torneos', () => {
  it('tarjeta FedeGolf, ronda en juego y torneo usan el id del club', () => {
    const d = datos({
      tarjetasFedegolf: ok([{ id: 't1', course_name: 'Cancha rara', course_id: 'c1', played_at: '2026-11-15', total_gross: 98, diferencial: 20.5, holes_played: 18, tee_color: null, clubIdFedegolf: 5 }]),
      rondasEnJuego: ok([{ id: 'rl1', codigo: 'ABC', courseName: 'Cancha rara', fecha: '2026-12-09', estado: 'en_curso', anoto: true, anotaSuFila: false, torneo: null, formatoJuego: null, holes: 18, clubIdFedegolf: 5 }]),
      torneosQueJuego: ok([torneo({ courses: { nombre: 'Cancha rara', fedegolf_club_id: 5 } })]),
    })
    const vm = armarResumenVM(d, AHORA)
    expect(vm.fedegolf.estado === 'ok' && vm.fedegolf.tarjetas.estado === 'ok' && vm.fedegolf.tarjetas.filas[0].club.nombre).toBe('C.G. Los Leones')
    expect(vm.enJuego).toMatchObject({ tipo: 'ronda', club: { nombre: 'C.G. Los Leones' } })
    expect(vm.proximoTorneo).toMatchObject({ estado: 'ok', club: { nombre: 'C.G. Los Leones' } })
  })
})

describe('inscripción del usuario (players.status)', () => {
  const enCurso = { status: 'in_progress', date_start: '2026-12-09' }

  it.each(['pending', 'waitlist'])('%s: se lista en Juegas, pero no es en juego, próximo ni terminado', (estado) => {
    const fin = torneo({ id: 'F1', status: 'closed', date_start: '2026-11-01', miInscripcion: estado })
    const d = datos({ torneosQueJuego: ok([torneo({ ...enCurso, miInscripcion: estado }), fin]) })
    const resumen = armarResumenVM(d, AHORA)
    expect(resumen.enJuego).toEqual({ estado: 'nada' })
    expect(resumen.proximoTorneo).toEqual({ estado: 'ninguno' })
    const torneos = armarTorneosVM(d, AHORA)
    expect(torneos.juegas).toMatchObject({ estado: 'ok', torneos: [{ id: 'T1', miInscripcion: estado }] })
    expect(torneos.terminados).toEqual({ estado: 'ok', torneos: [] })
  })

  it('aprobado: en juego y próximo', () => {
    const resumen = armarResumenVM(datos({ torneosQueJuego: ok([torneo(enCurso)]) }), AHORA)
    expect(resumen.enJuego).toMatchObject({ tipo: 'torneo', id: 'T1' })
    expect(resumen.proximoTorneo).toMatchObject({ estado: 'ok', id: 'T1', miInscripcion: 'approved' })
  })
})
