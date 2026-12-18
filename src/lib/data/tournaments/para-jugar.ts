// src/lib/data/tournaments/para-jugar.ts
//
// «Para jugar · Obligatorio» del panel del organizador (diseño v4, 17-dic-2026: pantallas 4, 8, 9 y 10 de
// `docs/design-decisions/2026-12-17-crear-torneo-v4.md`). Cinco filas, siempre en el mismo orden: Torneo, Equipos
// (solo copa), Salidas, Tees y HCP, y Matches (o Equipos, o Grupos) y anotadores.
//
// No define ninguna regla: reparte en filas los ítems de `listaDeChequeoDeInicio`, que compone la fuente única de lo
// que impide iniciar (`motivoParaNoIniciar`, la misma de la ruta de inicio). Invariante, con test: alguna fila
// `bloquea` ⇔ `lista.motivo !== null`. El `estado` es solo lo que se pinta (✓, !, número, círculo punteado); lo que
// decide si se puede iniciar es `bloquea`.
//
// Módulo PURO: lo usa el cliente.

import { formatLabel } from '@/golf/core/rules'
import { listaCorta, nombradosEnListaCorta } from '@/golf/torneo/gestion-en-juego'
import { MIN_JUGADORES_PARA_INICIAR, MOTIVO_FALTAN_JUGADORES } from './motivo-para-no-iniciar'
import { avisoSinTeeQueNoCambiaElResultado, type ClaveDeChequeo, type ItemDeChequeo, type ListaDeChequeoDeInicio, type PasoDondeSeArregla } from './lista-de-chequeo-de-inicio'

/** ✓ listo · ! falta · número dorado = propuesto por la app y sin confirmar · círculo punteado = todavía no se puede. */
export type EstadoDeFila = 'listo' | 'falta' | 'por_confirmar' | 'todavia_no'

export type ClaveParaJugar = 'torneo' | 'equipos' | 'salidas' | 'tees_y_hcp' | 'matches_y_anotadores'

/** Dónde se arregla: una pestaña del panel, la edición del torneo o la propuesta de matches (pantalla 7). */
export type DondeSeArregla = PasoDondeSeArregla | 'editar' | 'propuesta'

export interface EquipoDeLaFila {
  nombre: string
  /** El lado de la copa (`EQUIPO_DE_COPA`): el cuadrado se pinta con su color. */
  lado: 'a' | 'b'
  jugadores: number
}

export interface FilaParaJugar {
  clave: ClaveParaJugar
  titulo: string
  estado: EstadoDeFila
  /** La línea de detalle, siempre presente (la fila tiene alto fijo). */
  detalle: string
  /** Algo de esta fila impide iniciar (lo mismo que rechaza la ruta de inicio). */
  bloquea: boolean
  /** La app lo propuso y el organizador no lo ha tocado: píldora «sugerido». */
  sugerido: boolean
  /** En `por_confirmar`: cuántos faltan por confirmar (el número del círculo dorado). */
  pendientes: number | null
  /** Solo la fila de equipos: los cuadrados con su nombre y cuántos tiene cada uno. */
  equipos: EquipoDeLaFila[] | null
  donde: DondeSeArregla | null
  /**
   * Ids de los sin índice que el detalle de esta fila NOMBRA (solo «Tees y HCP»). Iniciar desde «Revisar» los da por
   * vistos (la ruta no vuelve a pedir confirmarlos); los que la fila no muestra, no.
   */
  sinIndiceNombrados: string[]
}

export interface EntradaParaJugar {
  lista: ListaDeChequeoDeInicio
  /** Formato RESUELTO (`resolveFormatoJuego`). */
  format: string
  modo: 'gross' | 'neto'
  esMatch: boolean
  /** Formato de equipo (best ball, scramble, foursome): la unidad es el equipo. */
  esEquipo: boolean
  /** «Front 9 · Out» / «Back 9 · In» cuando se juegan 9; null con 18. */
  nueve: string | null
  /** Cómo entran los jugadores: con el link (cada uno) o los inscribe el comité. */
  quienInscribe: 'jugadores' | 'comite'
  /** La inscripción con link sigue abierta: tees y matches se arman al cerrarla. */
  inscripcionAbierta: boolean
  /** Copa por equipos: los dos equipos; null en cualquier otro torneo. */
  equipos: EquipoDeLaFila[] | null
  /** Grupos (matches, equipos) que ya tienen jugadores. */
  armados: number
  /** Horas («08:30») de los grupos que tienen jugadores y hora, en orden. */
  horasDeSalida: string[]
  /** La primera salida y el intervalo que propone el torneo, si los tiene. */
  primeraSalida: string | null
  intervaloMin: number | null
  /** Aprobados cuyo tee no eligió el organizador (viene de su categoría o del torneo). */
  teesSugeridos: number
  /** Nombres de los aprobados sin tee (la cancha tiene tees y ninguno les calza). */
  sinTee: string[]
  /**
   * El tee decide el HCP (`elTeeDecideElHcp`: neto con hándicap WHS). Si no (gross, HCP crudo), un sin tee es un aviso
   * gris que no falta ni espera nada: el tee no cambia el resultado (decisión de Juanjo, 18-dic).
   */
  teeDecideElHcp: boolean
  /** Matches (o equipos) que la app propone armar con los inscritos sin ubicar; 0 = ninguna propuesta. */
  propuestos: number
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * Mientras la inscripción con link sigue abierta y no hay nada armado, los tees «se confirman al cerrar la inscripción».
 * Fuente única de la fila «Tees y HCP» y del botón «Confirmar los N sugeridos» de la lista (no se ofrece confirmar
 * lo que el panel dice que todavía no toca). Con grupos armados, lo que falta se dice ya.
 */
export function teesEsperanElCierre(e: Pick<EntradaParaJugar, 'inscripcionAbierta' | 'quienInscribe' | 'armados'>): boolean {
  return e.inscripcionAbierta && e.quienInscribe === 'jugadores' && e.armados === 0
}

/** Las claves de la lista que caen en cada fila. Lo que no esté acá («otro») va a la fila Torneo. */
const CLAVES: Record<Exclude<ClaveParaJugar, 'torneo'>, ClaveDeChequeo[]> = {
  equipos: ['equipos_de_la_copa'],
  salidas: [],
  tees_y_hcp: ['indice_y_tee'],
  // Sin jugadores aprobados no hay qué armar: el aviso vive con los matches (mientras la inscripción sigue abierta, «todavía no»).
  matches_y_anotadores: ['inscritos', 'todos_en_salida', 'matches_completos', 'anotador'],
}

const primerBloqueo = (items: ItemDeChequeo[]) => items.find((i) => i.bloquea) ?? null

export function filasParaJugar(e: EntradaParaJugar): FilaParaJugar[] {
  const items = e.lista.items
  // Faltan jugadores: aunque la lista lo traiga como «otro» (hay aprobados, pero menos de 2), es cosa de los matches.
  const faltanJugadores = (i: ItemDeChequeo) => i.clave === 'otro' && i.detalle === MOTIVO_FALTAN_JUGADORES
  const de = (claves: ClaveDeChequeo[]) => items.filter((i) => claves.includes(i.clave))
  const sinFila = items.filter((i) => !Object.values(CLAVES).flat().includes(i.clave) && !faltanJugadores(i))
  // La palabra la decide la lista (misma fuente que la hoja de inicio y la pestaña Grupos).
  const { uno, varios } = e.lista.unidad
  // «las parejas», «la pareja»; el resto, masculino.
  const [el, los] = uno === 'pareja' ? ['la', 'las'] : ['el', 'los']
  const sinInscritos = items.some((i) => i.clave === 'inscritos' && i.bloquea)
  const filas: FilaParaJugar[] = []
  const fila = (f: Omit<FilaParaJugar, 'sugerido' | 'pendientes' | 'equipos' | 'sinIndiceNombrados'> & Partial<FilaParaJugar>): FilaParaJugar =>
    ({ sugerido: false, pendientes: null, equipos: null, sinIndiceNombrados: [], ...f })

  // ── Torneo: siempre configurado (existe). Lo que bloquea sin fila propia (varias rondas, hoyo de salida, mínimo de
  // jugadores, hándicap de equipo) aparece acá, con el texto de la fuente única.
  const bloqueoSinFila = primerBloqueo(sinFila)
  filas.push(fila({
    clave: 'torneo',
    titulo: 'Torneo',
    estado: bloqueoSinFila ? 'falta' : 'listo',
    detalle: bloqueoSinFila?.detalle ?? [formatLabel(e.format), e.modo === 'neto' ? 'Neto' : 'Gross', e.nueve?.split(' · ')[0]].filter(Boolean).join(' · '),
    bloquea: bloqueoSinFila != null,
    donde: bloqueoSinFila ? bloqueoSinFila.pestana : 'editar',
  }))

  // ── Equipos de la copa: cada uno con al menos un jugador y uno de cada lado por match.
  if (e.equipos) {
    const bloqueo = primerBloqueo(de(CLAVES.equipos))
    const vacio = e.equipos.some((q) => q.jugadores === 0)
    filas.push(fila({
      clave: 'equipos',
      titulo: 'Equipos',
      estado: bloqueo ? 'falta' : vacio ? 'todavia_no' : 'listo',
      detalle: bloqueo?.detalle ?? e.equipos.map((q) => `${q.nombre} ${q.jugadores}`).join(' · '),
      bloquea: bloqueo != null,
      equipos: e.equipos,
      donde: 'inscritos',
    }))
  }

  // ── Salidas: con horas en los grupos, el rango; si no, lo que propone el torneo. No bloquea (sin hora se puede jugar).
  const horas = e.horasDeSalida
  filas.push(fila({
    clave: 'salidas',
    titulo: 'Salidas',
    ...(horas.length > 0
      ? { estado: 'listo' as const, detalle: horas.length === 1 ? horas[0] : `${horas[0]} a ${horas[horas.length - 1]}` }
      : e.primeraSalida
        ? { estado: 'listo' as const, sugerido: true, detalle: e.intervaloMin ? `Desde ${e.primeraSalida}, cada ${e.intervaloMin} min` : `Desde ${e.primeraSalida}` }
        // Con los grupos ya armados y sin hora, decir «se arman con los matches» contradice la fila de matches lista.
        : { estado: 'todavia_no' as const, detalle: e.armados > 0 ? 'Sin hora de salida' : `Se arman con ${los} ${varios}` }),
    bloquea: false,
    donde: 'grupos',
  }))

  // ── Tees y HCP: mientras la inscripción con link sigue abierta, todavía no; después, el que falta manda. El detalle
  // dice el tee y, aparte, los sin índice (entero en «Revisar»: lo que se ve ahí es lo que se da por visto al iniciar).
  const bloqueoTee = primerBloqueo(de(CLAVES.tees_y_hcp))
  // Esperar el cierre solo mientras no hay nada armado: con grupos armados, lo que falta se dice ya.
  const esperando = teesEsperanElCierre(e)
  const avisoIndice = e.lista.avisoSinIndice
  const tee = bloqueoTee
    ? { estado: 'falta' as const, texto: e.lista.motivoSinTee ?? bloqueoTee.detalle ?? bloqueoTee.titulo }
    : e.sinTee.length > 0 && e.teeDecideElHcp
      ? { estado: 'falta' as const, texto: `Falta el tee de ${listaCorta(e.sinTee)}` }
      : e.teesSugeridos > 0
        ? { estado: 'por_confirmar' as const, pendientes: e.teesSugeridos, texto: `${plural(e.teesSugeridos, 'tee sugerido', 'tees sugeridos')} por confirmar` }
        : null
  filas.push(fila({
    clave: 'tees_y_hcp',
    titulo: 'Tees y HCP',
    // Sin inscritos no hay tee que revisar: nunca ✓ (el aviso de los inscritos vive en la fila de matches).
    ...(sinInscritos
      ? { estado: 'todavia_no' as const, detalle: 'Cuando haya inscritos' }
      : esperando && !bloqueoTee
        ? { estado: 'todavia_no' as const, detalle: 'Se confirman al cerrar la inscripción' }
        : tee || avisoIndice
          ? {
            estado: tee?.estado ?? 'falta',
            pendientes: tee && 'pendientes' in tee ? tee.pendientes : null,
            // Un sin tee que no cambia el resultado (tee null con sinTee) se nombra igual, después del índice.
            detalle: [tee?.texto, avisoIndice, !tee && e.sinTee.length > 0 ? avisoSinTeeQueNoCambiaElResultado(e.sinTee) : null]
              .filter(Boolean).join(' · '),
            // Solo los que `avisoSinIndice` nombra (`listaCorta`: los 5 primeros); el «y N más» no es haberlos visto.
            sinIndiceNombrados: avisoIndice ? nombradosEnListaCorta(e.lista.sinIndiceIds) : [],
          }
          : e.sinTee.length > 0
            // Gross o HCP crudo: el tee no cambia el resultado. Se dice en gris (fila lista), sin «!» ni «Falta».
            ? { estado: 'listo' as const, detalle: avisoSinTeeQueNoCambiaElResultado(e.sinTee) }
            : { estado: 'listo' as const, detalle: 'Todos con tee y HCP' }),
    bloquea: bloqueoTee != null,
    donde: 'inscritos',
  }))

  // ── Matches, equipos o grupos, con su anotador.
  const itemsArmado = [...items.filter(faltanJugadores), ...de(CLAVES.matches_y_anotadores)]
  const bloqueoArmado = primerBloqueo(itemsArmado)
  const sinArmar = e.armados === 0
  const anotador = items.find((i) => i.clave === 'anotador')
  const n = plural(e.armados, uno, varios)
  const titulo = `${varios[0].toUpperCase()}${varios.slice(1)} y anotadores`
  const faltaUbicar = (b: ItemDeChequeo) => sinArmar
    ? `Falta armar ${los} ${varios}`
    // Una línea: un nombre («Falta el match de Jugador 1», como «Falta el tee de Jugador 9») o cuántos.
    : (b.cantidad ?? 1) > 1 ? `Faltan ${b.cantidad} jugadores por ubicar` : `Falta ${el} ${uno} de ${b.detalle}`
  const esperaLosTees = sinArmar && e.quienInscribe === 'comite' && (e.teesSugeridos > 0 || (e.teeDecideElHcp && e.sinTee.length > 0))
  // Hay inscritos sin ubicar y la app ya sabe dónde ponerlos (`propuestaDeMatches`): se confirma de un toque.
  const proponer = !(sinArmar && esperando) && !esperaLosTees && e.propuestos > 0 && bloqueoArmado?.clave === 'todos_en_salida'
  filas.push(fila({
    clave: 'matches_y_anotadores',
    titulo,
    ...(sinArmar && esperando
      ? { estado: 'todavia_no' as const, detalle: 'Se arman al cerrar la inscripción' }
      : esperaLosTees
        ? { estado: 'todavia_no' as const, detalle: 'Se arman cuando confirmes los tees' }
        // La app ya los propone (pantalla 7): número dorado por confirmar y la fila abre la propuesta.
        : proponer
          ? {
            estado: 'por_confirmar' as const,
            pendientes: e.propuestos,
            detalle: `${plural(e.propuestos, `${uno} propuesto`, `${varios} propuestos`)} por confirmar`,
          }
        : bloqueoArmado
          ? {
            estado: 'falta' as const,
            detalle: bloqueoArmado.clave === 'todos_en_salida'
              ? faltaUbicar(bloqueoArmado)
              // Una línea a 390 px: el motivo largo («Se necesitan al menos 2 jugadores aprobados») lo dice Revisar.
              : faltanJugadores(bloqueoArmado) || bloqueoArmado.clave === 'inscritos'
                ? `Faltan jugadores (mínimo ${MIN_JUGADORES_PARA_INICIAR})`
                : bloqueoArmado.detalle ?? bloqueoArmado.titulo,
          }
          : sinArmar
            ? { estado: 'todavia_no' as const, detalle: `Falta armar ${los} ${varios}` }
            : {
              estado: 'listo' as const,
              // Sin ningún anotador se puede iniciar (cada jugador anota la suya): es una opción, no un error.
              detalle: anotador && !anotador.ok ? `${n}; cada jugador anota su tarjeta` : `${n}, cada uno con anotador`,
            }),
    bloquea: bloqueoArmado != null,
    donde: proponer ? 'propuesta' : 'grupos',
  }))

  return filas
}

/** «3 de 5»: las filas listas sobre el total. */
export function avanceParaJugar(filas: readonly FilaParaJugar[]): { listas: number; total: number } {
  return { listas: filas.filter((f) => f.estado === 'listo').length, total: filas.length }
}

/** Se puede iniciar: ninguna fila bloquea (equivale a `lista.motivo === null`). */
export function sePuedeIniciar(filas: readonly FilaParaJugar[]): boolean {
  return !filas.some((f) => f.bloquea)
}

export interface SeccionesDeRevisar {
  /** Lo que impide iniciar (`bloquea`): mientras haya algo acá el botón queda gris. */
  falta: FilaParaJugar[]
  /** Sin terminar pero no impide iniciar (tee sin elegir, sin índice, salidas sin hora): se puede iniciar igual. */
  porConfirmar: FilaParaJugar[]
  listo: FilaParaJugar[]
}

/**
 * La pantalla «Revisar» (diseño v4, pantalla 9) reparte las mismas filas del panel en tres grupos. La regla que separa
 * «Falta» es `bloquea` (la de la ruta de inicio), nunca el dibujo: una fila roja que no bloquea va a «Por confirmar» y
 * ahí se dibuja como tal (sin el «!» rojo: no impide iniciar).
 */
export function seccionesDeRevisar(filas: readonly FilaParaJugar[]): SeccionesDeRevisar {
  return {
    falta: filas.filter((f) => f.bloquea),
    porConfirmar: filas
      .filter((f) => !f.bloquea && f.estado !== 'listo')
      .map((f) => (f.estado === 'falta' ? { ...f, estado: 'por_confirmar' as const } : f)),
    listo: filas.filter((f) => !f.bloquea && f.estado === 'listo'),
  }
}

/**
 * Los sin índice que «Revisar» mostró (los que nombra alguna fila): iniciar desde ahí los da por vistos, y solo a
 * ellos. Un sin índice que ninguna fila nombra lo vuelve a pedir la ruta (409 `confirmar-sin-indice`).
 */
export function sinIndiceVistosEnRevisar(filas: readonly FilaParaJugar[]): string[] {
  return filas.flatMap((f) => f.sinIndiceNombrados)
}
