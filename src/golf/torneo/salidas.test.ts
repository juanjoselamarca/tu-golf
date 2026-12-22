import { describe, expect, it } from 'vitest'
import { cuantasSalidas, mismaSalida, seAnotanJuntas, gruposPorSalidaPorDefecto, horasDeSalida, horasParaLosSinHora, intervaloDeSalida, salidaSinCuentas, minutosDeInicio, puedeAnotarElGrupo, cuentaQueNoJuega, horaDeInicio, unidadDelGrupo, nombreDelSiguienteGrupo, ordenDelSiguienteGrupo, homonimoDeOtraSalida, motivoParaNoAnotarElGrupo, nombreComparable, motivoImpideAnotar, COPY_JUEGA_EN_OTRA_SALIDA, COPY_FALTA_LA_HORA_DE_SALIDA, COPY_SIN_HORA_DE_SALIDA, horaDelGrupoNuevo, salidasPorHora, hayHoraDeSalida } from './salidas'

describe('unidadDelGrupo', () => {
  it('match play manda sobre equipo; sin ninguno es grupo', () => {
    expect(unidadDelGrupo(true, false)).toEqual({ uno: 'match', varios: 'matches' })
    expect(unidadDelGrupo(true, true).uno).toBe('match')
    expect(unidadDelGrupo(false, true)).toEqual({ uno: 'equipo', varios: 'equipos' })
    expect(unidadDelGrupo(false, false)).toEqual({ uno: 'grupo', varios: 'grupos' })
  })

  it('un equipo de 2 es una pareja; de 3 o 4, equipo; el tamaño no cambia match ni grupo', () => {
    expect(unidadDelGrupo(false, true, 2)).toEqual({ uno: 'pareja', varios: 'parejas' })
    expect(unidadDelGrupo(false, true, 4)).toEqual({ uno: 'equipo', varios: 'equipos' })
    expect(unidadDelGrupo(false, true, null).uno).toBe('equipo')
    expect(unidadDelGrupo(true, true, 2).uno).toBe('match')
    expect(unidadDelGrupo(false, false, 2).uno).toBe('grupo')
    expect(nombreDelSiguienteGrupo(['Equipo 1', 'Equipo 2'], 'pareja')).toBe('Pareja 3')
  })
})

const T = '2026-12-10T12:00:00+00:00'

describe('mismaSalida', () => {
  it('misma hora conocida: misma salida', () => {
    expect(mismaSalida(T, T)).toBe(true)
  })
  it('horas distintas: salidas distintas', () => {
    expect(mismaSalida(T, '2026-12-10T12:10:00+00:00')).toBe(false)
  })
  it('sin hora (null o undefined) nunca es la misma salida, ni siquiera entre dos sin hora', () => {
    expect(mismaSalida(null, null)).toBe(false)
    expect(mismaSalida(undefined, undefined)).toBe(false)
    expect(mismaSalida(T, null)).toBe(false)
    expect(mismaSalida(null, T)).toBe(false)
  })
})

describe('seAnotanJuntas', () => {
  const base = { teeTime: T, hoyoInicio: 1, holes: 9 }
  it('misma salida y mismos hoyos: juntas', () => {
    expect(seAnotanJuntas(base, { ...base })).toBe(true)
  })
  it('otro hoyo de inicio u otra cantidad de hoyos: separadas', () => {
    expect(seAnotanJuntas(base, { ...base, hoyoInicio: 10 })).toBe(false)
    expect(seAnotanJuntas(base, { ...base, holes: 18 })).toBe(false)
  })
  it('sin hora de salida: separadas', () => {
    expect(seAnotanJuntas({ ...base, teeTime: null }, { ...base, teeTime: null })).toBe(false)
  })
})

describe('horasDeSalida', () => {
  it('de a uno por salida: cada grupo parte un intervalo después', () => {
    expect(horasDeSalida(3, '08:00', 10, 1)).toEqual(['08:00', '08:10', '08:20'])
  })
  it('de a dos por salida: los dos matches comparten hora (se anotan en una pantalla)', () => {
    expect(horasDeSalida(5, '08:00', 10, 2)).toEqual(['08:00', '08:00', '08:10', '08:10', '08:20'])
  })
  it('pasa de hora y rellena con cero', () => {
    expect(horasDeSalida(3, '09:50', 8, 1)).toEqual(['09:50', '09:58', '10:06'])
  })
  it('un «por salida» inválido cuenta como uno', () => {
    expect(horasDeSalida(2, '08:00', 10, 0)).toEqual(['08:00', '08:10'])
    expect(horasDeSalida(2, '08:00', 10, Number.NaN)).toEqual(['08:00', '08:10'])
  })
})

describe('gruposPorSalidaPorDefecto', () => {
  it('match play: dos matches por salida', () => {
    expect(gruposPorSalidaPorDefecto('match_play', 2)).toBe(2)
  })
  it('parejas de una sola bola: dos parejas por salida; equipos de 4, uno', () => {
    expect(gruposPorSalidaPorDefecto('scramble', 2)).toBe(2)
    expect(gruposPorSalidaPorDefecto('scramble', 4)).toBe(1)
  })
  it('juego individual: el grupo ya es la salida', () => {
    expect(gruposPorSalidaPorDefecto('stroke_play', 2)).toBe(1)
    expect(gruposPorSalidaPorDefecto(null, 2)).toBe(1)
  })
})

describe('nombreDelSiguienteGrupo / ordenDelSiguienteGrupo', () => {
  it('sigue al mayor número con esa palabra, sin repetir tras borrar', () => {
    expect(nombreDelSiguienteGrupo([], 'match')).toBe('Match 1')
    expect(nombreDelSiguienteGrupo(['Match 1', 'Match 2', 'Match 5'], 'match')).toBe('Match 6')
    expect(nombreDelSiguienteGrupo(['match 3', 'Los Tigres'], 'match')).toBe('Match 4')
    expect(nombreDelSiguienteGrupo(['Los Tigres', 'Las Águilas'], 'equipo')).toBe('Equipo 3')
    expect(nombreDelSiguienteGrupo(['Match 1b'], 'match')).toBe('Match 2')
  })
  it('el orden queda al final aunque haya huecos o repetidos', () => {
    expect(ordenDelSiguienteGrupo([])).toBe(0)
    expect(ordenDelSiguienteGrupo([0, 2, 3, 4, 5, 5])).toBe(6)
    expect(ordenDelSiguienteGrupo([null, 1])).toBe(2)
  })
})

describe('cuantasSalidas', () => {
  it('agrupa por hora conocida; un grupo sin hora es una salida aparte; sin ninguna hora, null', () => {
    expect(cuantasSalidas(['08:00', '08:00', '08:10', '08:20', '08:20'])).toBe(3)
    expect(cuantasSalidas(['08:00', null, null])).toBe(3)
    expect(cuantasSalidas([null, undefined])).toBeNull()
    expect(cuantasSalidas([])).toBeNull()
  })
})

describe('horasParaLosSinHora', () => {
  it('llegan 2 tarde: los 6 con hora la conservan; los nuevos van después de la última salida', () => {
    const horas = ['08:00', '08:00', '08:10', '08:10', '08:20', '08:20', null]
    expect(horasParaLosSinHora(horas, '08:00', 10, 2)).toEqual([null, null, null, null, null, null, '08:30'])
  })
  it('la última salida con cupo se llena primero', () => {
    expect(horasParaLosSinHora(['08:00', '08:00', '08:10', null, null], '07:00', 10, 2)).toEqual([null, null, null, '08:10', '08:20'])
  })
  it('sin ninguna hora: desde el inicio, como horasDeSalida', () => {
    expect(horasParaLosSinHora([null, null, null], '08:00', 10, 2)).toEqual(horasDeSalida(3, '08:00', 10, 2))
  })
  it('todos con hora: nada cambia', () => {
    expect(horasParaLosSinHora(['09:00', '08:00'], '08:00', 10, 1)).toEqual([null, null])
  })
})

describe('horaDelGrupoNuevo (agregar un match a mano, inbox Juanjo 09-dic)', () => {
  it('el segundo match a mano sale con el primero: misma salida, igual que el armado aleatorio', () => {
    expect(horaDelGrupoNuevo(['12:00'], '08:00', 10, 2)).toBe('12:00')
    expect(horaDelGrupoNuevo(['12:00', '12:00'], '08:00', 10, 2)).toBe('12:10')
  })
  it('el primero de todos sale a la hora de inicio; los sin hora no cuentan', () => {
    expect(horaDelGrupoNuevo([], '09:30', 10, 2)).toBe('09:30')
    expect(horaDelGrupoNuevo([null, null], '09:30', 10, 2)).toBe('09:30')
    expect(horaDelGrupoNuevo([null, '12:00'], '08:00', 10, 2)).toBe('12:00')
  })
  it('un grupo por salida (stroke play): cada uno, una salida nueva', () => {
    expect(horaDelGrupoNuevo(['08:00'], '08:00', 10, 1)).toBe('08:10')
  })
})

describe('intervalo vacío, 0 o NaN', () => {
  it('usa 10 min: nunca «NaN:NaN» ni todos a la misma hora', () => {
    for (const malo of [0, -5, Number.NaN, null, undefined]) expect(intervaloDeSalida(malo)).toBe(10)
    expect(intervaloDeSalida(7.9)).toBe(7)
    expect(horasDeSalida(3, '08:00', 0, 1)).toEqual(['08:00', '08:10', '08:20'])
    expect(horasDeSalida(2, '08:00', Number.NaN, 1)).toEqual(['08:00', '08:10'])
    expect(horasParaLosSinHora(['08:00', null, null], '08:00', Number.NaN, 1)).toEqual([null, '08:10', '08:20'])
    expect(horasParaLosSinHora([null, null], '08:00', 0, 1)).toEqual(['08:00', '08:10'])
  })
})

describe('mismaSalida compara el instante, no el texto', () => {
  it('la hora calculada (ISO con Z) y la leída de la base (+00:00) son la misma salida', () => {
    expect(mismaSalida('2026-12-10T11:00:00.000Z', '2026-12-10T11:00:00+00:00')).toBe(true)
    expect(mismaSalida('2026-12-10T11:00:00.000Z', '2026-12-10T11:10:00+00:00')).toBe(false)
    expect(mismaSalida('basura', 'basura2')).toBe(false)
    expect(mismaSalida(null, null)).toBe(false)
  })
})

describe('salidaSinCuentas (fuente única de «nadie tiene cuenta»)', () => {
  const H = '2026-12-10T11:00:00+00:00'
  const g = (id: string, ids: string[], tee: string | null = H) => ({ id, tee_time: tee, players: ids.map((player_id) => ({ player_id })) })
  it('solo cuenta un aprobado con user_id; la salida entera, no solo el grupo', () => {
    const grupos = [g('1', ['a']), g('2', ['b']), g('3', ['c'], null)]
    const sin = [{ id: 'a', user_id: null, status: 'approved' }, { id: 'b', user_id: 'u-b', status: 'pending' }, { id: 'c', user_id: null, status: 'approved' }]
    expect(salidaSinCuentas(grupos, '1', sin, 'org')).toBe(true)
    expect(salidaSinCuentas(grupos, '1', [...sin.slice(0, 1), { id: 'b', user_id: 'u-b', status: 'approved' }], 'org')).toBe(false)
    expect(salidaSinCuentas(grupos, '3', sin, 'org')).toBe(true)
    expect(salidaSinCuentas(grupos, 'x', sin, 'org')).toBe(false)
  })
  it('solo el organizador tiene cuenta (juega en la salida) → true: «Anota el organizador» sigue a mano', () => {
    const grupos = [g('1', ['a', 'o'])]
    const inscritos = [{ id: 'a', user_id: null, status: 'approved' }, { id: 'o', user_id: 'org', status: 'approved' }]
    expect(salidaSinCuentas(grupos, '1', inscritos, 'org')).toBe(true)
    expect(salidaSinCuentas(grupos, '1', inscritos, null)).toBe(false)
  })
})

describe('hora de inicio vacía o mal escrita (nunca «NaN:NaN»)', () => {
  it('vacía, basura o fuera de rango → 08:00; válida se respeta', () => {
    for (const malo of ['', '  ', 'abc', '25:00', '07:75', '7', null, undefined]) expect(minutosDeInicio(malo)).toBe(8 * 60)
    expect(minutosDeInicio('07:30')).toBe(7 * 60 + 30)
    expect(minutosDeInicio('7:05:00')).toBe(7 * 60 + 5)
    expect(horaDeInicio('')).toBe('08:00')
    expect(horaDeInicio('7:05')).toBe('07:05')
  })
  it('horasDeSalida y horasParaLosSinHora parten a las 08:00 con el campo vacío', () => {
    expect(horasDeSalida(3, '', 10, 1)).toEqual(['08:00', '08:10', '08:20'])
    expect(horasParaLosSinHora([null, null], '', 10, 1)).toEqual(['08:00', '08:10'])
  })
})


describe('puedeAnotarElGrupo (fuente única de quién anota una salida)', () => {
  const T2 = '2026-12-10T12:10:00+00:00'
  const g1 = { tee_time: T, players: [{ player_id: 'a' }, { player_id: 'b' }] }
  const g2 = { tee_time: T, players: [{ player_id: 'c' }] }
  const g3 = { tee_time: T2, players: [{ player_id: 'd' }, { player_id: 'e' }] }
  const grupos = [g1, g2, g3]
  const cuentaDe = new Map<string, string | null>([['a', 'u-a'], ['b', null], ['c', 'u-c'], ['d', 'u-d'], ['e', null]])
  it('un jugador anota su salida (su grupo o uno a la misma hora), no otra', () => {
    expect(puedeAnotarElGrupo(g1, grupos, cuentaDe, 'u-a', 'org')).toBe(true)
    expect(puedeAnotarElGrupo(g1, grupos, cuentaDe, 'u-c', 'org')).toBe(true)
    expect(puedeAnotarElGrupo(g1, grupos, cuentaDe, 'u-d', 'org')).toBe(false)
  })
  it('el organizador y una cuenta que no juega anotan cualquier salida', () => {
    expect(puedeAnotarElGrupo(g3, grupos, cuentaDe, 'org', 'org')).toBe(true)
    expect(puedeAnotarElGrupo(g3, grupos, cuentaDe, 'u-padre', 'org')).toBe(true)
    expect(cuentaQueNoJuega(cuentaDe, 'u-padre')).toBe(true)
    expect(cuentaQueNoJuega(cuentaDe, 'u-d')).toBe(false)
  })
})

describe('motivoParaNoAnotarElGrupo / homonimoDeOtraSalida (inscrito a mano sin cuenta)', () => {
  const T1 = '2026-12-12T11:00:00.000Z'
  const T2 = '2026-12-12T11:10:00.000Z'
  const m1 = { id: 'm1', name: 'Match 1', tee_time: T1, players: [{ player_id: 'p1' }] }
  const m2 = { id: 'm2', name: 'Match 2', tee_time: T1, players: [{ player_id: 'p2' }] }
  const m3 = { id: 'm3', name: 'Match 3', tee_time: T2, players: [{ player_id: 'p3' }, { player_id: 'p-mano' }] }
  const grupos = [m1, m2, m3]
  // p-mano es «José Pérez», inscrito a mano sin cuenta: juega en Match 3.
  const cuentaDe = new Map<string, string | null>([['p1', 'u1'], ['p2', 'u2'], ['p3', 'u3'], ['p-mano', null]])
  const sinCuenta = [{ nombre: 'José Pérez', grupo: m3 }]
  const motivo = (grupo: typeof m1, perfil: { id: string; name: string | null }) =>
    motivoParaNoAnotarElGrupo(grupo, grupos, cuentaDe, perfil, 'org', sinCuenta, (g) => g.name)

  it('nombreComparable ignora tildes, mayúsculas y espacios de más', () => {
    expect(nombreComparable('  JOSÉ   pérez ')).toBe('jose perez')
    expect(nombreComparable(null)).toBe('')
  })

  it('la cuenta con el nombre del inscrito sin cuenta de otra salida no puede anotar: se pregunta si es él', () => {
    expect(motivo(m1, { id: 'u-jose', name: 'jose PEREZ' })).toBe('¿Es José Pérez? Juega en Match 3')
  })

  it('si el homónimo juega en la misma salida, sí puede anotarla', () => {
    expect(motivo(m3, { id: 'u-jose', name: 'José Pérez' })).toBeNull()
  })

  it('otro nombre que no juega: puede anotar cualquier salida; el organizador nunca se frena', () => {
    expect(motivo(m1, { id: 'u-padre', name: 'Pedro Pérez' })).toBeNull()
    expect(motivo(m1, { id: 'org', name: 'José Pérez' })).toBeNull()
  })

  it('un jugador con cuenta de otra salida: «Juega en otra salida»; de la misma salida, puede', () => {
    expect(motivo(m1, { id: 'u3', name: 'Tercero' })).toBe(COPY_JUEGA_EN_OTRA_SALIDA)
    expect(motivo(m1, { id: 'u2', name: 'Segundo' })).toBeNull()
  })

  it('un match sin hora (agregado a mano): no se sabe con quién sale; se pide la hora, no «Juega en otra salida»', () => {
    const sinHora = { id: 'm4', name: 'Match 4', tee_time: null, players: [{ player_id: 'p4' }] }
    const conSinHora = [...grupos, sinHora]
    const cuentas = new Map([...cuentaDe, ['p4', 'u4']])
    const m = (g: typeof m1 | typeof sinHora, id: string) => motivoParaNoAnotarElGrupo(g, conSinHora, cuentas, { id, name: 'X' }, 'org', sinCuenta, (x) => x.name)
    // El jugador del Match 1 para el Match 4 sin hora, y el del Match 4 sin hora para el Match 1.
    expect(m(sinHora, 'u1')).toBe(COPY_FALTA_LA_HORA_DE_SALIDA)
    expect(m(m1, 'u4')).toBe(COPY_FALTA_LA_HORA_DE_SALIDA)
    // Ya iniciado (la hora no se edita): sin la instrucción, y también bloquea.
    expect(motivoParaNoAnotarElGrupo(sinHora, conSinHora, cuentas, { id: 'u1', name: 'X' }, 'org', sinCuenta, (x) => x.name, false)).toBe(COPY_SIN_HORA_DE_SALIDA)
    // El de su propio match, sí; el que no juega, también.
    expect(m(sinHora, 'u4')).toBeNull()
    expect(m(sinHora, 'u-padre')).toBeNull()
    // Con hora las dos y distinta, sí es otra salida.
    expect(m(m1, 'u3')).toBe(COPY_JUEGA_EN_OTRA_SALIDA)
  })

  it('un inscrito sin cuenta y sin grupo todavía: se trata como que juega', () => {
    expect(homonimoDeOtraSalida(m1, [{ nombre: 'Ana Soto', grupo: null }], 'Ana Soto')).toEqual({ nombre: 'Ana Soto', grupo: null })
    expect(motivoParaNoAnotarElGrupo(m1, grupos, cuentaDe, { id: 'u-ana', name: 'ana soto' }, 'org', [{ nombre: 'Ana Soto', grupo: null }], (g) => g.name))
      .toBe('¿Es Ana Soto? Juega el torneo')
  })

  it('sin nombre en el perfil no hay homónimo', () => {
    expect(homonimoDeOtraSalida(m1, sinCuenta, '  ')).toBeNull()
  })
})

describe('motivoImpideAnotar', () => {
  it('solo jugar en otra salida impide; el homónimo avisa y se elige igual', () => {
    expect(motivoImpideAnotar(COPY_JUEGA_EN_OTRA_SALIDA)).toBe(true)
    expect(motivoImpideAnotar(COPY_FALTA_LA_HORA_DE_SALIDA)).toBe(true)
    expect(motivoImpideAnotar(COPY_SIN_HORA_DE_SALIDA)).toBe(true)
    expect(motivoImpideAnotar('¿Es José Pérez? Juega en Match 2')).toBe(false)
    expect(motivoImpideAnotar(null)).toBe(false)
  })
})

describe('salidasPorHora', () => {
  const g = (id: string, hora: string | null) => ({ id, hora })
  it('ordena por hora, junta la misma hora y numera (foto 10-dic: 15:10, 15:30, 15:00 desordenado)', () => {
    const s = salidasPorHora([
      g('chadwick', '2026-12-10T18:10:00Z'), g('donoso', '2026-12-10T18:30:00Z'), g('correa', '2026-12-10T18:00:00Z'),
      g('lamarca', '2026-12-10T18:10:00.000+00:00'),
    ], (x) => x.hora)
    expect(s.map((x) => [x.numero, x.grupos.map((y) => y.id)])).toEqual([
      [1, ['correa']], [2, ['chadwick', 'lamarca']], [3, ['donoso']],
    ])
    expect(s[0].hora).toBe('2026-12-10T18:00:00Z')
  })
  it('sin hora: al final, cada grupo su propia salida, en el orden recibido', () => {
    const s = salidasPorHora([g('a', null), g('b', '2026-12-10T12:00:00Z'), g('c', null)], (x) => x.hora)
    expect(s.map((x) => x.grupos.map((y) => y.id))).toEqual([['b'], ['a'], ['c']])
    expect(s.map((x) => x.numero)).toEqual([1, 2, 3])
  })
  it('sin grupos, sin salidas', () => {
    expect(salidasPorHora([], (x: { hora: string | null }) => x.hora)).toEqual([])
  })
})

describe('hayHoraDeSalida', () => {
  const de = (...horas: Array<string | null>) => salidasPorHora(horas.map((hora) => ({ hora })), (x) => x.hora)
  it('ninguna hora (o ilegibles): false → una sola lista sin «Salida N»', () => {
    expect(hayHoraDeSalida(de(null, null))).toBe(false)
    expect(hayHoraDeSalida(de('no-es-hora'))).toBe(false)
    expect(hayHoraDeSalida([])).toBe(false)
  })
  it('con al menos una hora: true', () => {
    expect(hayHoraDeSalida(de(null, '2026-12-10T18:00:00Z'))).toBe(true)
  })
})
