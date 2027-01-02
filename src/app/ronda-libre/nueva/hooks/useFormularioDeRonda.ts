'use client'

import { useRef, useState } from 'react'
import { FORMAT_META, type FormatoJuego, type ModoJuego } from '@/golf/core/rules'
import { isTeamFormat } from '@/golf/formats'
import { teeHeredadoPara } from '@/golf/courses/tee-solo-damas'
import { teeAlCrear } from '@/golf/ronda-libre/tee-del-jugador'
import {
  exigeLlevarElScoreDelGrupo,
  jugadoresPorEquipo,
  maxRivales,
  puedeSumarCompanero,
  puedeSumarEquipo,
  rivalesIniciales,
} from '@/golf/ronda-libre/plantilla-de-jugadores'
import type { MitadDeCancha } from '@/golf/ronda-libre/forma-de-la-ronda'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { modoPermitidoPorPlan, netoBloqueadoPorPlan } from '@/golf/billing/modo-por-plan'
import type { NetoFeature } from '@/golf/billing/plans'
import { useAccesoNeto } from '@/hooks/useAccesoNeto'
import {
  destinoParaMover,
  equiposConUnoMas,
  equiposSirvenPara,
  ID_DEL_CREADOR,
  moverEntreEquipos,
  repartirEnEquipos,
  sePuedeRepartir,
  sePuedenJuntar,
  type EquipoDeLaRonda,
} from './equipos-del-formulario'
import { useEstadoAlDia } from './useEstadoAlDia'
import { nombreDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { useDiaDeHoy } from './useDiaDeHoy'
import type { NuevesRepetidos } from './useSetupDeCancha'

export const FALTA_UN_NOMBRE = 'Falta un nombre'

/** El aviso único de "falta escribir un nombre" del asistente (formatos de equipo y Timba libre). */
export function problemaPorNombresQueFaltan(cuantos: number): ProblemaDeLaRonda | null {
  if (cuantos <= 0) return null
  return {
    titulo: FALTA_UN_NOMBRE,
    detalle: cuantos === 1
      ? 'Escribe el nombre del jugador que falta.'
      : `Escribe el nombre de los ${cuantos} jugadores que faltan.`,
  }
}

/** Rivales que no pueden heredar el tee de la ronda (el rojo es solo de damas) y aún no eligieron el suyo. */
export function problemaPorTeesQueFaltan(
  sinTee: ReadonlyArray<Pick<RivalDelCreador, 'nombre'>>,
  faltaElDelCreador = false,
): ProblemaDeLaRonda | null {
  if (sinTee.length === 0 && !faltaElDelCreador) return null
  const nombres = sinTee.map(r => r.nombre.trim()).join(', ')
  const detalle = !faltaElDelCreador ? `Elige el tee de ${nombres}.`
    : nombres ? `Elige tu tee y el de ${nombres}.`
      : 'Elige tu tee.'
  return { titulo: 'Falta un tee', detalle }
}

export { ID_DEL_CREADOR } from './equipos-del-formulario'
export type { EquipoDeLaRonda } from './equipos-del-formulario'

export interface RivalDelCreador {
  /**
   * Identidad estable del rival, viva sólo en el formulario.
   *
   * Los equipos referencian jugadores POR ID y no por posición. La lista de
   * jugadores de la ronda se arma filtrando a los rivales sin nombre, así que
   * su longitud cambia con cada tecla: con posiciones, borrar el nombre de un
   * rival del medio movía a todos los de atrás y los equipos quedaban
   * apuntando a otra persona sin que nada lo dijera. En cancha eso es un
   * jugador puntuando para el equipo equivocado.
   */
  id: string
  tipo: 'cuenta' | 'invitado'
  nombre: string
  telefono: string
  handicap: number | null
  /** Tee propio. `null` = hereda el tee global de la ronda. */
  tees: string | null
  /** UUID del perfil Golfers+ si se vinculó con búsqueda. `null` = jugador manual. */
  profileId: string | null
  /** `profiles.genero` del perfil vinculado (null o ausente = no se sabe: invitado o perfil sin género). */
  genero?: string | null
  /**
   * «HCP a mano», solo para esta ronda: el creador escribió el HCP en vez del índice. El índice con que se juega se
   * deriva de este número con su tee (`conHcpAMano`). `null` o ausente = se usa `handicap` (el índice).
   */
  hcpManual?: number | null
}

/**
 * El tee con que juega un rival: el suyo si lo eligió; si no, el de la ronda, salvo que no exista para su género (el
 * rojo para un varón con cuenta, `teeHeredadoPara`): null = tiene que elegir el suyo (su tarjeta dice «Elige tee» y el
 * servidor no crea la ronda sin él). Un invitado sin género conocido hereda como siempre.
 */
export function teeDelRival(rival: Pick<RivalDelCreador, 'tees' | 'genero'>, teeGlobal: string): string | null {
  return teeAlCrear(rival.tees, teeGlobal, rival.genero)
}

/**
 * Modo que admite el formato según las reglas de golf
 * (`FORMAT_META.modosPermitidos`). Hoy todos admiten gross y neto; el gate de
 * PLAN (neto Pro) es otra regla y vive en `modoPermitidoPorPlan`.
 */
function modoQuePermiteElFormato(formato: FormatoJuego, deseado: ModoJuego): ModoJuego {
  const permitidos = FORMAT_META[formato]?.modosPermitidos ?? []
  if (permitidos.length === 0 || permitidos.includes(deseado)) return deseado
  return permitidos[0]
}

/** Lo que se sabe de un rival antes de sumarlo (un jugador reciente, una ronda repetida, un invitado con su ficha llena). */
export type DatosDeRival = Partial<Pick<RivalDelCreador, 'nombre' | 'handicap' | 'tees' | 'profileId' | 'genero' | 'hcpManual' | 'telefono'>>

export function esRivalEnBlanco(r: RivalDelCreador): boolean {
  return !r.nombre.trim() && r.handicap == null && r.hcpManual == null && !r.telefono.trim() && !r.profileId
}

/**
 * Suma jugadores a la ronda, de a uno y sobre lo que va quedando. Uno con nombre ocupa primero la tarjeta en blanco
 * (la que se abre sola al elegir un formato que necesita gente), que conserva su id y su equipo. En un formato por
 * equipos el nuevo entra al equipo pedido o, si no se pide ninguno, al primero con cupo; con `'solos'` los equipos se arman
 * solos (`equiposConUnoMas`). `sinCupo`: los que no caben.
 */
function sumarRivales(
  { formato, rivales, equipos }: { formato: FormatoJuego; rivales: RivalDelCreador[]; equipos: EquipoDeLaRonda[] },
  nuevos: RivalDelCreador[],
  equipoIdx?: number | 'solos',
): { rivales: RivalDelCreador[]; equipos: EquipoDeLaRonda[]; sinCupo: RivalDelCreador[] } {
  const sinCupo: RivalDelCreador[] = []
  for (const nuevo of nuevos) {
    const enBlanco = nuevo.nombre ? rivales.findIndex(esRivalEnBlanco) : -1
    if (enBlanco >= 0) {
      rivales = rivales.map((r, i) => (i === enBlanco ? { ...nuevo, id: r.id } : r))
      continue
    }
    if (equipoIdx === 'solos' && isTeamFormat(formato)) {
      const conEl = rivales.length < maxRivales(formato) ? equiposConUnoMas(formato, equipos, nuevo.id) : null
      if (!conEl) { sinCupo.push(nuevo); continue }
      rivales = [...rivales, nuevo]
      equipos = conEl
      continue
    }
    const total = 1 + rivales.length
    const cabeEn = (e: EquipoDeLaRonda | undefined) => puedeSumarCompanero(formato, e?.miembros.length ?? 0, total)
    const destino = isTeamFormat(formato) ? (typeof equipoIdx === 'number' ? equipoIdx : equipos.findIndex(cabeEn)) : null
    if (rivales.length >= maxRivales(formato) || (destino !== null && (destino < 0 || !cabeEn(equipos[destino])))) {
      sinCupo.push(nuevo)
      continue
    }
    rivales = [...rivales, nuevo]
    if (destino !== null) equipos = equipos.map((e, i) => (i === destino ? { ...e, miembros: [...e.miembros, nuevo.id] } : e))
  }
  return { rivales, equipos, sinCupo }
}

/**
 * Todo lo que el usuario elige en el asistente de nueva ronda, y las reglas que
 * acoplan una elección con otra.
 *
 * Las reglas viven acá y no repartidas por los `onClick` de la vista: elegir
 * Match Play tiene que crear el rival, elegir Scramble tiene que armar el
 * equipo, volver a Stroke Play tiene que deshacerlo, y elegir 9 hoyos tiene que
 * apagar el shotgun, sin importar desde qué botón se llegó.
 *
 * Quién anota NO se pregunta al entrar: se deriva. Un formato que necesita a
 * más de una persona (equipos, Match Play, Stableford) se anota desde un solo
 * celular; en Stroke Play el usuario elige entre "cada uno en su celular" y
 * "yo anoto por todos" recién cuando suma gente. Antes la pregunta era el paso
 * 1 y elegir Scramble después la respondía por el usuario sin avisar; al volver
 * a Stroke Play la respuesta forzada quedaba pegada y la ronda nacía en el
 * scorer de grupo con una sola persona (R4794T, 07-nov-2026).
 */
export function useFormularioDeRonda() {
  // Contador y no `crypto.randomUUID()`: el id sólo tiene que ser único dentro
  // de este formulario, y un contador da el mismo valor en el render del
  // servidor y en la hidratación.
  const ultimoId = useRef(0)
  const rivalVacio = (base: DatosDeRival = {}): RivalDelCreador => {
    ultimoId.current += 1
    return {
      id: `rival-${ultimoId.current}`, tipo: base.profileId ? 'cuenta' : 'invitado',
      nombre: base.nombre ?? '', telefono: base.telefono ?? '',
      handicap: base.handicap ?? null, tees: base.tees ?? null, profileId: base.profileId ?? null,
      ...(base.genero !== undefined ? { genero: base.genero } : null),
      ...(base.hcpManual != null ? { hcpManual: base.hcpManual } : null),
    }
  }
  const rivalesEnBlanco = (cantidad: number) => Array.from({ length: cantidad }, () => rivalVacio())

  const [cancha, setCancha] = useState('')
  const [courseId, setCourseId] = useState<string | null>(null)
  // Los nueves de la ronda que se precargó o repitió, amarrados a su cancha: el setup de esa cancha los usa al llegar
  // en vez de los dos primeros del catálogo (`useSetupDeCancha`). Elegir otra cancha a mano los suelta.
  const [nuevesRepetidos, setNuevesRepetidos] = useState<NuevesRepetidos | null>(null)
  const [tees, setTees] = useState('blanco')
  // Sin tocarla, la ronda es de hoy, y «hoy» puede cambiar con la pantalla abierta (`useDiaDeHoy`). La elegida queda.
  const hoy = useDiaDeHoy()
  const [fechaElegida, setFechaElegida] = useState<string | null>(null)
  const fecha = fechaElegida ?? hoy
  const setFecha = (f: string) => setFechaElegida(f === hoy ? null : f)

  const [formato, setFormatoState] = useState<FormatoJuego>('stroke_play')
  // Lo que el usuario PIDIÓ (botón o ronda repetida). El modo que se muestra y
  // se manda al servidor es `modo`, derivado abajo: nunca queda seleccionado
  // un valor que el formato o el plan no permiten.
  const [modoElegido, setModo] = useState<ModoJuego>('gross')
  const accesoNeto = useAccesoNeto()

  // La respuesta del usuario a "¿quién anota?", que sólo existe en los formatos
  // que no la deciden solos. Se conserva al pasar por Scramble y volver.
  // «Yo, por todos» viene marcada (anota uno en el 75 % de las rondas): solo pesa cuando hay gente con nombre.
  const [anotaPorTodos, setAnotaPorTodos] = useState(true)
  /** «HCP a mano» del creador, solo para esta ronda (el de los rivales vive en cada `RivalDelCreador`). */
  const [hcpManualCreador, setHcpManualCreador] = useState<number | null>(null)
  // Las acciones leen con `leerRivales` / `leerEquipos`: varias en un mismo toque parten cada una de lo que dejó la anterior.
  const [rivales, setRivales, leerRivales] = useEstadoAlDia<RivalDelCreador[]>([])
  const [equipos, setEquipos, leerEquipos] = useEstadoAlDia<EquipoDeLaRonda[]>([])

  const [hoyosElegidos, setHoyosElegidos] = useState<9 | 18>(18)
  const [mitad, setMitad] = useState<MitadDeCancha>('front')
  const [shotgun, setShotgun] = useState(false)
  const [hoyoShotgun, setHoyoShotgun] = useState(1)

  const esFormatoDeEquipo = isTeamFormat(formato)
  /** El formato decide solo que se anota desde un celular; no hay nada que preguntar. */
  const preguntaQuienAnota = !exigeLlevarElScoreDelGrupo(formato)
  /** Modo de score EFECTIVO: el que va a la API (`admin_mode`) y elige el scorer. */
  // Con nadie más escrito, «yo, por todos» no aplica: una ronda de una persona va a su propio scorer (R4794T).
  const hayGente = rivales.some(r => r.nombre.trim())
  const llevaElScoreDelGrupo = !preguntaQuienAnota || (anotaPorTodos && hayGente)
  /** Los rivales que van a la ronda. En "cada uno en su celular" no va ninguno: se unen por el link. */
  const rivalesEnJuego = llevaElScoreDelGrupo ? rivales : []

  // Mientras el plan carga (o no se puede leer, sin señal) no se bloquea nada:
  // el servidor es la autoridad y responde 403 si no corresponde. Bloquear a
  // ciegas le cambiaría a gross el match de un Pro parado en el tee 1.
  const planPermite = (feature: NetoFeature) => accesoNeto.loading || accesoNeto.puedeUsar(feature)
  const modo: ModoJuego = modoPermitidoPorPlan(formato, modoQuePermiteElFormato(formato, modoElegido), planPermite)
  /** El botón Neto del formato actual pide plan Pro. */
  const netoBloqueado = netoBloqueadoPorPlan(formato, planPermite)

  /**
   * Deja a los rivales y a los equipos como los pide `nuevo`, partiendo de
   * `base` (los rivales que ya había). Es la única función que arma equipos.
   *
   * - Formato por equipos: completa al compañero que falte y reparte a todos
   *   en equipos; si los equipos que había siguen sirviendo, los conserva.
   * - Formato individual: deshace los equipos y descarta las tarjetas en
   *   blanco que un formato de equipo haya abierto. Si quedan rivales con
   *   nombre al salir de un formato de equipo, el usuario los escribió:
   *   siguen a la vista en "yo anoto por todos" en vez de desaparecer.
   */
  const acomodarAlFormato = (nuevo: FormatoJuego, base: RivalDelCreador[], anterior: FormatoJuego) => {
    let siguientes = base.slice(0, maxRivales(nuevo))

    if (isTeamFormat(nuevo)) {
      const porEquipo = jugadoresPorEquipo(nuevo)!
      siguientes = [...siguientes, ...rivalesEnBlanco(Math.max(0, porEquipo.min - 1 - siguientes.length))]
      const ids = [ID_DEL_CREADOR, ...siguientes.map(r => r.id)]
      setEquipos(prev => (equiposSirvenPara(nuevo, prev, ids) ? prev : repartirEnEquipos(nuevo, ids, prev)))
    } else {
      if (isTeamFormat(anterior)) {
        siguientes = siguientes.filter(r => !esRivalEnBlanco(r))
        if (siguientes.length > 0) setAnotaPorTodos(true)
      }
      siguientes = [...siguientes, ...rivalesEnBlanco(Math.max(0, rivalesIniciales(nuevo) - siguientes.length))]
      setEquipos([])
    }

    // «Cada uno la suya» sin nadie más no dice nada, y escondía el campo para agregar sin dejar cómo volver (Match Play
    // quitando al rival, y de vuelta a Stroke Play): sin gente se vuelve al valor de partida.
    if (!siguientes.some(r => r.nombre.trim())) setAnotaPorTodos(true)

    setFormatoState(nuevo)
    setRivales(siguientes)
  }

  const elegirFormato = (nuevo: FormatoJuego) => {
    // El modo NO se toca acá: `modo` se deriva del formato y del plan en cada
    // render. Antes se conservaba el modo previo y un free que venía de Stroke
    // Play Neto quedaba con un Match Play Neto bloqueado y sin botón activo.
    acomodarAlFormato(nuevo, leerRivales(), formato)
  }

  const sumar = (nuevos: RivalDelCreador[], equipoIdx?: number | 'solos'): RivalDelCreador[] => {
    const quedan = sumarRivales({ formato, rivales: leerRivales(), equipos: leerEquipos() }, nuevos, equipoIdx)
    setRivales(quedan.rivales)
    setEquipos(quedan.equipos)
    return quedan.sinCupo
  }

  /** Suma un jugador (`sumarRivales`); sin datos, abre una tarjeta en blanco. */
  const agregarRival = (base: DatosDeRival = {}, equipoIdx?: number) => { sumar([rivalVacio(base)], equipoIdx) }

  /**
   * Suma a varios en una sola actualización y deja los equipos armados. Los que vienen sin nombre se ignoran. Devuelve los que
   * no caben en el formato, para avisarlo.
   */
  const agregarRivales = <B extends DatosDeRival>(bases: readonly B[]): B[] => {
    const conNombre = bases.filter(b => b.nombre?.trim())
    const nuevos = conNombre.map(rivalVacio)
    const sinCupo = new Set(sumar(nuevos, 'solos'))
    return conNombre.filter((_, i) => sinCupo.has(nuevos[i]))
  }

  const actualizarRival = <K extends keyof RivalDelCreador>(
    idx: number,
    campo: K,
    valor: RivalDelCreador[K],
  ) => {
    setRivales(prev => prev.map((r, i) => (i === idx ? { ...r, [campo]: valor } : r)))
  }

  /**
   * Quita a un rival. Sacarlo de su equipo es una baja por ID: no hay
   * posiciones que recalcular. Un equipo rival que queda vacío desaparece; el
   * primero (el del creador) queda y la validación pide el compañero.
   */
  const quitarRival = (idx: number) => {
    const quitado = leerRivales()[idx]
    setRivales(prev => prev.filter((_, i) => i !== idx))
    if (!quitado) return
    setEquipos(prev =>
      prev
        .map(e => ({ ...e, miembros: e.miembros.filter(id => id !== quitado.id) }))
        .filter((e, i) => i === 0 || e.miembros.length > 0),
    )
  }

  /** Abre un equipo rival con sus tarjetas en blanco. */
  const agregarEquipoRival = () => {
    const porEquipo = jugadoresPorEquipo(formato)
    if (!porEquipo || !puedeSumarEquipo(formato, leerEquipos().length, 1 + leerRivales().length)) return
    const nuevos = rivalesEnBlanco(porEquipo.min)
    setRivales(prev => [...prev, ...nuevos])
    setEquipos(prev => [...prev.map(({ nombre, miembros }) => ({ nombre, miembros })), { nombre: nombreDeEquipo(prev.length), miembros: nuevos.map(r => r.id) }])
  }

  /**
   * Quita un equipo rival con toda su gente. El primer equipo no se quita, y el
   * creador nunca sale de la ronda: si se había movido al equipo que se quita,
   * vuelve al primero.
   */
  const quitarEquipo = (equipoIdx: number) => {
    const equipo = leerEquipos()[equipoIdx]
    if (equipoIdx === 0 || !equipo) return
    const ids = new Set(equipo.miembros.filter(id => id !== ID_DEL_CREADOR))
    const traeAlCreador = equipo.miembros.includes(ID_DEL_CREADOR)
    setRivales(prev => prev.filter(r => !ids.has(r.id)))
    setEquipos(prev =>
      prev
        .filter((_, i) => i !== equipoIdx)
        .map((e, i) => (i === 0 && traeAlCreador ? { ...e, miembros: [ID_DEL_CREADOR, ...e.miembros] } : e)),
    )
  }

  const renombrarEquipo = (equipoIdx: number, nombre: string) => {
    setEquipos(prev => prev.map((e, i) => (i === equipoIdx ? { ...e, nombre } : e)))
  }

  /**
   * Pasa a un jugador al otro equipo (corregir el reparto automático). El
   * creador también se puede mover: la identidad del equipo no depende de quién
   * esté. Si allá no cabe o acá quedaría un equipo bajo el mínimo, se intercambia
   * con alguien del otro equipo (`destinoParaMover`): nunca deja un equipo cojo.
   */
  const moverAlEquipo = (id: string) => {
    // Se calcula y se aplica sobre el MISMO estado: dos toques seguidos antes de
    // un render no pueden dejar a alguien dos veces en un equipo.
    setEquipos(prev => {
      const movimiento = destinoParaMover(formato, prev, id)
      return movimiento ? moverEntreEquipos(prev, id, movimiento) : prev
    })
  }

  /** Todos en un equipo, contra el par. */
  const juntarEquipos = () => {
    setEquipos(prev => (sePuedenJuntar(formato, prev) ? [{ ...prev[0], miembros: prev.flatMap(e => e.miembros), juntos: true }] : prev))
  }
  /** El equipo único, en dos. */
  const repartirEquipos = () => {
    setEquipos(prev => (sePuedeRepartir(formato, prev) ? repartirEnEquipos(formato, prev[0].miembros, prev) : prev))
  }

  /**
   * "¿Quién anota?" en los formatos que lo preguntan. «Yo, por todos»
   * abre la primera tarjeta de rival; "cada uno en su celular" cierra las que
   * siguen en blanco y guarda las escritas por si vuelve a cambiar de idea.
   */
  const elegirQuienAnota = (porTodos: boolean) => {
    setAnotaPorTodos(porTodos)
    if (!porTodos) setRivales(prev => prev.filter(r => !esRivalEnBlanco(r)))
  }

  /** «HCP a mano» de un jugador (el creador por `ID_DEL_CREADOR`); `null` vuelve a su índice. */
  const ponerHcpManual = (id: string, hcp: number | null) => {
    if (id === ID_DEL_CREADOR) setHcpManualCreador(hcp)
    else setRivales(prev => prev.map(r => (r.id === id ? { ...r, hcpManual: hcp } : r)))
  }
  const hcpManualDe = (id: string): number | null =>
    id === ID_DEL_CREADOR ? hcpManualCreador : (rivales.find(r => r.id === id)?.hcpManual ?? null)

  /**
   * Lo que precargar y repetir traen igual de una ronda: cancha, nueves, tee, hoyos y la vuelta de un 9. La salida
   * simultánea nunca viaja (vuelve al hoyo 1): una elegida antes en la pantalla no se cuela en la ronda repetida.
   */
  const traerCanchaYHoyos = (r: RondaReciente) => {
    setCancha(r.course_name)
    setCourseId(r.course_id)
    setNuevesRepetidos(r.course_id ? { courseId: r.course_id, recorridos: r.recorridos } : null)
    setTees(r.tees)
    setHoyosElegidos(r.holes === 9 ? 9 : 18)
    setMitad(r.holes === 9 && r.hoyo_inicio === 10 ? 'back' : 'front')
    setShotgun(false)
    setHoyoShotgun(1)
  }

  /**
   * Abre la pantalla con lo de la última ronda: cancha, tee, hoyos (y la vuelta), juego y hándicap. Sin la gente (19 %
   * repite grupo: aparecen como sugerencias al escribir) y sin juegos con plata (se arman de nuevo; repetir un Skins
   * entero sigue en «Repetir»). La salida simultánea nunca se precarga. Quien llama la aplica una sola vez y solo si
   * el usuario todavía no tocó nada.
   */
  const precargarUltimaRonda = (r: RondaReciente) => {
    traerCanchaYHoyos(r)
    if (r.modo_juego === 'gross' || r.modo_juego === 'neto') setModo(r.modo_juego)
    const formatoRepetido = esJuegoConPlata(r.formato_juego) ? 'stroke_play' : ((r.formato_juego as FormatoJuego) ?? 'stroke_play')
    acomodarAlFormato(formatoRepetido, leerRivales(), formato)
  }

  const elegirCancha = (nueva: { id: string | null; nombre: string }) => {
    setCancha(nueva.nombre)
    setCourseId(nueva.id)
    setNuevesRepetidos(null)
  }

  const limpiarCancha = () => {
    setCancha('')
    setCourseId(null)
    setNuevesRepetidos(null)
  }

  /**
   * Elegir 9 hoyos apaga el shotgun: el front/back ya define dónde se arranca, y
   * dejar los dos activos daba una ronda que empezaba en un hoyo fuera de la
   * mitad elegida.
   */
  const elegirHoyos = (n: 9 | 18) => {
    setHoyosElegidos(n)
    if (n === 9) {
      setMitad('front')
      setShotgun(false)
      setHoyoShotgun(1)
    } else if (!shotgun) {
      setHoyoShotgun(1)
    }
  }

  const elegirMitad = (nueva: MitadDeCancha) => setMitad(nueva)

  /**
   * «Salida simultánea»: el hoyo en que empieza el grupo. El 1 es la salida normal (sin salida simultánea). Solo con
   * 18 hoyos (la pantalla no la ofrece en 9, y `formaDeLaRonda` la ignora ahí: la vuelta elegida define el arranque).
   */
  const elegirHoyoDeSalida = (hoyo: number) => {
    setShotgun(hoyo !== 1)
    setHoyoShotgun(hoyo)
  }

  /**
   * Repite la configuración de una ronda anterior (cancha, tees, hoyos, formato,
   * modo y gente), con todo a la vista en la misma pantalla: la fecha, los
   * recorridos de una cancha de 27 hoyos y la vuelta de un 9 hoyos se ven y se
   * cambian ahí mismo.
   */
  const repetirRonda = (r: RondaReciente) => {
    traerCanchaYHoyos(r)
    // Timba libre y Skins no son formatos del formulario (su juego se arma de nuevo): se repite la ronda individual base.
    const formatoRepetido = esJuegoConPlata(r.formato_juego) ? 'stroke_play' : ((r.formato_juego as FormatoJuego) ?? 'stroke_play')
    // Se guarda lo pedido; `modo` le aplica formato y plan (un Match Play
    // Neto viejo, repetido por alguien sin Pro, queda en Gross a la vista).
    if (r.modo_juego === 'gross' || r.modo_juego === 'neto') setModo(r.modo_juego)
    // Se excluye al creador por identidad, no por posición: el orden de los
    // jugadores que devuelve la base no está garantizado.
    const traidos = r.jugadores
      .filter(j => !j.esCreador)
      // Con su género: sin él, un varón heredaba el Rojo de la ronda. El Rojo que trae de la ronda vieja tampoco vale
      // (repetir no es elegirlo): queda sin tee propio, como el creador (`fetchRondasRecientes`).
      .map(j => rivalVacio({
        nombre: j.nombre, handicap: j.handicap, tees: teeHeredadoPara(j.tees, j.genero), profileId: j.perfilId, genero: j.genero ?? null,
      }))
    setAnotaPorTodos(true)
    acomodarAlFormato(formatoRepetido, traidos, formato)
  }

  /** Rivales con nombre cargado — los únicos que llegan a la ronda. */
  const rivalesConNombre = rivalesEnJuego.filter(r => r.nombre.trim())

  // Una tarjeta sin nombre dentro de un equipo: a la ronda viaja sólo la gente con
  // nombre, así que el validador vería un equipo incompleto y diría "asigna a un
  // equipo" cuando el usuario no asigna nada; lo que falta es escribir el nombre.
  const sinNombreEnEquipos = esFormatoDeEquipo
    ? rivalesEnJuego.filter(r => !r.nombre.trim() && equipos.some(e => e.miembros.includes(r.id))).length
    : 0
  // Un varón con cuenta no hereda el rojo de la ronda (`teeDelRival`): hasta que elija su tee, no se puede crear.
  // Ni el creador sin un tee que la cancha publique (`SIN_TEE_ELEGIDO`, `useTeesCoherentes`).
  const sinTee = rivalesConNombre.filter(r => teeDelRival(r, tees) == null)
  const problemaDelFormulario = problemaPorNombresQueFaltan(sinNombreEnEquipos) ?? problemaPorTeesQueFaltan(sinTee, !tees)
  /** Tarjetas de rival agregadas sin nombre (no viajan a la ronda). */
  const filasSinNombre = rivalesEnJuego.length - rivalesConNombre.length

  return {
    cancha, courseId, elegirCancha, limpiarCancha, nuevesRepetidos,
    tees, setTees,
    fecha, setFecha,
    formato, elegirFormato, esFormatoDeEquipo,
    modo, setModo, netoBloqueado,
    llevaElScoreDelGrupo, preguntaQuienAnota, anotaPorTodos, elegirQuienAnota, hayGente,
    rivales, rivalesEnJuego, rivalesConNombre, filasSinNombre, agregarRival, agregarRivales, actualizarRival, quitarRival,
    problemaDelFormulario,
    repetirRonda,
    equipos, agregarEquipoRival, quitarEquipo, renombrarEquipo, moverAlEquipo, juntarEquipos, repartirEquipos,
    hoyosElegidos, elegirHoyos,
    mitad, elegirMitad,
    shotgun, hoyoShotgun, elegirHoyoDeSalida,
    hcpManualDe, ponerHcpManual, precargarUltimaRonda,
  }
}

export type FormularioDeRonda = ReturnType<typeof useFormularioDeRonda>
