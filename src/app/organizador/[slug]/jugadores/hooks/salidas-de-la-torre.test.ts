import { describe, expect, it } from 'vitest'
import { armarSalidas, detalleDeLaTarjeta, tarjetasAbiertasDeLaTorre, textoDeLaParejaEnLaTorre, textoDelMatchEnLaTorre } from './salidas-de-la-torre'
import { textoDelEstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { EnvioTardio } from '@/lib/data/tournaments/golpes-tardios'
import type { LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'

const LADOS: CopaEnVivo['lados'] = { A: { id: 'cA', nombre: 'Junior' }, B: { id: 'cB', nombre: 'Senior' } }
const S1 = '2026-12-10T11:00:00.000Z'
const S2 = '2026-12-10T11:10:00.000Z'
const AHORA = '2026-12-10T12:00:00.000Z'
const hace = (min: number) => new Date(Date.parse(AHORA) - min * 60_000).toISOString()

function tarjeta(grupoId: string, teeTime: string | null, extra: Partial<TarjetaDeGrupo> = {}): TarjetaDeGrupo {
  return {
    grupoId, nombre: `Match ${grupoId}`, teeTime, rondaId: `r-${grupoId}`, codigo: `C${grupoId}`, cerrada: false,
    jugadores: ['Ana Pérez', 'Bea Ross'], esDemo: false, cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play',
    adminMode: true, anotador: null, ...extra,
  }
}
function match(id: string, extra: Partial<MatchEnVivo> = {}): MatchEnVivo {
  return {
    id, grupo: `Match ${id}`, a: { nombre: 'Ana Pérez', lado: 'A' }, b: { nombre: 'Bea Ross', lado: 'B' },
    estado: 'en_juego', marcador: '1 UP', lider: 'a', jugados: 4, hoyos: [], valor: 1, ...extra,
  }
}
const act = (grupoId: string, hoyosJugados: number, ultimaMin: number | null, equipoIds: string[] = []) =>
  ({ grupoId, hoyosJugados, partio: hoyosJugados > 0, totalHoyos: 9, ultimaAnotacion: ultimaMin == null ? null : hace(ultimaMin), equipoIds })

describe('textoDelMatchEnLaTorre', () => {
  it('en juego: el equipo del que va arriba con su marcador; parejo, «AS»', () => {
    expect(textoDelMatchEnLaTorre(match('1'), LADOS)).toBe('Junior 1 UP')
    expect(textoDelMatchEnLaTorre(match('1', { lider: 'b', marcador: '2 UP' }), LADOS)).toBe('Senior 2 UP')
    expect(textoDelMatchEnLaTorre(match('1', { lider: null, marcador: 'AS' }), LADOS)).toBe('AS')
  })
  it('terminado: «Junior 2&1»; empatado, «Empate»', () => {
    expect(textoDelMatchEnLaTorre(match('1', { estado: 'cerrado', marcador: '2&1' }), LADOS)).toBe('Junior 2&1')
    expect(textoDelMatchEnLaTorre(match('1', { estado: 'por_cerrar', lider: null, marcador: 'AS' }), LADOS)).toBe('Empate')
  })
  it('sin lados conocidos (o del mismo lado): por apellido', () => {
    expect(textoDelMatchEnLaTorre(match('1'), null)).toBe('Pérez 1 UP')
    expect(textoDelMatchEnLaTorre(match('1', { b: { nombre: 'Bea Ross', lado: 'A' } }), LADOS)).toBe('Pérez 1 UP')
  })
  it('sin empezar: quiénes juegan; cerrado a medias: «Sin terminar»', () => {
    expect(textoDelMatchEnLaTorre(match('1', { estado: 'sin_empezar', lider: null, marcador: '' }), LADOS)).toBe('Pérez vs Ross')
    expect(textoDelMatchEnLaTorre(match('1', { estado: 'sin_terminar' }), LADOS)).toBe('Sin terminar')
  })
})

describe('textoDeLaParejaEnLaTorre', () => {
  it('el vs par del leaderboard (menos tipográfico, E); sin hoyos, solo el nombre', () => {
    expect(textoDeLaParejaEnLaTorre({ name: 'Lamarca', vs_par: -2, thru: 5 })).toBe('Lamarca −2')
    expect(textoDeLaParejaEnLaTorre({ name: 'Ross', vs_par: 0, thru: 5 })).toBe('Ross E')
    expect(textoDeLaParejaEnLaTorre({ name: 'Ross', vs_par: 0, thru: 0 })).toBe('Ross')
  })
})

describe('detalleDeLaTarjeta', () => {
  const copaCon = (m: MatchEnVivo, lados: CopaEnVivo['lados'] = LADOS): CopaEnVivo => ({ lados, marcador: null, sinMarcador: [], matches: [m] })

  it('match de copa: nombres completos, el equipo 1 arriba aunque venga segundo (inbox 22757191), con su equipo', () => {
    // El caso real: «Sr. vs Ross» con el Senior primero; los nombres completos, nunca «Sr.».
    const m = match('1', { a: { nombre: 'Cristián Ross Sr.', lado: 'B' }, b: { nombre: 'Pedro Correa', lado: 'A' }, lider: 'b', marcador: '2 UP' })
    expect(detalleDeLaTarjeta(tarjeta('1', S1), copaCon(m), [], [])).toEqual({
      jugadores: [{ nombre: 'Pedro Correa', lado: 'A', equipo: 'Junior' }, { nombre: 'Cristián Ross Sr.', lado: 'B', equipo: 'Senior' }],
      parejas: [],
      marcador: 'Junior 2 UP',
    })
  })

  it('sin empezar: los nombres y sin marcador (no se repite «Pérez vs Ross»)', () => {
    const m = match('1', { estado: 'sin_empezar', lider: null, marcador: '' })
    expect(detalleDeLaTarjeta(tarjeta('1', S1), copaCon(m), [], []).marcador).toBeNull()
  })

  it('sin lados de la copa: los nombres en orden de lado, sin nombre de equipo', () => {
    const m = match('1', { a: { nombre: 'Bea Ross', lado: 'B' }, b: { nombre: 'Ana Pérez', lado: 'A' } })
    expect(detalleDeLaTarjeta(tarjeta('1', S1), copaCon(m, null), [], []).jugadores.map((j) => [j.nombre, j.equipo]))
      .toEqual([['Ana Pérez', null], ['Bea Ross', null]])
  })

  it('Padre-Hijo: una tarjeta de 4 lleva dos parejas y se leen por pareja, en el orden de la tarjeta', () => {
    const jugador = (name: string) => ({ id: name, name, scores_per_hole: [], gross_total: 0, vs_par: 0, thru: 0 })
    const pareja = (id: string, nombres: string[], thru = 0): LiveTeam => ({
      id, name: nombres[0].split(' ').at(-1)!, players: nombres.map(jugador), team_scores_per_hole: [], team_total: 0, vs_par: -1, thru,
    })
    const t = { ...tarjeta('1', S1, { formatoJuego: 'scramble' }), jugadores: ['Juan Lamarca', 'Cristián Ross', 'Juan Lamarca Jr.', 'Cristián Ross Jr.', 'Suelto Pérez'] }
    const equipos = [pareja('e2', ['Cristián Ross', 'Cristián Ross Jr.'], 3), pareja('e1', ['Juan Lamarca', 'Juan Lamarca Jr.']), pareja('otra', ['Ajeno Uno', 'Ajeno Dos'])]
    const d = detalleDeLaTarjeta(t, null, equipos, ['e1', 'e2'])
    expect(d.parejas).toEqual([['Juan Lamarca', 'Juan Lamarca Jr.'], ['Cristián Ross', 'Cristián Ross Jr.']])
    expect(d.jugadores.map((j) => j.nombre)).toEqual(['Suelto Pérez'])
    expect(d.marcador).toBe('Ross −1')
  })

  it('parejas que no partieron: los jugadores del grupo, sin marcador', () => {
    const pareja: LiveTeam = { id: 'e1', name: 'Lamarca', players: [], team_scores_per_hole: [], team_total: 0, vs_par: 0, thru: 0 }
    expect(detalleDeLaTarjeta(tarjeta('1', S1, { formatoJuego: 'scramble' }), null, [pareja], ['e1']).marcador).toBeNull()
  })
})

describe('armarSalidas', () => {
  const copa: CopaEnVivo = {
    lados: LADOS, marcador: null, sinMarcador: [],
    matches: [
      match('1', { estado: 'cerrado', marcador: '2&1' }),
      match('2', { lider: null, marcador: 'AS', estado: 'cerrado' }),
      match('3', { jugados: 6 }),
      match('4', { lider: null, marcador: 'AS', jugados: 6 }),
    ],
  }

  it('junta los matches que salen a la misma hora, en orden, con su estado y marcador', () => {
    const salidas = armarSalidas({
      // Los matches 1 y 2 están «cerrado» en la copa: su tarjeta ya se finalizó.
      tarjetas: [tarjeta('1', S1, { cerrada: true }), tarjeta('2', S1, { cerrada: true }), tarjeta('3', S2), tarjeta('4', S2)],
      actividad: { ahora: AHORA, tarjetas: [act('1', 8, 30), act('2', 9, 30), act('3', 6, 25), act('4', 6, 22)] },
      copa, liveLeido: true, equipos: [], envios: [],
    })
    const marcadores = (s: (typeof salidas)[number]) => s.tarjetas.map((t) => s.detalle[t.grupoId].marcador).join(' · ')
    expect(salidas.map((s) => [s.numero, s.tarjetas.map((t) => t.grupoId), s.estado.tipo, marcadores(s)])).toEqual([
      [1, ['1', '2'], 'terminada', 'Junior 2&1 · Empate'],
      [2, ['3', '4'], 'sin_anotar', 'Junior 1 UP · AS'],
    ])
    // Manda la tarjeta más atrasada (25 min), y su fila es la que se marca.
    expect(salidas[1].estado).toEqual({ tipo: 'sin_anotar', tras: 6, minutos: 25 })
    expect(salidas[1].estadoDeTarjeta).toEqual({ 3: { tipo: 'sin_anotar', tras: 6, minutos: 25 }, 4: { tipo: 'sin_anotar', tras: 6, minutos: 22 } })
  })

  it('un match decidido antes del final (4&3) sin finalizar: «Falta finalizar», nunca «Sin anotar» ni «Terminada»', () => {
    // Simulación LB Open 08-dic: la torre decía «Terminada · Junior 4&3» con la copa 0–0 (el punto cuenta al cerrar).
    const [s] = armarSalidas({
      tarjetas: [tarjeta('1', S1)],
      actividad: { ahora: AHORA, tarjetas: [act('1', 6, 45)] },
      copa: { ...copa, matches: [match('1', { estado: 'por_cerrar', marcador: '4&3' })] }, liveLeido: true, equipos: [], envios: [],
    })
    expect(s.estado.tipo).toBe('falta_finalizar')
    expect(s.estadoDeTarjeta['1']).toEqual({ tipo: 'falta_finalizar' })
  })

  it('a mitad del hoyo 9 (uno de los dos ya lo anotó): con el match en juego en /neto no se ofrece «Finalizar»', () => {
    const fuentes = {
      tarjetas: [tarjeta('1', S1)], actividad: { ahora: AHORA, tarjetas: [act('1', 9, 1)] },
      copa: { ...copa, matches: [match('1', { estado: 'en_juego', marcador: '1 UP', jugados: 8 })] }, equipos: [], envios: [],
    }
    expect(armarSalidas({ ...fuentes, liveLeido: true })[0].estadoDeTarjeta['1']).toEqual({ tipo: 'en_curso', tras: 9 })
    // Sin /neto al día no se sabe si el match se decidió: no se afirma «Falta finalizar» por el conteo de hoyos.
    expect(armarSalidas({ ...fuentes, liveLeido: false })[0].estadoDeTarjeta['1']).toEqual({ tipo: 'en_curso', tras: 9 })
    // Ni con /neto leído, si el match no está en la copa.
    expect(armarSalidas({ ...fuentes, copa: { ...copa, matches: [] }, liveLeido: true })[0].estadoDeTarjeta['1']).toEqual({ tipo: 'en_curso', tras: 9 })
  })

  it('stroke play con los 9 hoyos anotados sin finalizar: el conteo de hoyos sí afirma «Falta finalizar»', () => {
    const [s] = armarSalidas({
      tarjetas: [tarjeta('1', S1, { formatoJuego: 'scramble' })], actividad: { ahora: AHORA, tarjetas: [act('1', 9, 1)] },
      copa: null, liveLeido: false, equipos: [], envios: [],
    })
    expect(s.estadoDeTarjeta['1']).toEqual({ tipo: 'falta_finalizar' })
  })

  it('el mismo 4&3 con la tarjeta finalizada: «Terminada»', () => {
    const [s] = armarSalidas({
      tarjetas: [tarjeta('1', S1, { cerrada: true })],
      actividad: { ahora: AHORA, tarjetas: [act('1', 6, 45)] },
      copa: { ...copa, matches: [match('1', { estado: 'cerrado', marcador: '4&3' })] }, liveLeido: true, equipos: [], envios: [],
    })
    expect(s.estado.tipo).toBe('terminada')
  })

  it('un anotador activo no tapa a uno caído en la misma salida: alerta la salida y solo esa tarjeta', () => {
    const [s] = armarSalidas({
      tarjetas: [tarjeta('3', S2), tarjeta('4', S2)],
      actividad: { ahora: AHORA, tarjetas: [act('3', 4, 40), act('4', 6, 1)] }, copa, liveLeido: true, equipos: [], envios: [],
    })
    expect(s.estado).toEqual({ tipo: 'sin_anotar', tras: 4, minutos: 40 })
    expect(s.estadoDeTarjeta['3'].tipo).toBe('sin_anotar')
    expect(s.estadoDeTarjeta['4']).toEqual({ tipo: 'en_curso', tras: 6 })
  })

  it('sin hoyos: «Sin partir» neutro; alerta solo 35 min después de la hora de salida de la tarjeta', () => {
    const [s] = armarSalidas({
      tarjetas: [tarjeta('3', hace(20))], actividad: { ahora: AHORA, tarjetas: [act('3', 0, 120)] }, copa: null, liveLeido: true, equipos: [], envios: [],
    })
    expect(s.estado).toEqual({ tipo: 'sin_partir', minutos: null })
    const [t] = armarSalidas({
      tarjetas: [tarjeta('3', hace(40))], actividad: { ahora: AHORA, tarjetas: [act('3', 0, 120)] }, copa: null, liveLeido: true, equipos: [], envios: [],
    })
    expect(t.estado).toEqual({ tipo: 'sin_partir', minutos: 40 })
  })

  it('sin una lectura de /live, un match play no se alerta (pudo decidirse 4&3); el resto sí', () => {
    const fuentes = {
      tarjetas: [tarjeta('1', S1), tarjeta('2', S1, { formatoJuego: 'scramble' })],
      actividad: { ahora: AHORA, tarjetas: [act('1', 6, 45), act('2', 6, 30)] }, copa: null, equipos: [], envios: [],
    }
    const [sinLive] = armarSalidas({ ...fuentes, liveLeido: false })
    expect(sinLive.estadoDeTarjeta['1']).toEqual({ tipo: 'en_curso', tras: 6 })
    expect(sinLive.estadoDeTarjeta['2']).toEqual({ tipo: 'sin_anotar', tras: 6, minutos: 30 })
    const [conLive] = armarSalidas({ ...fuentes, copa: { lados: LADOS, marcador: null, sinMarcador: [], matches: [match('1')] }, liveLeido: true })
    expect(conLive.estado).toEqual({ tipo: 'sin_anotar', tras: 6, minutos: 45 })
  })

  it('match play sin su match en /live (sin copa): un 4&3 a 9 hoyos que dejó de anotar no es falsa alarma; «Sin partir» sí se alerta', () => {
    const [s] = armarSalidas({
      tarjetas: [tarjeta('1', S1), tarjeta('2', hace(50))],
      actividad: { ahora: AHORA, tarjetas: [act('1', 6, 40), act('2', 0, null)] }, copa: null, liveLeido: true, equipos: [], envios: [],
    })
    expect(s.estadoDeTarjeta['1']).toEqual({ tipo: 'en_curso', tras: 6 })
    const [t] = armarSalidas({
      tarjetas: [tarjeta('2', hace(50))], actividad: { ahora: AHORA, tarjetas: [act('2', 0, null)] }, copa: null, liveLeido: false, equipos: [], envios: [],
    })
    expect(t.estado).toEqual({ tipo: 'sin_partir', minutos: 50 })
  })

  it('grupos sin hora de salida: cada uno su salida', () => {
    const salidas = armarSalidas({
      tarjetas: [tarjeta('1', null), tarjeta('2', null)],
      actividad: { ahora: AHORA, tarjetas: [act('1', 2, 1), act('2', 2, 1)] }, copa: null, liveLeido: true, equipos: [], envios: [],
    })
    expect(salidas.map((s) => s.tarjetas.length)).toEqual([1, 1])
  })

  it('Padre-Hijo: el neto de cada pareja de la salida, ubicada por su equipo', () => {
    const pareja = (id: string, name: string, vs: number): LiveTeam => ({ id, name, players: [], team_scores_per_hole: [], team_total: 0, vs_par: vs, thru: 4 })
    const [s] = armarSalidas({
      tarjetas: [tarjeta('1', S1, { formatoJuego: 'scramble' }), tarjeta('2', S1, { formatoJuego: 'scramble' })],
      actividad: { ahora: AHORA, tarjetas: [act('1', 4, 2, ['e1']), act('2', 4, 3, ['e2'])] },
      copa: null, liveLeido: true, equipos: [pareja('e2', 'Ross', -1), pareja('e9', 'Otra salida', 3), pareja('e1', 'Lamarca', -2)], envios: [],
    })
    expect(s.detalle['1'].marcador).toBe('Lamarca −2')
    expect(s.detalle['2'].marcador).toBe('Ross −1')
    expect(s.detalle['1'].jugadores.map((j) => j.nombre)).toEqual(['Ana Pérez', 'Bea Ross'])
    expect(s.estado).toEqual({ tipo: 'en_curso', tras: 4 })
  })

  it('sin /live: los jugadores del grupo, sin marcador', () => {
    const [s] = armarSalidas({ tarjetas: [tarjeta('1', S1)], actividad: { ahora: AHORA, tarjetas: [act('1', 1, 1)] }, copa: null, liveLeido: true, equipos: [], envios: [] })
    expect(s.detalle['1']).toEqual({
      jugadores: [{ nombre: 'Ana Pérez', lado: null, equipo: null }, { nombre: 'Bea Ross', lado: null, equipo: null }],
      parejas: [],
      marcador: null,
    })
  })

  it('hoyos que llegaron tarde: suma los de los grupos de la salida y abre el primer envío', () => {
    const envio = (grupoId: string, hoyos: number): EnvioTardio => ({
      clave: `r-${grupoId}:u`, vistos: [], rondaId: `r-${grupoId}`, codigo: 'C', grupoId, grupoNombre: 'M', deUserId: 'u', deNombre: null,
      tarjetaEnCurso: true, llegoAt: AHORA, hoyos: Array.from({ length: hoyos }, (_, i) => ({ hoyo: i + 1, ahora: [], llego: [] })),
    })
    const salidas = armarSalidas({
      tarjetas: [tarjeta('1', S1), tarjeta('2', S1), tarjeta('3', S2)],
      actividad: { ahora: AHORA, tarjetas: [] }, copa: null, liveLeido: true, equipos: [],
      envios: [envio('2', 2), envio('3', 1)],
    })
    expect(salidas[0].tardios.hoyos).toBe(2)
    expect(salidas[0].tardios.envio?.grupoId).toBe('2')
    expect(salidas[1].tardios.hoyos).toBe(1)
  })
})

describe('tarjetasAbiertasDeLaTorre (paso Cierre)', () => {
  it('media ronda: 6 matches en el hoyo 5 → «tras 5», ninguno «Falta finalizar»; los cerrados no salen', () => {
    const ids = ['1', '2', '3', '4', '5', '6']
    const salidas = armarSalidas({
      tarjetas: [...ids.map((id) => tarjeta(id, S1)), tarjeta('7', S2, { cerrada: true })],
      actividad: { ahora: AHORA, tarjetas: [...ids.map((id) => act(id, 5, 2)), act('7', 9, 30)] },
      copa: { lados: LADOS, marcador: null, sinMarcador: [], matches: [...ids.map((id) => match(id, { jugados: 5 })), match('7', { estado: 'cerrado', marcador: '2&1' })] },
      liveLeido: true, equipos: [], envios: [],
    })
    const abiertas = tarjetasAbiertasDeLaTorre(salidas)
    expect(abiertas.map((a) => a.tarjeta.grupoId)).toEqual(ids)
    expect(abiertas.map((a) => textoDelEstadoDeLaSalida(a.estado))).toEqual(ids.map(() => 'tras 5'))
  })

  it('un grupo sin tarjeta (sin ronda, torneo legacy) no es una tarjeta abierta', () => {
    const salidas = armarSalidas({
      tarjetas: [tarjeta('1', S1, { cerrada: true }), tarjeta('2', S1, { rondaId: null, codigo: null })],
      actividad: { ahora: AHORA, tarjetas: [act('1', 18, 30)] }, copa: null, liveLeido: true, equipos: [], envios: [],
    })
    expect(tarjetasAbiertasDeLaTorre(salidas)).toEqual([])
  })
})
