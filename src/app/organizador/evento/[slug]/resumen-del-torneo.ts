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
 * Lo primero que falta para iniciar, con el mismo conteo de la hoja «Revisar e iniciar». null = está listo. Sin poder
 * leer lo armado no se afirma que esté listo: dice que falta revisarlo.
 */
export function loQueFalta(t: Pick<TorneoDelPanelDelEvento, 'formato_juego' | 'preparacion'>): string | null {
  const p = t.preparacion
  if (!p) return 'Revisa cómo va en «Preparar»'
  const g = nombreDeLosGrupos(t.formato_juego)
  if (p.inscritos === 0) return 'Faltan los jugadores'
  if (p.sinGrupo > 0) return `${p.sinGrupo} ${p.sinGrupo === 1 ? 'jugador' : 'jugadores'} sin ${g.singular}`
  if (p.incompletos > 0) return `${p.incompletos} ${p.incompletos === 1 ? `${g.singular} incompleto` : `${g.plural.toLowerCase()} incompletos`}`
  if (p.grupos === 0) return `Faltan los ${g.plural.toLowerCase()}`
  const sinAnotador = p.grupos - p.conAnotador
  if (sinAnotador > 0) return `${sinAnotador} ${sinAnotador === 1 ? `${g.singular} sin anotador` : `${g.plural.toLowerCase()} sin anotador`}`
  return null
}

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
  const falta = sinEmpezar ? loQueFalta(t) : null
  const accion: ResumenDelTorneoEnElEvento['accion'] = !sinEmpezar && verEnVivo
    ? { tipo: 'ver', ...verEnVivo }
    : sinEmpezar && falta === null
      ? { tipo: 'iniciar', href: rutaParaIniciarElTorneo(t.slug), etiqueta: 'Iniciar torneo' }
      : { tipo: 'preparar', href: preparar, etiqueta: 'Preparar' }
  return {
    accion,
    falta,
    nombre: nombreEnElEvento(t.name, nombreDelEvento),
    bajada: bajadaDelTorneo(t),
    estado: { label, bg, fg },
    filas: filasDeLaPreparacion(t),
    sinDatos: t.preparacion === null,
    preparar,
    iniciar: sinEmpezar ? rutaParaIniciarElTorneo(t.slug) : null,
    abrirInscripciones: torneoEnBorrador(t.status),
    // Terminado, el en vivo es la tabla final: dice «Ver resultado» (como la portada).
    verEnVivo,
  }
}
