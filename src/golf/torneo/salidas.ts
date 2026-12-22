/**
 * src/golf/torneo/salidas.ts
 *
 * Las salidas de un torneo: grupos que parten juntos del tee. FUENTE ÚNICA de «misma salida» para el panel del
 * organizador (las cuentas de la salida, `cuentasPorSalida`) y para el anotador de la copa (las tarjetas que un
 * mismo celular anota en una sola pantalla).
 */

import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { inscritoAprobado } from '@/golf/tournament-status'
import { clave } from '@/lib/particulas-de-apellido'

/**
 * Cuántos grupos del torneo parten juntos del tee, por defecto, al generar horarios: en match play cada grupo es un
 * match y salen dos; en parejas de una sola bola (scramble/foursome de 2) salen dos parejas. En el resto, el grupo ya
 * es la salida. El comité lo cambia en el panel.
 */
export function gruposPorSalidaPorDefecto(formato: string | null | undefined, tamanoDeEquipo: number): number {
  if (isMatchPlayFormat(formato)) return 2
  if (isSharedBallFormat(formato) && tamanoDeEquipo === 2) return 2
  return 1
}

/**
 * La hora «HH:MM» de cada grupo, en orden: `gruposPorSalida` grupos comparten hora y la siguiente salida parte
 * `intervaloMin` después. Los que comparten hora son la misma salida (`mismaSalida`): se anotan en una pantalla.
 */
/**
 * Cómo se le dice al grupo de salida según el formato: en match play cada grupo es un match; en formatos de equipo,
 * un equipo; un equipo de 2 es una pareja (scramble Padre-Hijo: «Pareja 3» y «HCP pareja», una sola palabra en la
 * pestaña). FUENTE ÚNICA de la palabra para la sección Grupos, sus avisos y la hoja de inicio.
 */
export function unidadDelGrupo(esMatchPlay: boolean, esEquipo: boolean, tamanoDelEquipo?: number | null): { uno: string; varios: string } {
  if (esMatchPlay) return { uno: 'match', varios: 'matches' }
  if (esEquipo && tamanoDelEquipo === 2) return { uno: 'pareja', varios: 'parejas' }
  return esEquipo ? { uno: 'equipo', varios: 'equipos' } : { uno: 'grupo', varios: 'grupos' }
}

/**
 * El nombre del grupo que se agrega: «Match 7», «Equipo 3», «Grupo 2». El número sigue al mayor que ya existe con esa
 * palabra (si se borró el 3 de 5, el nuevo es el 6, no otro 5); sin ninguno así, cuenta los que hay. Nadie escribe
 * nombres a mano (07-dic: Juanjo tipeó «Match 1»… «Match 6» uno por uno).
 */
export function nombreDelSiguienteGrupo(nombres: ReadonlyArray<string>, uno: string): string {
  const palabra = uno[0].toUpperCase() + uno.slice(1)
  const prefijo = `${palabra.toLowerCase()} `
  const numeros = nombres
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n.startsWith(prefijo) && /^\d+$/.test(n.slice(prefijo.length).trim()))
    .map((n) => Number(n.slice(prefijo.length)))
  return `${palabra} ${(numeros.length > 0 ? Math.max(...numeros) : nombres.length) + 1}`
}

/** El orden del grupo que se agrega: queda al final aunque se hayan borrado otros (antes `length` repetía un orden y
 *  el «Match 6» salía antes que el «Match 5»). */
export function ordenDelSiguienteGrupo(ordenes: ReadonlyArray<number | null | undefined>): number {
  return ordenes.reduce<number>((max, o) => Math.max(max, (o ?? -1) + 1), 0)
}

/** Tope de grupos que comparten una hora: una salida es a lo más un fourball de matches o cuatro parejas. */
export const MAX_GRUPOS_POR_SALIDA = 4

/** Minutos entre salidas cuando el campo viene vacío, en 0 o no es número (el mismo que muestra el panel al abrir). */
export const INTERVALO_DE_SALIDA_POR_DEFECTO = 10

/**
 * El intervalo que se usa de verdad: un entero ≥ 1. Vacío, 0, negativo o NaN → `INTERVALO_DE_SALIDA_POR_DEFECTO` (con 0
 * todos quedarían a la misma hora, y NaN escribiría «NaN:NaN»).
 */
export function intervaloDeSalida(intervaloMin: number | null | undefined): number {
  const n = Math.floor(Number(intervaloMin))
  return Number.isFinite(n) && n >= 1 ? n : INTERVALO_DE_SALIDA_POR_DEFECTO
}

/** Hora de la primera salida si el campo «Hora inicio» viene vacío o mal escrito. */
export const HORA_DE_INICIO_POR_DEFECTO = '08:00'

/**
 * «Primera salida» del torneo (`tournaments.first_tee_time`, borrador `first_tee_time`): «HH:MM» de 00:00 a 23:59. La
 * misma regla que el CHECK de la columna (migración 20261218120000).
 */
export const PRIMERA_SALIDA_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * La hora con que parte el panel al armar las salidas: la primera salida que eligió el organizador o, sin ella (torneo de
 * antes, columna todavía ausente en la base, valor raro), `HORA_DE_INICIO_POR_DEFECTO`.
 */
export function primeraSalidaDelTorneo(valor: unknown): string {
  return primeraSalidaElegida(valor) ?? HORA_DE_INICIO_POR_DEFECTO
}

/** La primera salida que el organizador eligió, o null si no eligió ninguna válida. Lo que se guarda en el torneo. */
export function primeraSalidaElegida(valor: unknown): string | null {
  return typeof valor === 'string' && PRIMERA_SALIDA_RE.test(valor) ? valor : null
}

/**
 * La hora de inicio que se usa de verdad, en minutos desde medianoche: «HH:MM» (o «HH:MM:SS») válida; vacía o
 * inválida → `HORA_DE_INICIO_POR_DEFECTO` (si no, se escribiría «NaN:NaN»). Mismo criterio que `intervaloDeSalida`.
 */
export function minutosDeInicio(inicio: string | null | undefined): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec((inicio ?? '').trim())
  const h = m ? Number(m[1]) : NaN
  const min = m ? Number(m[2]) : NaN
  if (m && h <= 23 && min <= 59) return h * 60 + min
  const [dh, dm] = HORA_DE_INICIO_POR_DEFECTO.split(':').map(Number)
  return dh * 60 + dm
}

/** Minutos desde medianoche → «HH:MM». */
const aHoraHHMM = (t: number) => `${Math.floor(t / 60).toString().padStart(2, '0')}:${(t % 60).toString().padStart(2, '0')}`

/** La hora de inicio que se usa de verdad, como «HH:MM» (vacía o inválida → `HORA_DE_INICIO_POR_DEFECTO`). Para avisos. */
export function horaDeInicio(inicio: string | null | undefined): string {
  return aHoraHHMM(minutosDeInicio(inicio))
}

export function horasDeSalida(cuantos: number, inicio: string, intervaloMin: number, gruposPorSalida: number): string[] {
  const inicioMin = minutosDeInicio(inicio)
  const porSalida = Math.max(1, Math.floor(gruposPorSalida) || 1)
  const intervalo = intervaloDeSalida(intervaloMin)
  return Array.from({ length: cuantos }, (_, i) => {
    return aHoraHHMM(inicioMin + Math.floor(i / porSalida) * intervalo)
  })
}

/**
 * Horas para los grupos que no tienen (`null` en `horas`, en el orden del panel), SIN mover a los que ya tienen: se
 * llena primero la última salida hasta `gruposPorSalida` y después se sigue cada `intervaloMin`. Sin ninguna hora,
 * parte de `inicio` (igual que `horasDeSalida`). Devuelve la hora nueva por posición; null = conserva la suya.
 */
export function horasParaLosSinHora(
  horas: ReadonlyArray<string | null>, inicio: string, intervaloMin: number, gruposPorSalida: number,
): (string | null)[] {
  const porSalida = Math.max(1, Math.floor(gruposPorSalida) || 1)
  const intervalo = intervaloDeSalida(intervaloMin)
  const aMin = (h: string) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
  const conHora = horas.filter((h): h is string => h != null)
  let ultima: number
  let enLaUltima: number
  if (conHora.length === 0) { ultima = minutosDeInicio(inicio); enLaUltima = 0 } else {
    ultima = Math.max(...conHora.map(aMin))
    enLaUltima = conHora.filter((h) => aMin(h) === ultima).length
  }
  return horas.map((h) => {
    if (h != null) return null
    if (enLaUltima >= porSalida) { ultima += intervalo; enLaUltima = 0 }
    enLaUltima++
    return aHoraHHMM(ultima)
  })
}

/**
 * La hora «HH:MM» del grupo que se agrega a mano (`horasParaLosSinHora` con un grupo más): completa la última salida
 * hasta `gruposPorSalida` y si está llena va `intervaloMin` después; sin ninguna hora, `inicio`. Los grupos sin hora no
 * cuentan. Así el «Match 2» agregado a mano sale con el «Match 1», igual que con «Armar matches»: sin hora no había
 * salida y su jugador no podía anotar los dos matches (inbox Juanjo 09-dic).
 */
export function horaDelGrupoNuevo(
  horas: ReadonlyArray<string | null>, inicio: string, intervaloMin: number, gruposPorSalida: number,
): string {
  const conHora = horas.filter((h): h is string => h != null)
  return horasParaLosSinHora([...conHora, null], inicio, intervaloMin, gruposPorSalida)[conHora.length] as string
}

/** Hora de salida de un grupo (`tournament_groups.tee_time`); null = sin hora asignada. */
type HoraDeSalida = string | null | undefined

/**
 * ¿Dos grupos salen juntos? Mismo instante de salida, y conocido: dos grupos sin hora NO son la misma salida (sin hora no
 * se sabe con quién sale cada uno, y unirlos pondría en una pantalla tarjetas que se juegan en otro momento).
 */
export function mismaSalida(a: HoraDeSalida, b: HoraDeSalida): boolean {
  if (a == null || b == null) return false
  if (a === b) return true
  // El mismo instante escrito distinto («…T11:00:00.000Z» recién calculado vs «…T11:00:00+00:00» leído de la base).
  const ta = Date.parse(a)
  return Number.isFinite(ta) && ta === Date.parse(b)
}

/**
 * ¿Nadie de la salida de `grupoId` tiene cuenta? FUENTE ÚNICA (aviso de anotadores y selector «Anota»). Cuenta como
 * «con cuenta» un inscrito APROBADO con `user_id`, el mismo criterio que `candidatosAAnotar`: un pendiente con cuenta
 * no puede anotar. El organizador no cuenta aunque juegue: es otra opción del selector («Anota el organizador»).
 */
export function salidaSinCuentas(
  grupos: ReadonlyArray<{ id: string; tee_time: HoraDeSalida; players: ReadonlyArray<{ player_id: string }> }>,
  grupoId: string,
  inscritos: ReadonlyArray<{ id: string; user_id?: string | null; status?: string | null }>,
  organizerId: string | null | undefined,
): boolean {
  const g = grupos.find((x) => x.id === grupoId)
  if (!g) return false
  const conCuenta = new Set(inscritos.filter((p) => inscritoAprobado(p.status) && p.user_id && p.user_id !== organizerId).map((p) => p.id))
  const salida = grupos.filter((x) => x.id === grupoId || mismaSalida(x.tee_time, g.tee_time))
  return salida.every((x) => x.players.every((gp) => !conCuenta.has(gp.player_id)))
}

/**
 * Los grupos con jugadores agrupados por salida (`mismaSalida`; sin hora, cada uno la suya), en el orden recibido.
 * FUENTE ÚNICA de «qué grupos salen juntos» para el anotador por salida (panel y «Armar matches»).
 */
export function agruparPorSalida<G extends { tee_time: HoraDeSalida }>(grupos: ReadonlyArray<G>, conJugadores: (g: G) => boolean): G[][] {
  const salidas: G[][] = []
  for (const g of grupos) {
    if (!conJugadores(g)) continue
    const s = salidas.find((x) => mismaSalida(x[0].tee_time, g.tee_time))
    if (s) s.push(g)
    else salidas.push([g])
  }
  return salidas
}

/** Una salida numerada: «Salida 1 · 08:10». `hora` es la del primer grupo (todos salen al mismo instante). */
export interface SalidaNumerada<G> {
  /** 1, 2, 3… por hora de salida. */
  numero: number
  /** El `tee_time` de la salida (ISO); null = sin hora. */
  hora: string | null
  grupos: G[]
}

/**
 * Las salidas EN ORDEN DE HORA y numeradas (Juanjo 10-dic: «las salidas SIEMPRE se deben reordenar por horario y las
 * que tienen el mismo horario se muestran juntas por salida con número de salida»). FUENTE ÚNICA del orden y del número
 * de salida que ve el comité (Tarjetas del panel y torre de control). Mismo instante = misma salida (`mismaSalida`);
 * los grupos sin hora van al final, cada uno su propia salida, en el orden recibido (el sort es estable).
 */
export function salidasPorHora<G>(grupos: ReadonlyArray<G>, horaDe: (g: G) => HoraDeSalida): SalidaNumerada<G>[] {
  const instante = (g: G) => {
    const h = horaDe(g)
    const ms = h == null ? NaN : Date.parse(h)
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
  }
  const ordenados = [...grupos].sort((a, b) => instante(a) - instante(b) || 0)
  const salidas: SalidaNumerada<G>[] = []
  for (const g of ordenados) {
    const s = salidas.find((x) => mismaSalida(x.hora, horaDe(g)))
    if (s) s.grupos.push(g)
    else salidas.push({ numero: salidas.length + 1, hora: horaDe(g) ?? null, grupos: [g] })
  }
  return salidas
}

/**
 * ¿Alguna salida tiene hora? Sin ninguna, numerarlas («Salida 1», «Salida 2»…, una por grupo) inventa un orden que
 * el comité no fijó: se muestran como una sola lista, sin encabezados (revisión 10-dic).
 */
export function hayHoraDeSalida(salidas: ReadonlyArray<Pick<SalidaNumerada<unknown>, 'hora'>>): boolean {
  return salidas.some((s) => s.hora != null && Number.isFinite(Date.parse(s.hora)))
}

/**
 * ¿La cuenta `userId` juega en este grupo o en uno de su misma salida (`mismaSalida`)? Es el jugador que puede
 * anotarlo (`puedeAnotarElGrupo`); el panel usa la misma regla vía `mismaSalida` (`anotadoresPorSalida`,
 * `candidatosAAnotar`).
 */
export function cuentaSaleConElGrupo<G extends { tee_time?: HoraDeSalida; players: ReadonlyArray<{ player_id: string }> }>(
  grupo: G,
  grupos: ReadonlyArray<G>,
  cuentaDe: ReadonlyMap<string, string | null>,
  userId: string,
): boolean {
  return grupos.some(
    (o) => (o === grupo || mismaSalida(o.tee_time, grupo.tee_time)) && o.players.some((x) => cuentaDe.get(x.player_id) === userId),
  )
}

/**
 * ¿La cuenta `userId` NO juega el torneo? `cuentaDe`: inscrito aprobado → su cuenta. Una cuenta que no juega (un
 * padre, un caddie) puede anotar cualquier salida: no está en la cancha jugando en otro lado (inbox Juanjo 09-dic).
 * Ojo: un inscrito a mano SIN cuenta vinculada no aparece en `cuentaDe`; el buscador lo detecta por el nombre
 * (`homonimoDeOtraSalida`, dentro de `motivoParaNoAnotarElGrupo`).
 */
export function cuentaQueNoJuega(cuentaDe: ReadonlyMap<string, string | null>, userId: string): boolean {
  for (const cuenta of cuentaDe.values()) if (cuenta === userId) return false
  return true
}

/**
 * ¿Puede `userId` anotar este grupo? El organizador y una cuenta que no juega el torneo (`cuentaQueNoJuega`), sí,
 * cualquier salida. Un jugador, solo la suya (`cuentaSaleConElGrupo`): el que quedó elegido y después cambió de grupo
 * o de hora estaría anotando a gente que juega en otro lado de la cancha. FUENTE ÚNICA del inicio (`motivoAnotadores`)
 * y del panel (`ajustesDeAnotadorPorSalida`, el aviso del selector).
 */
export function puedeAnotarElGrupo<G extends { tee_time?: HoraDeSalida; players: ReadonlyArray<{ player_id: string }> }>(
  grupo: G,
  grupos: ReadonlyArray<G>,
  cuentaDe: ReadonlyMap<string, string | null>,
  userId: string,
  organizerId: string | null | undefined,
): boolean {
  if (organizerId && userId === organizerId) return true
  return cuentaQueNoJuega(cuentaDe, userId) || cuentaSaleConElGrupo(grupo, grupos, cuentaDe, userId)
}

/** Un jugador de otra salida encontrado con el buscador: el inicio no lo dejaría anotar esta salida. */
export const COPY_JUEGA_EN_OTRA_SALIDA = 'Juega en otra salida'

/**
 * Un jugador de otro grupo cuando este grupo o el suyo no tienen hora: sin hora no se sabe si salen juntos
 * (`mismaSalida`), y «Juega en otra salida» mentía si eran dos matches de la misma salida (inbox Juanjo 09-dic).
 */
export const COPY_FALTA_LA_HORA_DE_SALIDA = 'Falta la hora de salida: ponla para que anote su salida'

/** Lo mismo con el torneo iniciado: la hora ya no se edita, así que no se pide ponerla (revisión #1075). */
export const COPY_SIN_HORA_DE_SALIDA = 'Sin hora de salida'

/** El nombre para comparar: sin tildes, mayúsculas ni espacios de más («José  PÉREZ» = «jose perez»). */
export function nombreComparable(nombre: string | null | undefined): string {
  return clave((nombre ?? '').trim().replace(/\s+/g, ' '))
}

/** Un inscrito aprobado SIN cuenta (nombre escrito a mano) y el grupo donde juega (null = todavía sin grupo). */
export interface JugadorSinCuenta<G> {
  nombre: string
  grupo: G | null
}

/**
 * ¿La cuenta `nombre` es, con toda probabilidad, un inscrito sin cuenta que juega en OTRA salida que `grupo`? Mismo
 * nombre completo (`nombreComparable`). `cuentaQueNoJuega` no lo ve (el inscrito no tiene `user_id`): sin esto, su
 * propia cuenta pasaría por «no juega» y anotaría otra salida mientras él juega la suya. Si alguno de los homónimos
 * sale con `grupo`, puede anotarla (es de su salida). Devuelve el homónimo de otra salida, o null.
 */
export function homonimoDeOtraSalida<G extends { id: string; tee_time?: HoraDeSalida }>(
  grupo: G,
  sinCuenta: ReadonlyArray<JugadorSinCuenta<G>>,
  nombre: string | null | undefined,
): JugadorSinCuenta<G> | null {
  const buscado = nombreComparable(nombre)
  if (!buscado) return null
  const mismos = sinCuenta.filter((j) => nombreComparable(j.nombre) === buscado)
  const deEstaSalida = (j: JugadorSinCuenta<G>) => j.grupo != null && (j.grupo.id === grupo.id || mismaSalida(j.grupo.tee_time, grupo.tee_time))
  if (mismos.length === 0 || mismos.some(deEstaSalida)) return null
  return mismos[0]
}

/**
 * Por qué la cuenta `perfil` (encontrada con el buscador «Otro usuario de Golfers+…») no puede anotar `grupo`; null =
 * puede. FUENTE ÚNICA del buscador antes de iniciar y en cancha: un jugador de otra salida (`puedeAnotarElGrupo`; si
 * este grupo o el suyo no tienen hora, se pide la hora: `COPY_FALTA_LA_HORA_DE_SALIDA`; con `horaEditable` false, ya
 * iniciado, solo `COPY_SIN_HORA_DE_SALIDA`), o
 * una cuenta con el mismo nombre que un inscrito sin cuenta de otra salida (`homonimoDeOtraSalida`: se pregunta «¿Es X?»,
 * pero se puede elegir igual: padre e hijo con el mismo nombre). Bloquea o solo avisa: `motivoImpideAnotar`.
 */
export function motivoParaNoAnotarElGrupo<G extends { id: string; tee_time?: HoraDeSalida; players: ReadonlyArray<{ player_id: string }> }>(
  grupo: G,
  grupos: ReadonlyArray<G>,
  cuentaDe: ReadonlyMap<string, string | null>,
  perfil: { id: string; name: string | null },
  organizerId: string | null | undefined,
  sinCuenta: ReadonlyArray<JugadorSinCuenta<G>>,
  nombreDelGrupo: (g: G) => string,
  horaEditable = true,
): string | null {
  if (!puedeAnotarElGrupo(grupo, grupos, cuentaDe, perfil.id, organizerId)) {
    const susGrupos = grupos.filter((o) => o.players.some((x) => cuentaDe.get(x.player_id) === perfil.id))
    const sinHora = grupo.tee_time == null || susGrupos.some((o) => o.tee_time == null)
    if (!sinHora) return COPY_JUEGA_EN_OTRA_SALIDA
    return horaEditable ? COPY_FALTA_LA_HORA_DE_SALIDA : COPY_SIN_HORA_DE_SALIDA
  }
  if (perfil.id === organizerId || !cuentaQueNoJuega(cuentaDe, perfil.id)) return null
  const homonimo = homonimoDeOtraSalida(grupo, sinCuenta, perfil.name)
  if (!homonimo) return null
  return `¿Es ${homonimo.nombre}? ${homonimo.grupo ? `Juega en ${nombreDelGrupo(homonimo.grupo)}` : 'Juega el torneo'}`
}

/**
 * Si el motivo de `motivoParaNoAnotarElGrupo` impide elegir la cuenta (juega en otra salida, o falta la hora) o solo avisa (homónimo de
 * un inscrito sin cuenta: puede ser otra persona, y se elige igual).
 */
export function motivoImpideAnotar(motivo: string | null): boolean {
  return motivo === COPY_JUEGA_EN_OTRA_SALIDA || motivo === COPY_FALTA_LA_HORA_DE_SALIDA || motivo === COPY_SIN_HORA_DE_SALIDA
}

/**
 * Cuántas salidas hay entre estos grupos (`mismaSalida`: misma hora conocida; un grupo sin hora es una salida aparte).
 * null si ninguno tiene hora todavía: sin horarios no hay salidas que contar.
 */
export function cuantasSalidas(horas: ReadonlyArray<HoraDeSalida>): number | null {
  if (!horas.some((h) => h != null)) return null
  const vistas: HoraDeSalida[] = []
  let n = 0
  for (const h of horas) {
    if (h != null && vistas.some((v) => mismaSalida(v, h))) continue
    vistas.push(h)
    n++
  }
  return n
}

/** Lo que una tarjeta de grupo necesita para saber si se anota junto a otra. */
export interface TarjetaDeLaSalida {
  teeTime: HoraDeSalida
  /** `rondas_libres.hoyo_inicio`. */
  hoyoInicio: number | null
  /** `rondas_libres.holes`. */
  holes: number | null
}

/**
 * ¿Estas dos tarjetas se anotan en la misma pantalla? Misma salida (`mismaSalida`) y los mismos hoyos: con otro hoyo
 * de inicio u otra cantidad de hoyos, el hoyo en pantalla no sería el mismo para las dos.
 */
export function seAnotanJuntas(a: TarjetaDeLaSalida, b: TarjetaDeLaSalida): boolean {
  return mismaSalida(a.teeTime, b.teeTime) && a.hoyoInicio === b.hoyoInicio && a.holes === b.holes
}
