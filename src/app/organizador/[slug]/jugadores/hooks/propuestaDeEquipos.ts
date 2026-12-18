// hooks/propuestaDeEquipos.ts
//
// Pantalla 12 del diseño v4: al cerrar la inscripción de un torneo por equipos (scramble, foursome, mejor bola) la app
// propone los equipos con su salida y quién anota. Puro: sin Supabase ni React. UNA cuenta para lo que se ve y lo que
// se escribe: «Usar estos equipos» (`useArmadoRapido.armarGrupos` con `propuesta`) la recalcula sobre la lista recién
// leída y escribe `plan`, que es exactamente lo que la pantalla mostró.
//   - Quién va con quién: `planDeGrupos` en el orden de la lista (el mismo de «Armar parejas»: la lista pegada trae
//     seguidos a los que juegan juntos).
//   - El trío (PR 9, trio-de-parejas.ts): en un Scramble de parejas con número impar queda uno sin pareja. Si el comité
//     elige «Sumarlo a un equipo de 3», entra a la pareja de números más altos entre todas las completas
//     (`parejaParaElTrio`, la misma regla que el trío desde Inscritos). Si era una pareja ya armada con HCP fijado a
//     mano, «Usar» lo borra y avisa (`cambioQuienIntegraElEquipo`).
//   - Salida y anotador: `salidasDeLaPropuesta`, la misma simulación de los matches (pantalla 7).

import { salidasDeLaPropuesta, type GrupoSimulado } from '@/golf/torneo/armado-de-matches'
import { esParejaCompleta, hayOtroTrio, parejaParaElTrio, puedeRecibirAlTercero } from '@/golf/torneo/trio-de-parejas'
import { tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { inscritoAprobado } from '@/golf/tournament-status'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { resolveFormatoJuego } from '@/golf/formats'
import { cuentasDeLosAprobados } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { diaDeLasSalidas } from '@/lib/data/tournaments/groups'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { hoyEnChile } from '@/lib/fecha-chile'
import type { Player, Tournament, TournamentGroup } from '../types'
import { planDeGrupos, type GrupoDelArmado } from './armadoDeGrupos'
import { horaVisibleDelGrupo } from './entradaDelCruce'

/** Qué hace el comité con el que quedó sin pareja: null = todavía no elige (no se puede usar la propuesta). */
export type EleccionDelTrio = 'trio' | 'esperar' | null

export interface JugadorDelEquipoPropuesto { id: string; nombre: string }

export interface EquipoPropuesto {
  /** «nuevo:<n>» (se crea) o el id del grupo vacío que se llena. */
  id: string
  nombre: string
  hora: string | null
  jugadores: JugadorDelEquipoPropuesto[]
  anotadorUserId: string | null
  /** Es el equipo de 3 del scramble de parejas. */
  trio: boolean
}

export interface PropuestaDeEquipos {
  /** Los equipos que «Usar estos equipos» crea o llena, en el orden de salida. */
  equipos: EquipoPropuesto[]
  /** Lo que se escribe (`planDeGrupos`, con el tercero ya sumado si el comité eligió el trío). */
  plan: GrupoDelArmado[]
  /** Aprobados que quedan sin equipo después de usar la propuesta. */
  sinEquipo: JugadorDelEquipoPropuesto[]
  /** El que puede ir al trío (scramble de parejas, impar, sin otro trío); null = no hay pregunta. */
  candidatoAlTrio: JugadorDelEquipoPropuesto | null
  /** Falta elegir qué hacer con el candidato: «Usar estos equipos» espera. */
  faltaElegir: boolean
}

export interface OpcionesDeLaPropuesta {
  /** Jugadores por equipo (`maxJugadoresDelGrupo` sin trío, como `ArmarGrupos`). */
  tamano: number
  /** «pareja» / «equipo»: el nombre de un equipo nuevo que no se nombra por apellidos. */
  unidad: string
  horario: { inicio: string; intervalo: number; porSalida: number }
  eleccion: EleccionDelTrio
}

type TorneoDeLaPropuesta = Pick<Tournament, 'format' | 'formato_juego' | 'team_config' | 'hcp_calc_mode' | 'organizer_id' | 'date_start'>

export function propuestaDeEquipos(
  players: readonly Player[],
  grupos: readonly TournamentGroup[],
  tournament: TorneoDeLaPropuesta,
  o: OpcionesDeLaPropuesta,
): PropuestaDeEquipos {
  const aprobado = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  const porId = new Map(players.map((p) => [p.id, p]))
  const enGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libres = players.filter((p) => aprobado.has(p.id) && !enGrupo.has(p.id))
    .map((p) => ({ id: p.id, nombre: nombreDelInscrito(p), indice: datoDeHandicapDelInscrito(p, tournament.hcp_calc_mode) }))
  const armado = planDeGrupos(libres, grupos.map((g) => ({ id: g.id, nombre: g.name, orden: g.sort_order, jugadores: g.players.length })), {
    tamano: o.tamano, orden: 'lista', unidad: o.unidad, equipos: true,
  })
  const plan = armado.grupos.map((g) => ({ ...g, agregar: [...g.agregar] }))
  const jugador = (id: string): JugadorDelEquipoPropuesto => ({ id, nombre: nombreDelInscrito(porId.get(id)) })

  // El trío: uno solo fuera, scramble de parejas, impar y sin otro equipo de 3 (`puedeRecibirAlTercero`).
  const aprobadosDe = (g: TournamentGroup) => g.players.filter((gp) => aprobado.has(gp.player_id)).length
  const otroTrio = hayOtroTrio(grupos.map(aprobadosDe))
  const puedeTrio = armado.fuera.length === 1 && plan.length > 0
    && puedeRecibirAlTercero(resolveFormatoJuego(tournament), tamanoDeEquipoConfigurado(tournament.team_config), { aprobados: aprobado.size, hayOtroTrio: otroTrio })
  const candidatoAlTrio = puedeTrio ? jugador(armado.fuera[0]) : null
  let destinoDelTrio: GrupoDelArmado | null = null
  if (candidatoAlTrio && o.eleccion === 'trio') {
    // Entra a la más débil de TODAS las parejas completas tal como quedan (`parejaParaElTrio`), las que ya estaban y las
    // nuevas: la misma regla que «Sumarlo a un equipo de 3» desde Inscritos.
    const indice = (id: string) => { const p = porId.get(id); return p ? datoDeHandicapDelInscrito(p, tournament.hcp_calc_mode) : null }
    const idDe = (g: GrupoDelArmado, i: number) => g.id ?? `nuevo:${i}`
    const enElPlan = new Map(plan.filter((g) => g.id != null).map((g) => [g.id as string, g]))
    const parejas = [
      ...grupos.flatMap((g) => {
        const ids = [...g.players.map((gp) => gp.player_id), ...(enElPlan.get(g.id)?.agregar ?? [])]
        return esParejaCompleta(ids.length, ids.filter((id) => aprobado.has(id)).length) ? [{ id: g.id, orden: g.sort_order, indices: ids.map(indice) }] : []
      }),
      ...plan.flatMap((g, i) => (g.id == null && esParejaCompleta(g.agregar.length, g.agregar.length) ? [{ id: idDe(g, i), orden: g.orden, indices: g.agregar.map(indice) }] : [])),
    ]
    const elegido = parejaParaElTrio(parejas)
    destinoDelTrio = plan.find((g, i) => idDe(g, i) === elegido) ?? null
    if (!destinoDelTrio && elegido) {
      // Una pareja que ya estaba armada y que el plan no toca: entra al plan solo para recibir al tercero.
      const g = grupos.find((x) => x.id === elegido)
      if (g) { destinoDelTrio = { id: g.id, nombre: g.name, orden: g.sort_order, agregar: [] }; plan.push(destinoDelTrio) }
    }
    destinoDelTrio?.agregar.push(candidatoAlTrio.id)
  }
  const sinEquipo = armado.fuera.filter((id) => !destinoDelTrio?.agregar.includes(id)).map(jugador)

  // Salidas: los grupos que ya existen con lo que tienen, más lo que entra (`salidasDeLaPropuesta`).
  const cuentaDe = cuentasDeLosAprobados([...players])
  const userIdDe = (id: string) => porId.get(id)?.user_id ?? null
  type Simulado = GrupoSimulado & { jugadoresIds: string[]; trio: boolean }
  const simulados: Simulado[] = grupos.map((g) => {
    const ids = g.players.map((gp) => gp.player_id).filter((id) => aprobado.has(id))
    return {
      id: g.id, nombre: g.name, orden: g.sort_order,
      hora: g.tee_time ? horaVisibleDelGrupo(g.tee_time) : null,
      dia: g.tee_time?.includes('T') && Number.isFinite(Date.parse(g.tee_time)) ? hoyEnChile(new Date(g.tee_time)) : null,
      anotadorUserId: g.anotador_user_id ?? null,
      jugadoresIds: ids, jugadores: ids.map((id) => ({ lado: null, userId: userIdDe(id) })), trio: false,
    }
  })
  const tocados = plan.map((pg, i): Simulado => {
    const trio = pg === destinoDelTrio
    const existente = pg.id != null ? simulados.find((s) => s.id === pg.id) : undefined
    if (existente) {
      existente.jugadoresIds = [...existente.jugadoresIds, ...pg.agregar]
      existente.jugadores = existente.jugadoresIds.map((id) => ({ lado: null, userId: userIdDe(id) }))
      existente.trio = trio
      return existente
    }
    const nuevo: Simulado = {
      id: `nuevo:${i}`, nombre: pg.nombre, orden: pg.orden, hora: null, dia: null, anotadorUserId: null,
      jugadoresIds: [...pg.agregar], jugadores: pg.agregar.map((id) => ({ lado: null, userId: userIdDe(id) })), trio,
    }
    simulados.push(nuevo)
    return nuevo
  })
  const { anotadorDe } = salidasDeLaPropuesta(simulados, o.horario, tournament.organizer_id, cuentaDe,
    (hora) => diaDeLasSalidas([...grupos], tournament.date_start, undefined, hora))
  const equipos = [...tocados]
    .sort((a, b) => simulados.indexOf(a) - simulados.indexOf(b))
    .map((g) => ({ id: g.id, nombre: g.nombre, hora: g.hora, jugadores: g.jugadoresIds.map(jugador), anotadorUserId: anotadorDe(g.id), trio: g.trio }))
  return { equipos, plan, sinEquipo, candidatoAlTrio, faltaElegir: candidatoAlTrio != null && o.eleccion == null }
}

/**
 * La huella de la propuesta: qué equipos, con quiénes, a qué hora, quién anota y quién queda fuera. «Usar estos equipos»
 * la compara con la de la lista recién leída: si otro teléfono cambió algo entre medio, no escribe lo que no se vio.
 */
export function huellaDeLosEquipos(p: PropuestaDeEquipos): string {
  return JSON.stringify([
    p.equipos.map((e) => [e.id, e.nombre, e.hora, e.jugadores.map((j) => j.id), e.anotadorUserId]),
    p.sinEquipo.map((j) => j.id),
  ])
}
