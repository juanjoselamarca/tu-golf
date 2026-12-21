// Qué muestra el panel del evento de cada torneo: estado, formato, lo armado y qué se puede hacer ahora. Reglas puras
// (las prueban los tests sin base); los datos llegan de `src/lib/data/panel-del-evento.ts`.
//
// Un solo botón principal por torneo (Juanjo 9-dic, noche): «Preparar» mientras falte algo e «Iniciar torneo» recién con
// todo listo (abre la hoja «Revisar e iniciar», que pide confirmar). Preparar un torneo nunca depende del otro.

import { isMatchPlayFormat } from '@/golf/formats'
import { badgeDelStatusEscrito, torneoEnBorrador, torneoSinEmpezar } from '@/golf/tournament-status'
import { bajadaDelTorneo, nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { ETIQUETA_VER_RESULTADO, rutaPanelDelTorneo, rutaParaIniciarElTorneo, verEnVivoDeLaFicha } from '@/golf/torneo/entrada-del-evento'
import { FINALIZADO_STATUSES } from '@/golf/tournament-live-status'
import type { TorneoDelPanelDelEvento } from '@/lib/data/panel-del-evento'

export interface FilaDelResumen {
  etiqueta: string
  valor: string
}

export interface ResumenDelTorneoEnElEvento {
  /** «Ryder Junior vs Senior» sin el nombre del evento adelante. */
  nombre: string
  /** «Match Play Neto · Hoyos 1-9». */
  bajada: string
  estado: { label: string; bg: string; fg: string }
  /** Inscritos, matches o grupos armados, anotadores. Vacío si no se pudo leer (`sinDatos`). */
  filas: FilaDelResumen[]
  sinDatos: boolean
  /** Lo armado en una línea, bajo la tarjeta de la portada: «12 inscritos · 6 matches · 1 match ×2 · 6 de 6 con anotador». */
  linea: string | null
  /** Siempre: el panel del torneo. */
  preparar: string
  /** Borrador o lista abierta: la hoja de inicio del torneo. null = ya empezó o terminó. */
  iniciar: string | null
  /** En borrador: abrir inscripciones (la misma acción de la barra del panel). */
  abrirInscripciones: boolean
  /** En juego o terminado: el en vivo (o el resultado). */
  verEnVivo: { href: string; etiqueta: string } | null
  /**
   * El ÚNICO botón principal de la tarjeta (Juanjo 9-dic: «no debería dejar iniciar sin preparar»): «Preparar» mientras
   * falte algo, «Iniciar torneo» con todo listo, «Ver en vivo»/«Ver resultado» una vez empezado.
   */
  accion: { tipo: 'preparar' | 'iniciar' | 'ver'; href: string; etiqueta: string }
  /** Lo primero que falta para poder iniciar, en palabras («Faltan 4 jugadores sin match»); null = nada o ya empezó. */
  falta: string | null
}

/**
 * Lo primero que falta para iniciar, dicho tras «Falta:» en la tarjeta. null = lo que cuenta este resumen está listo.
 * Es un adelanto, no la hoja «Revisar e iniciar»: no ve equipos de la copa, anotador de otra salida ni hándicap del
 * comité; esos los frena la hoja al iniciar. El anotador sigue su regla (`motivoAnotadores`): todo o nada, y sin
 * ninguno se inicia igual (cada jugador anota su fila). Sin poder leer lo armado no se afirma que esté listo.
 */
export function loQueFalta(t: Pick<TorneoDelPanelDelEvento, 'formato_juego' | 'preparacion'>): string | null {
  const p = t.preparacion
  if (!p) return 'revisarlo en «Preparar»'
  const g = nombreDeLosGrupos(t.formato_juego)
  if (p.inscritos === 0) return 'los jugadores'
  if (p.sinGrupo > 0) return `${p.sinGrupo} ${p.sinGrupo === 1 ? 'jugador' : 'jugadores'} sin ${g.singular}`
  if (p.incompletos > 0) return `${p.incompletos} ${p.incompletos === 1 ? `${g.singular} incompleto` : `${g.plural.toLowerCase()} incompletos`}`
  if (p.grupos === 0) return `los ${g.plural.toLowerCase()}`
  const sinAnotador = p.grupos - p.conAnotador
  if (p.conAnotador > 0 && sinAnotador > 0) return `el anotador de ${sinAnotador} ${sinAnotador === 1 ? g.singular : g.plural.toLowerCase()}`
  return null
}

/** Un torneo en borrador no se inicia: primero se abre (el botón «Abrir el evento» del panel, que abre los dos). */
export const FALTA_ABRIR_EL_EVENTO = 'abrir el evento'

/** «Matches» en una copa o match play (cada grupo es un match); «Grupos» en el resto. */
export function nombreDeLosGrupos(formatoJuego: string | null | undefined): { plural: string; singular: string } {
  return isMatchPlayFormat(formatoJuego) ? { plural: 'Matches', singular: 'match' } : { plural: 'Grupos', singular: 'grupo' }
}

export function filasDeLaPreparacion(t: Pick<TorneoDelPanelDelEvento, 'formato_juego' | 'preparacion'>): FilaDelResumen[] {
  const p = t.preparacion
  if (!p) return []
  const g = nombreDeLosGrupos(t.formato_juego)
  // Armados = listos para iniciar (en match play, completos); lo que falta va al lado, como lo pide la hoja de inicio.
  const armados = [
    String(p.grupos),
    p.incompletos > 0 ? `${p.incompletos} ${p.incompletos === 1 ? 'incompleto' : 'incompletos'}` : null,
    p.sinGrupo > 0 ? `${p.sinGrupo} sin ${g.singular}` : null,
  ].filter((x): x is string => x !== null)
  const filas: FilaDelResumen[] = [
    { etiqueta: 'Inscritos', valor: String(p.inscritos) },
    { etiqueta: `${g.plural} armados`, valor: armados.join(' · ') },
  ]
  // Sin grupos todavía no hay a quién asignarle anotador: la fila no dice «0 de 0».
  if (p.grupos > 0) filas.push({ etiqueta: 'Con anotador', valor: `${p.conAnotador} de ${p.grupos}` })
  return filas
}

/**
 * Lo armado en UNA línea (variante B: el panel es la portada, sin tabla): inscritos, matches o grupos armados, los matches
 * que valen más en la copa y cuántos tienen anotador. null si no se pudo leer (la tarjeta lo dice, sin ceros inventados).
 */
export function lineaDeLaPreparacion(t: Pick<TorneoDelPanelDelEvento, 'formato_juego' | 'preparacion'>): string | null {
  const p = t.preparacion
  if (!p) return null
  const g = nombreDeLosGrupos(t.formato_juego)
  const cuenta = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`
  const partes = [
    cuenta(p.inscritos, 'inscrito', 'inscritos'),
    cuenta(p.grupos, g.singular, g.plural.toLocaleLowerCase('es-CL')),
    p.incompletos > 0 ? cuenta(p.incompletos, 'incompleto', 'incompletos') : null,
    p.sinGrupo > 0 ? `${p.sinGrupo} sin ${g.singular}` : null,
    ...(p.conValor ?? []).map((v) => `${cuenta(v.matches, 'match', 'matches')} ×${v.valor}`),
    // Sin grupos todavía no hay a quién asignarle anotador: no dice «0 de 0».
    p.grupos > 0 ? `${p.conAnotador} de ${p.grupos} con anotador` : null,
  ]
  return partes.filter((x): x is string => x !== null).join(' · ')
}

/**
 * El torneo con lo que se abrió desde el panel (`useAbrirInscripciones`): un borrador recién abierto pasa a `open` sin
 * esperar la relectura de la página. Solo cambia un borrador; cualquier otro estado ya viene del servidor.
 */
export function conInscripcionesAbiertas<T extends Pick<TorneoDelPanelDelEvento, 'id' | 'status'>>(t: T, abiertos: ReadonlySet<string>): T {
  return abiertos.has(t.id) && torneoEnBorrador(t.status) ? { ...t, status: 'open' } : t
}

export function resumenDelTorneoEnElEvento(t: TorneoDelPanelDelEvento, nombreDelEvento: string): ResumenDelTorneoEnElEvento {
  // El mismo chip que el panel del torneo: en un evento inscribe el comité («Armando lista»).
  const { label, bg, fg } = badgeDelStatusEscrito(t.status, 'organizer', { inscribeElComite: true })
  const sinEmpezar = torneoSinEmpezar(t.status)
  const enVivo = verEnVivoDeLaFicha(t)
  const verEnVivo = enVivo && FINALIZADO_STATUSES.has(t.status ?? '') ? { ...enVivo, etiqueta: ETIQUETA_VER_RESULTADO } : enVivo
  const preparar = rutaPanelDelTorneo(t.slug, 'preparar')
  // En borrador lo primero es abrir el evento (el bloque dorado de arriba lo pide): antes de eso la lista no se arma,
  // así que no se adelanta lo que falta adentro. Abierto, se dice lo que falta para iniciar.
  const falta = !sinEmpezar ? null : torneoEnBorrador(t.status) ? FALTA_ABRIR_EL_EVENTO : loQueFalta(t)
  // Sin nadie inscrito, preparar es la lista.
  const sinNadie = sinEmpezar && t.preparacion?.inscritos === 0
  const accion: ResumenDelTorneoEnElEvento['accion'] = !sinEmpezar && verEnVivo
    ? { tipo: 'ver', ...verEnVivo }
    : sinEmpezar && falta === null
      ? { tipo: 'iniciar', href: rutaParaIniciarElTorneo(t.slug), etiqueta: 'Iniciar torneo' }
      : { tipo: 'preparar', href: sinNadie ? rutaPanelDelTorneo(t.slug, 'inscritos') : preparar, etiqueta: 'Preparar' }
  return {
    accion,
    falta,
    nombre: nombreEnElEvento(t.name, nombreDelEvento),
    bajada: bajadaDelTorneo(t),
    estado: { label, bg, fg },
    filas: filasDeLaPreparacion(t),
    linea: lineaDeLaPreparacion(t),
    sinDatos: t.preparacion === null,
    preparar,
    iniciar: sinEmpezar ? rutaParaIniciarElTorneo(t.slug) : null,
    abrirInscripciones: torneoEnBorrador(t.status),
    // Terminado, el en vivo es la tabla final: dice «Ver resultado» (como la portada).
    verEnVivo,
  }
}
