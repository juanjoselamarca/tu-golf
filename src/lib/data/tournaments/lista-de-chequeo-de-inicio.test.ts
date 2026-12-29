import { describe, it, expect } from 'vitest'
import { KNOWN_FORMAT_KEYS } from '@/golf/formats'
import { listaDeChequeoDeInicio } from './lista-de-chequeo-de-inicio'
import { motivoParaNoIniciarDesdeInscritos, type GrupoParaIniciar } from './motivo-para-no-iniciar'

type Inscrito = {
  id: string; user_id: string | null; player_name: string; profiles: { name: string; indice: number | null } | null
  handicap_at_registration: number | null; status: string; category_id?: string | null
}

const jugador = (id: string, o: Partial<Inscrito> = {}): Inscrito => ({
  id, user_id: `u-${id}`, player_name: `J ${id}`, profiles: { name: `J ${id}`, indice: 10 },
  handicap_at_registration: 10, status: 'approved', ...o,
})
const grupo = (name: string, ids: string[], o: Partial<GrupoParaIniciar> = {}): GrupoParaIniciar => ({
  name, ronda_libre_id: null, players: ids.map((player_id) => ({ player_id })), ...o,
})

/** El Ryder del LB Open: 4 jugadores, 2 matches. */
const ryder = () => ({
  format: 'match_play',
  players: ['a', 'b', 'c', 'd'].map((id) => jugador(id)),
  groups: [grupo('Match 1', ['a', 'b']), grupo('Match 2', ['c', 'd'])],
})

const item = (l: ReturnType<typeof listaDeChequeoDeInicio>, clave: string) => l.items.find((i) => i.clave === clave)

/** La copa: dos equipos (categorías). a y c juegan por Juniors; b y d por Seniors. */
const categorias = [{ id: 'jun', name: 'Juniors' }, { id: 'sen', name: 'Seniors' }]
const copa = (equipos: Record<string, string | null> = { a: 'jun', b: 'sen', c: 'jun', d: 'sen' }) => {
  const r = ryder()
  return { ...r, players: r.players.map((p) => ({ ...p, category_id: equipos[p.id] })), torneo: { categorias } }
}

describe('copa por equipos: uno de cada equipo por match', () => {
  it('bien armada: ítem en verde y se puede iniciar', () => {
    const l = listaDeChequeoDeInicio(copa())
    expect(l.motivo).toBeNull()
    expect(item(l, 'equipos_de_la_copa')).toMatchObject({ ok: true, bloquea: false, titulo: 'Un jugador de cada equipo por match' })
  })

  it('dos del mismo equipo en un match: bloquea, nombra el match y manda a Inscritos', () => {
    const l = listaDeChequeoDeInicio(copa({ a: 'jun', b: 'jun', c: 'jun', d: 'sen' }))
    expect(l.motivo).toBe('En "Match 1" juegan dos de Juniors. Cada match es uno de Juniors contra uno de Seniors.')
    expect(item(l, 'equipos_de_la_copa')).toMatchObject({ ok: false, bloquea: true, pestana: 'inscritos', detalle: l.motivo, titulo: 'Revisa los equipos' })
    expect(item(l, 'otro')).toBeUndefined()
  })

  it('un jugador sin equipo: bloquea y lo nombra', () => {
    const l = listaDeChequeoDeInicio(copa({ a: 'jun', b: 'sen', c: null, d: 'sen' }))
    expect(l.motivo).toBe('J c no tiene equipo. Elige si juega por Juniors o por Seniors.')
    // El título vale para los dos casos: el detalle dice cuál es.
    expect(item(l, 'equipos_de_la_copa')).toMatchObject({ bloquea: true, titulo: 'Revisa los equipos', detalle: l.motivo })
  })

  it('match play sin copa (una o tres categorías) o sin categorías leídas: no hay ítem ni bloqueo', () => {
    for (const cats of [undefined, [], [categorias[0]], [...categorias, { id: 'x', name: 'Damas' }]]) {
      const l = listaDeChequeoDeInicio({ ...copa({ a: 'jun', b: 'jun', c: 'jun', d: 'jun' }), torneo: { categorias: cats } })
      expect(l.motivo).toBeNull()
      expect(item(l, 'equipos_de_la_copa')).toBeUndefined()
    }
  })

  it('stroke play con dos categorías no es copa: no bloquea', () => {
    const l = listaDeChequeoDeInicio({ ...copa({ a: 'jun', b: 'jun', c: 'jun', d: 'jun' }), format: 'stroke_play' })
    expect(l.motivo).toBeNull()
  })
})

describe('listaDeChequeoDeInicio', () => {
  it('todo listo: nada bloquea y el resumen cuenta jugadores y matches', () => {
    const l = listaDeChequeoDeInicio(ryder())
    expect(l.motivo).toBeNull()
    expect(l.items.some((i) => i.bloquea)).toBe(false)
    expect(l.resumen).toBe('4 jugadores · 2 matches')
    expect(item(l, 'matches_completos')?.titulo).toBe('2 matches completos')
    expect(item(l, 'todos_en_salida')?.ok).toBe(true)
  })

  it('con horarios, el resumen suma las salidas («· 1 salida» con los 2 matches juntos; «· 2 salidas» separados)', () => {
    const r = ryder()
    const juntos = r.groups.map((g) => ({ ...g, tee_time: '2026-12-10T11:00:00Z' }))
    expect(listaDeChequeoDeInicio({ ...r, groups: juntos }).resumen).toBe('4 jugadores · 2 matches · 1 salida')
    const separados = [{ ...r.groups[0], tee_time: '2026-12-10T11:00:00Z' }, { ...r.groups[1], tee_time: '2026-12-10T11:10:00Z' }]
    expect(listaDeChequeoDeInicio({ ...r, groups: separados }).resumen).toBe('4 jugadores · 2 matches · 2 salidas')
  })

  const conUnoSinIndice = (torneo: object, format = 'match_play') => {
    const r = ryder()
    r.players[0] = jugador('a', { profiles: { name: 'Benjamín Ross', indice: null }, handicap_at_registration: null })
    return listaDeChequeoDeInicio({ ...r, format, hcpCalcMode: 'whs', torneo: { hcpCalcMode: 'whs', ...torneo } })
  }

  it('sin índice, match play neto: bloquea y dice de quién falta', () => {
    const l = conUnoSinIndice({ modoJuego: 'neto' })
    expect(item(l, 'indice_y_tee')).toMatchObject({ ok: false, bloquea: true, pestana: 'inscritos' })
    expect(l.motivo).toBe('Falta el índice de Benjamín Ross · Sin índice no hay golpes para su match')
    expect(l.sinIndiceIds).toEqual([])
  })

  it('sin índice, match play gross: no falta nada', () => {
    const l = conUnoSinIndice({ modoJuego: 'gross' })
    expect(item(l, 'indice_y_tee')).toMatchObject({ ok: true, bloquea: false })
    expect(l.motivo).toBeNull()
  })

  it('sin índice, neto individual: avisa con el nombre y no bloquea', () => {
    const l = conUnoSinIndice({ modoJuego: 'neto' }, 'stroke_play')
    const i = item(l, 'indice_y_tee')!
    expect(i).toMatchObject({ ok: false, bloquea: false, pestana: 'inscritos' })
    expect(i.detalle).toContain('Benjamín Ross')
    expect(l.sinIndiceIds).toEqual(['a'])
    expect(l.motivo).toBeNull()
  })

  it('sin tee sin modo de juego (cuenta como gross): no falta ni bloquea, solo lo nombra', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), sinTeeIds: ['c'] })
    expect(item(l, 'indice_y_tee')).toMatchObject({ ok: true, bloquea: false })
    expect(item(l, 'indice_y_tee')?.detalle).toContain('J c')
  })

  it('un aprobado sin grupo bloquea y lo nombra; un pendiente sin grupo no', () => {
    const r = ryder()
    r.players.push(jugador('e'), jugador('f', { status: 'pending' }))
    const l = listaDeChequeoDeInicio(r)
    expect(item(l, 'todos_en_salida')).toMatchObject({ ok: false, bloquea: true, detalle: 'J e', pestana: 'grupos' })
    expect(l.items.find((i) => i.clave === 'otro')).toBeUndefined()
  })

  it('match de 3 bloquea con el motivo de la fuente única', () => {
    const r = ryder()
    r.players.push(jugador('e'))
    r.groups[1] = grupo('Match 2', ['c', 'd', 'e'])
    const l = listaDeChequeoDeInicio(r)
    expect(item(l, 'matches_completos')).toMatchObject({ bloquea: true, titulo: 'Matches incompletos', pestana: 'grupos' })
    expect(item(l, 'matches_completos')?.detalle).toBe(l.motivo)
  })

  it('sin ningún match armado no dice «0 matches completos»', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), groups: [] })
    expect(item(l, 'matches_completos')).toMatchObject({ ok: false, titulo: 'Sin matches armados', pestana: 'grupos' })
  })

  it('sin ningún anotador no bloquea (cada jugador anota lo suyo); a medias sí', () => {
    expect(item(listaDeChequeoDeInicio(ryder()), 'anotador')).toMatchObject({
      ok: false, bloquea: false, titulo: 'Sin anotador',
      // Dice que se puede iniciar así y cómo elegir uno por match (07-dic: no se sabía si era error).
      detalle: 'Puedes iniciar así: cada jugador anota su tarjeta. Si prefieres que anote uno por match, elígelo en cada match.',
    })
    const r = ryder()
    r.groups[0].anotador_user_id = 'u-a'
    const l = listaDeChequeoDeInicio(r)
    expect(item(l, 'anotador')).toMatchObject({ bloquea: true, titulo: 'Falta anotador', pestana: 'grupos' })
    expect(item(l, 'anotador')?.detalle).toContain('Match 2')
    r.groups[1].anotador_user_id = 'u-c'
    expect(item(listaDeChequeoDeInicio(r), 'anotador')).toMatchObject({ ok: true, bloquea: false })
  })

  it('todos con anotador pero uno no sale con su match: no «falta», se revisa', () => {
    const r = ryder()
    r.groups = [grupo('Match 1', ['a', 'b'], { tee_time: null, anotador_user_id: 'u-a' }), grupo('Match 2', ['c', 'd'], { tee_time: null, anotador_user_id: 'u-a' })]
    const l = listaDeChequeoDeInicio(r)
    expect(item(l, 'anotador')).toMatchObject({ bloquea: true, titulo: 'Revisa el anotador', pestana: 'grupos' })
    expect(item(l, 'anotador')?.detalle).toContain('"Match 2" no sale con ese grupo')
  })

  it('lo que el motivo frena sin ítem propio va en «otro» con el mismo texto', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), torneo: { totalRounds: 2 } })
    expect(item(l, 'otro')).toMatchObject({ bloquea: true, detalle: l.motivo, pestana: null })
  })

  it('la tarjeta incompleta se arregla en «Grupos»: «otro» lleva ahí', () => {
    const r = ryder()
    r.groups = [grupo('Match 1', ['a', 'b'], { ronda_libre_id: 'r1' }), grupo('Match 2', ['c', 'd'])]
    const l = listaDeChequeoDeInicio(r)
    expect(item(l, 'otro')).toMatchObject({ bloquea: true, detalle: l.motivo, pestana: 'grupos' })
  })

  it('sin tee en WHS neto: «Índice y tee» bloquea con el texto del motivo, sin un «otro» repetido', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), hcpCalcMode: 'whs', sinTeeIds: ['d'], torneo: { hcpCalcMode: 'whs', modoJuego: 'neto' } })
    expect(l.motivo).toBe('Falta el tee de J d · Sin tee no hay HCP para su match')
    expect(item(l, 'indice_y_tee')).toMatchObject({ bloquea: true, detalle: l.motivo, pestana: 'inscritos' })
    expect(l.motivoSinTee).toBe(l.motivo)
    expect(item(l, 'otro')).toBeUndefined()
  })

  it('sin tee en gross: el ítem queda ok, no bloquea, dice «Índice de todos» y lo nombra en gris (decisión 18-dic)', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), hcpCalcMode: 'whs', sinTeeIds: ['d'], torneo: { hcpCalcMode: 'whs', modoJuego: 'gross' } })
    expect(l.motivo).toBeNull()
    expect(item(l, 'indice_y_tee')).toMatchObject({ ok: true, bloquea: false, titulo: 'Índice de todos', detalle: 'Sin tee: J d · juega con la tarjeta del torneo' })
  })

  it('sin tee en neto con HCP crudo: avisa como antes (no ok, «Sin tee: X.»), sin bloquear', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), hcpCalcMode: 'raw', sinTeeIds: ['d'], torneo: { hcpCalcMode: 'raw', modoJuego: 'neto' } })
    expect(l.motivo).toBeNull()
    expect(item(l, 'indice_y_tee')).toMatchObject({ ok: false, bloquea: false, titulo: 'Falta índice o tee', detalle: 'Sin tee: J d.' })
  })

  it('sin aprobados: un solo ítem que manda a inscribir, sin ticks verdes sobre nada (07-dic)', () => {
    const l = listaDeChequeoDeInicio({ format: 'match_play', players: [jugador('a', { status: 'pending' })], groups: [grupo('Match 1', [])] })
    expect(l.items).toEqual([expect.objectContaining({ clave: 'inscritos', ok: false, bloquea: true, titulo: 'Sin jugadores aprobados', pestana: 'inscritos' })])
    expect(l.items.some((i) => i.ok)).toBe(false)
  })

  it('stroke play no tiene ítem de matches', () => {
    const l = listaDeChequeoDeInicio({ ...ryder(), format: 'stroke_play' })
    expect(item(l, 'matches_completos')).toBeUndefined()
    expect(l.resumen).toBe('4 jugadores · 2 grupos')
  })
})

describe('invariante: motivoParaNoIniciar === null ⇔ ningún ítem bloquea', () => {
  // Combinaciones de formato × armado × anotador × rondas × hoyo de salida: la hoja nunca deja iniciar lo que la
  // ruta rechaza, ni frena lo que la ruta deja pasar.
  const armados: Array<{ nombre: string; players: Inscrito[]; groups: GrupoParaIniciar[] }> = [
    { nombre: 'parejas', players: ['a', 'b', 'c', 'd'].map((id) => jugador(id)), groups: [grupo('G1', ['a', 'b']), grupo('G2', ['c', 'd'])] },
    { nombre: 'cuartetos', players: ['a', 'b', 'c', 'd'].map((id) => jugador(id)), groups: [grupo('G1', ['a', 'b', 'c', 'd'])] },
    { nombre: 'uno suelto', players: ['a', 'b', 'c'].map((id) => jugador(id)), groups: [grupo('G1', ['a', 'b'])] },
    { nombre: 'de a tres', players: ['a', 'b', 'c'].map((id) => jugador(id)), groups: [grupo('G1', ['a', 'b', 'c'])] },
    { nombre: 'uno sin índice', players: [jugador('a'), jugador('b', { profiles: null, handicap_at_registration: null })], groups: [grupo('G1', ['a', 'b'])] },
    { nombre: 'uno solo', players: [jugador('a')], groups: [grupo('G1', ['a'])] },
    { nombre: 'retirado en grupo', players: [jugador('a'), jugador('b'), jugador('c', { status: 'withdrawn' })], groups: [grupo('G1', ['a', 'b', 'c'])] },
    { nombre: 'tarjeta incompleta', players: ['a', 'b'].map((id) => jugador(id)), groups: [grupo('G1', ['a', 'b'], { ronda_libre_id: 'r1' })] },
  ]
  const anotadores: Array<(g: GrupoParaIniciar[]) => GrupoParaIniciar[]> = [
    (g) => g,
    (g) => g.map((x, i) => (i === 0 ? { ...x, anotador_user_id: 'u-a' } : x)),
    (g) => g.map((x) => ({ ...x, anotador_user_id: 'u-a' })),
    (g) => g.map((x) => ({ ...x, anotador_user_id: 'u-ajeno' })),
  ]
  const torneos = [
    {}, { totalRounds: 2 }, { hoyoInicio: 10, holeCount: 18 }, { organizerId: 'u-ajeno' },
    // Sin tee en WHS neto bloquea (diseño v4); en gross no.
    { hcpCalcMode: 'whs', modoJuego: 'neto', sinTeeIds: ['a'] }, { hcpCalcMode: 'whs', modoJuego: 'gross', sinTeeIds: ['a'] },
    { hcpCalcMode: 'whs', modoJuego: 'neto' }, { hcpCalcMode: 'raw', modoJuego: 'neto' },
  ]

  for (const format of [...KNOWN_FORMAT_KEYS, null]) {
    for (const a of armados) {
      it(`${format ?? 'sin formato'} · ${a.nombre}`, () => {
        for (const anot of anotadores) for (const torneo of torneos) {
          const groups = anot(a.groups)
          const motivo = motivoParaNoIniciarDesdeInscritos(format, a.players, groups, undefined, torneo)
          const l = listaDeChequeoDeInicio({ format, players: a.players, groups, torneo })
          expect(l.motivo).toBe(motivo)
          expect(l.items.some((i) => i.bloquea)).toBe(motivo !== null)
        }
      })
    }
  }
})

describe('resumen con equipos de 2', () => {
  it('dice «parejas», como el panel (el tamaño viene de team_config)', () => {
    const l = listaDeChequeoDeInicio({
      format: 'scramble', teamConfig: { size: 2 },
      players: ['a', 'b', 'c', 'd'].map((id) => jugador(id)),
      groups: [grupo('Lamarca', ['a', 'b']), grupo('Soto', ['c', 'd'])],
    } as never)
    expect(l.resumen).toBe('4 jugadores · 2 parejas')
  })
})

