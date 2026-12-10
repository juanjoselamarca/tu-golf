// hooks/salidas-de-la-torre.ts
//
// Las salidas de la «torre de control» (pestaña En juego del panel): junta las tarjetas de grupo por salida
// (`salidasPorHora`: por hora y numeradas), les pone el estado de cada tarjeta y el de la salida (`estadoDeLaTarjeta`, `estadoDeLaSalida`: manda
// la más atrasada) y el detalle de cada tarjeta (`detalleDeLaTarjeta`): quién la juega y el estado de su match de la
// copa (el mismo `/neto` que la copa en vivo, nunca recalculado acá) o el neto de cada pareja (las mismas filas que el
// leaderboard de equipos). Puro, para los tests; lo usa `useTorreDeControl`.

import { salidasPorHora } from '@/golf/torneo/salidas'
import { estadoDeLaSalida, estadoDeLaTarjeta, sinAlerta, tarjetaTerminada, type EstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import { isMatchPlayFormat } from '@/golf/formats'
import { MATCH_IGUALADO, matchDeCopaTerminado, type LadoDeCopa } from '@/golf/formats/copa-match-play'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { ordenarPorEquipo } from '@/golf/torneo/orden-por-equipo'
import { apellidosDelMatch } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'
import { formatVsPar } from '@/app/torneo/[slug]/en-vivo/formats/golf-format'
import { tarjetaEnCurso, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import type { ActividadDeSalidas, ActividadDeTarjeta } from '@/lib/data/tournaments/actividad-de-salidas'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'
import type { EnvioTardio } from '@/lib/data/tournaments/golpes-tardios'

export interface SalidaDeLaTorre {
  /** Estable entre lecturas: el primer grupo de la salida. */
  clave: string
  /** 1, 2, 3… por hora de salida (`salidasPorHora`). */
  numero: number
  /** «08:10» (hora de Chile); null sin hora. */
  hora: string | null
  tarjetas: TarjetaDeGrupo[]
  /** El de su tarjeta más atrasada. */
  estado: EstadoDeLaSalida
  /** El de cada tarjeta, por `grupoId`: la fila de la tarjeta atrasada es la que se marca urgente. */
  estadoDeTarjeta: Record<string, EstadoDeLaSalida>
  /** Por `grupoId`: quién juega la tarjeta y cómo va (inbox Juanjo 10-dic 22757191: «decir quién juega cada match»). */
  detalle: Record<string, DetalleDeLaTarjeta>
  /** Hoyos que llegaron tarde en la salida y el primer envío a revisar (null = ninguno). */
  tardios: { hoyos: number; envio: EnvioTardio | null }
}

/** Quién juega una tarjeta de la torre y cómo va. */
export interface DetalleDeLaTarjeta {
  /** Nombres completos; en la copa, el equipo 1 arriba (`ordenarPorEquipo`), como en la tarjeta del match de Grupos. */
  jugadores: Array<{ nombre: string; lado: LadoDeCopa | null; equipo: string | null }>
  /**
   * Bola compartida (Padre-Hijo, scramble): una tarjeta de 4 lleva DOS parejas (dos `ronda_equipos`). Los nombres de cada
   * pareja, para leer «Lamarca / Lamarca Jr. vs Ross / Ross Jr.»; `jugadores` queda con los que no están en ninguna.
   */
  parejas: string[][]
  /** «Junior 2 UP», «AS» / «Lamarca −2»; null mientras no parte (los nombres ya dicen quién juega). */
  marcador: string | null
}

/**
 * El estado de un match en la torre: quien va arriba por su equipo («Junior 2 UP»), o por apellido si no se conocen
 * los dos lados; «AS» en juego; «Empate» terminado; «Pérez vs Ross» sin empezar.
 */
export function textoDelMatchEnLaTorre(m: MatchEnVivo, lados: CopaEnVivo['lados']): string {
  const apellidos = apellidosDelMatch(m.a.nombre, m.b.nombre)
  if (m.estado === 'sin_empezar') return `${apellidos.a} vs ${apellidos.b}`
  if (m.estado === 'sin_terminar') return 'Sin terminar'
  const porEquipo = !!lados && !!m.a.lado && !!m.b.lado && m.a.lado !== m.b.lado
  const nombre = (x: 'a' | 'b') => {
    const lado: LadoDeCopa | null = m[x].lado
    return porEquipo && lados && lado ? lados[lado].nombre : apellidos[x]
  }
  if (m.lider) return `${nombre(m.lider)} ${m.marcador}`
  return matchDeCopaTerminado(m.estado) ? 'Empate' : MATCH_IGUALADO
}

/** «Lamarca −2» (el neto o bruto que muestra el leaderboard); sin hoyos jugados, solo el nombre. */
export function textoDeLaParejaEnLaTorre(t: Pick<LiveTeam, 'name' | 'vs_par' | 'thru'>): string {
  return t.thru > 0 ? `${t.name} ${formatVsPar(t.vs_par)}` : t.name
}

/**
 * Quién juega la tarjeta y cómo va: el match de la copa (sus dos jugadores, equipo 1 arriba, y su estado de `/neto`), las
 * parejas (el neto o bruto del leaderboard, desde que parten) o, sin nada de eso, los nombres del grupo.
 */
export function detalleDeLaTarjeta(
  t: Pick<TarjetaDeGrupo, 'grupoId' | 'jugadores'>,
  copa: CopaEnVivo | null,
  equipos: readonly LiveTeam[],
  equipoIds: readonly string[],
): DetalleDeLaTarjeta {
  const match = copa?.matches.find((m) => m.id === t.grupoId)
  if (match) {
    const lados = copa?.lados ?? null
    return {
      jugadores: ordenarPorEquipo([match.a, match.b], (j) => j.lado).map((j) => ({
        nombre: j.nombre, lado: j.lado, equipo: j.lado && lados ? lados[j.lado].nombre : null,
      })),
      parejas: [],
      marcador: match.estado === 'sin_empezar' ? null : textoDelMatchEnLaTorre(match, copa?.lados ?? null),
    }
  }
  const deLaTarjeta = equipoIds.flatMap((id) => equipos.filter((e) => e.id === id))
  const parejas = deLaTarjeta.map((e) => e.players.map((p) => p.name.trim()).filter(Boolean)).filter((p) => p.length > 0)
  const enAlgunaPareja = new Set(parejas.flat())
  const jugadores = t.jugadores.filter((nombre) => !enAlgunaPareja.has(nombre.trim())).map((nombre) => ({ nombre, lado: null, equipo: null }))
  const enJuego = deLaTarjeta.filter((e) => e.thru > 0)
  return { jugadores, parejas, marcador: enJuego.length > 0 ? enJuego.map(textoDeLaParejaEnLaTorre).join(' · ') : null }
}

export interface FuentesDeLaTorre {
  tarjetas: readonly TarjetaDeGrupo[]
  actividad: ActividadDeSalidas
  copa: CopaEnVivo | null
  /**
   * ¿`/neto` está al día (leído y sin fallar en la última vuelta)? Sin eso (o sin su match en la copa) no se sabe si un
   * match ya se decidió (un 4&3 no anota los hoyos que quedan): un match play no se marca «Sin anotar» ni «Falta
   * finalizar» hasta tenerlo.
   */
  liveLeido: boolean
  equipos: readonly LiveTeam[]
  envios: readonly EnvioTardio[]
}

export function armarSalidas({ tarjetas, actividad, copa, liveLeido, equipos, envios }: FuentesDeLaTorre): SalidaDeLaTorre[] {
  const porGrupo = new Map<string, ActividadDeTarjeta>(actividad.tarjetas.map((a) => [a.grupoId, a]))
  const ahora = Date.parse(actividad.ahora)
  // Por hora y numeradas: la misma «Salida N» que la pestaña Tarjetas (`salidasPorHora`).
  return salidasPorHora(tarjetas, (t) => t.teeTime).map(({ grupos: g, numero }) => {
    const estadoDeTarjeta: Record<string, EstadoDeLaSalida> = {}
    for (const t of g) {
      const a = porGrupo.get(t.grupoId)
      const match = copa?.matches.find((m) => m.id === t.grupoId)
      const hoyosJugados = a?.hoyosJugados ?? 0
      // Un match play que no está en `/neto` al día (sin lectura, la última falló, o sin su match en la copa) pudo
      // decidirse antes del último hoyo y dejar de anotar: no se afirma «Falta finalizar» ni «Sin anotar».
      const sinSaberSiSeDecidio = isMatchPlayFormat(t.formatoJuego) && (!liveLeido || !match)
      // Con el match en `/neto`, manda su estado: el conteo de hoyos toma la fila más adelantada, y con uno solo de los
      // dos anotado en el 9 ofrecía «Finalizar» a mitad del hoyo. Fuera del match play, el conteo de hoyos.
      const terminada = sinSaberSiSeDecidio
        ? t.cerrada
        : match && liveLeido
          ? t.cerrada || matchDeCopaTerminado(match.estado)
          : tarjetaTerminada({ cerrada: t.cerrada, hoyosJugados, totalHoyos: a?.totalHoyos ?? 0, matchDecidido: false })
      const e = estadoDeLaTarjeta({
        terminada,
        cerrada: t.cerrada,
        hoyosJugados,
        partio: a?.partio ?? hoyosJugados > 0,
        ultimaAnotacionMs: a?.ultimaAnotacion ? Date.parse(a.ultimaAnotacion) : null,
        salidaMs: t.teeTime ? Date.parse(t.teeTime) : null,
      }, ahora)
      // «Sin partir» sí se afirma (sin hoyos no hay match decidido).
      estadoDeTarjeta[t.grupoId] = sinSaberSiSeDecidio && e.tipo === 'sin_anotar' ? sinAlerta(e) : e
    }
    const estado = estadoDeLaSalida(g.map((t) => estadoDeTarjeta[t.grupoId]))
    const detalle: Record<string, DetalleDeLaTarjeta> = {}
    for (const t of g) detalle[t.grupoId] = detalleDeLaTarjeta(t, copa, equipos, porGrupo.get(t.grupoId)?.equipoIds ?? [])
    const ids = new Set(g.map((t) => t.grupoId))
    const tardios = envios.filter((e) => ids.has(e.grupoId))
    return {
      clave: g[0].grupoId,
      numero,
      hora: horaDeSalidaEnChile(g[0].teeTime),
      tarjetas: g,
      estado,
      estadoDeTarjeta,
      detalle,
      tardios: { hoyos: tardios.reduce((n, e) => n + e.hoyos.length, 0), envio: tardios[0] ?? null },
    }
  })
}

/**
 * Las tarjetas que siguen abiertas, cada una con su estado de la torre (el mismo `estadoDeLaTarjeta`): el paso «Cierre»
 * no tiene otro predicado de «Falta finalizar». Abierta = `tarjetaEnCurso` (existe y sin cerrar): un grupo sin tarjeta
 * (sin ronda, torneo legacy) no se cuenta.
 */
export function tarjetasAbiertasDeLaTorre(salidas: readonly SalidaDeLaTorre[]): Array<{ tarjeta: TarjetaDeGrupo; estado: EstadoDeLaSalida }> {
  return salidas.flatMap((s) => s.tarjetas.filter(tarjetaEnCurso).map((t) => ({ tarjeta: t, estado: s.estadoDeTarjeta[t.grupoId] })))
}
