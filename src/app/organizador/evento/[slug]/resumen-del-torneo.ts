// Qué muestra el panel del evento de cada torneo: estado, formato, lo armado y qué se puede hacer ahora. Reglas puras
// (las prueban los tests sin base); los datos llegan de `src/lib/data/panel-del-evento.ts`.
//
// Nada empuja a iniciar: «Preparar» siempre está, «Iniciar» abre la hoja «Revisar e iniciar» del torneo (el mismo flujo
// del panel, que pide confirmar) y preparar un torneo nunca depende de haber iniciado el otro (Juanjo 9-dic).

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
}

/** «Matches» en una copa o match play (cada grupo es un match); «Grupos» en el resto. */
export function nombreDeLosGrupos(formatoJuego: string | null | undefined): { plural: string; singular: string } {
  return isMatchPlayFormat(formatoJuego) ? { plural: 'Matches', singular: 'match' } : { plural: 'Grupos', singular: 'grupo' }
}

export function filasDeLaPreparacion(t: Pick<TorneoDelPanelDelEvento, 'formato_juego' | 'preparacion'>): FilaDelResumen[] {
  const p = t.preparacion
  if (!p) return []
  const g = nombreDeLosGrupos(t.formato_juego)
  const filas: FilaDelResumen[] = [
    { etiqueta: 'Inscritos', valor: String(p.inscritos) },
    {
      etiqueta: `${g.plural} armados`,
      valor: p.sinGrupo > 0 ? `${p.grupos} · ${p.sinGrupo} sin ${g.singular}` : String(p.grupos),
    },
  ]
  // Sin grupos todavía no hay a quién asignarle anotador: la fila no dice «0 de 0».
  if (p.grupos > 0) filas.push({ etiqueta: 'Con anotador', valor: `${p.conAnotador} de ${p.grupos}` })
  return filas
}

export function resumenDelTorneoEnElEvento(t: TorneoDelPanelDelEvento, nombreDelEvento: string): ResumenDelTorneoEnElEvento {
  // El mismo chip que el panel del torneo: en un evento inscribe el comité («Armando lista»).
  const { label, bg, fg } = badgeDelStatusEscrito(t.status, 'organizer', { inscribeElComite: true })
  const sinEmpezar = torneoSinEmpezar(t.status)
  const enVivo = verEnVivoDeLaFicha(t)
  return {
    nombre: nombreEnElEvento(t.name, nombreDelEvento),
    bajada: bajadaDelTorneo(t),
    estado: { label, bg, fg },
    filas: filasDeLaPreparacion(t),
    sinDatos: t.preparacion === null,
    preparar: rutaPanelDelTorneo(t.slug, 'preparar'),
    iniciar: sinEmpezar ? rutaParaIniciarElTorneo(t.slug) : null,
    abrirInscripciones: torneoEnBorrador(t.status),
    // Terminado, el en vivo es la tabla final: dice «Ver resultado» (como la portada).
    verEnVivo: enVivo && FINALIZADO_STATUSES.has(t.status ?? '') ? { ...enVivo, etiqueta: ETIQUETA_VER_RESULTADO } : enVivo,
  }
}
