// src/golf/torneo/cambios-para-los-inscritos.ts
//
// «Editar torneo» con inscritos (diseño v4, pantalla 13): qué cambios los afectan y qué se les dice. Es la ÚNICA lista
// de lo que afecta a los inscritos; la hoja, el botón y el aviso por WhatsApp salen de acá (la vista no decide nada).
//
// Afectan: la fecha, la primera salida (la hora del primer grupo), la cancha, los hoyos (cuántos o por dónde se sale), el formato, la modalidad y el % de hándicap que
// juega (`hcpPctEfectivo`: en gross o en un formato sin % elegir otro no cambia nada). El nombre, la portada y el nombre
// de los equipos de la copa no los afectan. Guardar no toca los grupos (`guardarEdicionDelTorneo`): los matches y las
// salidas armados quedan como están, y la hoja lo dice (también su hora, si cambia la primera salida).

import { formatLabel, nombreDelModo, type ModoJuego } from '@/golf/core/rules'
import { hcpPctEfectivo } from '@/golf/core/playing-handicap'
import { isMatchPlayFormat } from '@/golf/formats'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { fechaEnPalabrasEnLaFrase } from '@/lib/fecha-chile'
import { NOMBRE_DEL_NUEVE } from './dos-formatos'
import { clubOficial } from '@/golf/courses/club-oficial'
import { recorridosDelClub, type FichaDelCatalogo } from '@/golf/courses/recorridos-del-club'
import { primeraSalidaDelTorneo } from './salidas'

/** Lo del torneo que ven los inscritos, antes y después de editar. */
export interface LoQueVenLosInscritos {
  fecha: string | null
  canchaId: string | null
  canchaNombre: string | null
  /** El club FedeGolf de la ficha: el nombre oficial sale de aquí, como en `TarjetaDelClub`. */
  clubIdFedegolf?: number | null
  /**
   * Los dos nueves de la ficha si arma un juego limpio de nueves del club (`recorridosDelClub`, el criterio de la
   * pantalla «Cancha»); null si no («Pacifico Norte - Sur» de Marbella se nombra entera).
   */
  nuevesCombinados?: { ida: string; vuelta: string } | null
  holeCount: number
  hoyoInicio: number
  formato: string
  modo: ModoJuego
  /** El % elegido (crudo): lo que juega lo decide `hcpPctEfectivo`. */
  hcpPct: number | null
  /**
   * `tournaments.first_tee_time` («HH:MM» o null = la de la app, `primeraSalidaDelTorneo`). Opcional: sin ella no cuenta
   * como cambio (la hoja de un torneo que no la lee).
   */
  primeraSalida?: string | null
}

export type CambioQueAfecta = 'fecha' | 'primera_salida' | 'cancha' | 'hoyos' | 'formato' | 'modalidad' | 'hcp_pct'

/** En este orden se listan en la hoja y en el aviso. */
export const CAMBIOS_QUE_AFECTAN: readonly CambioQueAfecta[] = ['fecha', 'primera_salida', 'cancha', 'hoyos', 'formato', 'modalidad', 'hcp_pct']

const pctQueJuega = (x: LoQueVenLosInscritos) => hcpPctEfectivo({ formato: x.formato, modo: x.modo, hcpPct: x.hcpPct })

const CAMBIO: Record<CambioQueAfecta, (a: LoQueVenLosInscritos, d: LoQueVenLosInscritos) => boolean> = {
  fecha: (a, d) => a.fecha !== d.fecha,
  // La que juega: sin elegir es la de la app, así que null y «08:00» (la de la app) no son un cambio.
  primera_salida: (a, d) => primeraSalidaDelTorneo(a.primeraSalida) !== primeraSalidaDelTorneo(d.primeraSalida),
  cancha: (a, d) => a.canchaId !== d.canchaId,
  hoyos: (a, d) => a.holeCount !== d.holeCount || a.hoyoInicio !== d.hoyoInicio,
  formato: (a, d) => a.formato !== d.formato,
  modalidad: (a, d) => a.modo !== d.modo,
  // Pasar de gross a neto ya es «modalidad»: el % cuenta como cambio aparte solo si en los dos se juega neto.
  hcp_pct: (a, d) => a.modo === 'neto' && d.modo === 'neto' && pctQueJuega(a) !== pctQueJuega(d),
}

export function cambiosQueAfectanALosInscritos(antes: LoQueVenLosInscritos, despues: LoQueVenLosInscritos): CambioQueAfecta[] {
  return CAMBIOS_QUE_AFECTAN.filter((c) => CAMBIO[c](antes, despues))
}

/** `cambia`: lo que el cambio mueve (la fecha nueva, lo que se recalcula); `no-cambia`: lo que se mantiene. */
export interface LineaDeLaHoja { tipo: 'cambia' | 'no-cambia'; texto: string }

export interface HojaDeCambios {
  titulo: string
  /** «Hay 12 inscritos y 6 matches armados.» */
  contexto: string
  lineas: LineaDeLaHoja[]
  /** «Avisar a los 12» */
  avisar: string
  boton: string
  /** Cambia cómo se ordena el leaderboard (formato o modalidad). */
  cambiaElLeaderboard: boolean
  /** El texto del aviso por WhatsApp (sin el enlace). */
  aviso: string
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

/**
 * La hoja que se abre antes de guardar, o null si no hay que abrirla: sin inscritos, o sin cambios que los afecten.
 * `inscritos` null = no se pudo contar: se abre igual (no se arriesga a cambiarles el torneo sin decirlo).
 */
export function hojaDeCambios(a: {
  antes: LoQueVenLosInscritos
  despues: LoQueVenLosInscritos
  inscritos: number | null
  /** Grupos armados (`tournament_groups`): en match play cada uno es un match. */
  salidasArmadas: number
  nombreDelTorneo: string
}): HojaDeCambios | null {
  const { antes, despues: d, inscritos: n, salidasArmadas: s } = a
  if (n === 0) return null
  const cambios = cambiosQueAfectanALosInscritos(antes, d)
  if (cambios.length === 0) return null

  const matchPlay = isMatchPlayFormat(d.formato)
  const seRecalculan = n == null ? 'Los HCP se recalculan' : plural(n, 'El HCP se recalcula', `Los ${n} HCP se recalculan`)
  const soloSalida = antes.holeCount === d.holeCount
  /** Con 9 hoyos, el nombre del nueve que se juega (`NOMBRE_DEL_NUEVE`, la misma jerga del paso «Cancha»). */
  const nueve = d.holeCount === 9 ? NOMBRE_DEL_NUEVE[d.hoyoInicio === 10 ? 10 : 1] : null
  /** Gross: el HCP no cuenta, así que ninguna línea anuncia que se recalcula. */
  const cuentaElHcp = d.modo === 'neto'
  /** Lo que se juega si cambian los hoyos (para la línea de la cancha): el nueve o los 18; null si solo cambia la salida. */
  const recorrido = nueve ?? (soloSalida ? null : `${d.holeCount} hoyos`)
  const cambiosDeHoyos = cambios.includes('hoyos')
  const nombreFormato = formatLabel(d.formato)
  const pct = pctQueJuega(d)

  const lineas: LineaDeLaHoja[] = []
  const cambia = (texto: string) => lineas.push({ tipo: 'cambia', texto })
  const partesDelAviso: string[] = []
  for (const c of cambios) {
    if (c === 'fecha') {
      // La fecha no recalcula nada, pero la hoja dice cada cambio (con varios, el título solo dice cuántos).
      const nuevaFecha = fechaEnPalabrasEnLaFrase(d.fecha) ?? d.fecha
      cambia(`Se juega el ${nuevaFecha}`)
      partesDelAviso.push(`ahora es el ${nuevaFecha}`)
    }
    if (c === 'primera_salida') {
      const hora = primeraSalidaDelTorneo(d.primeraSalida)
      cambia(`La primera salida pasa a las ${hora}`)
      partesDelAviso.push(`la primera salida es a las ${hora}`)
    }
    if (c === 'cancha') {
      // Una sola línea de HCP aunque cambien también los hoyos: la cancha nueva la dice con el recorrido que se juega.
      // En gross el HCP no cuenta: no se anuncia que se recalcula (el tee sí importa para la tarjeta).
      if (cuentaElHcp) cambia(`${seRecalculan} para la nueva cancha${recorrido && cambiosDeHoyos ? ` (${recorrido})` : ''}`)
      cambia('Cada jugador sigue en su tee si la nueva cancha lo tiene')
      partesDelAviso.push(`se juega en ${canchaEnElAviso(d) ?? 'otra cancha'}`)
    }
    if (c === 'hoyos') {
      const conLaCancha = cambios.includes('cancha')
      if (nueve) {
        // Con 9 hoyos, salir por otro hoyo es jugar otro nueve: otros hoyos, otro par y otro hándicap de cancha.
        if (!cuentaElHcp) cambia(`Se juega el ${nueve}`)
        else if (!conLaCancha) cambia(`${seRecalculan} para el ${nueve}`)
        partesDelAviso.push(d.hoyoInicio === 10 ? `se juega el ${nueve} (se sale por el 10)` : `se juega el ${nueve}`)
      } else if (soloSalida) {
        cambia(`La salida pasa al hoyo ${d.hoyoInicio}`)
        partesDelAviso.push(`se sale por el hoyo ${d.hoyoInicio}`)
      } else {
        if (!cuentaElHcp) cambia(`Se juega a ${d.holeCount} hoyos`)
        else if (!conLaCancha) cambia(`${seRecalculan} para ${d.holeCount} hoyos`)
        partesDelAviso.push(`se juega a ${d.holeCount} hoyos`)
      }
    }
    if (c === 'formato') {
      cambia(`El leaderboard pasa a ${nombreFormato}`)
      partesDelAviso.push(`se juega ${nombreFormato}`)
    }
    if (c === 'modalidad') {
      cambia(d.modo === 'neto'
        ? `El leaderboard pasa a neto, con el ${pct} % del HCP`
        : 'El leaderboard pasa a gross: el HCP no cuenta')
      partesDelAviso.push(`se juega ${d.modo}`)
    }
    if (c === 'hcp_pct') {
      cambia(n == null ? `Los HCP de juego pasan al ${pct} %` : `${plural(n, 'El HCP de juego pasa', `Los ${n} HCP de juego pasan`)} al ${pct} %`)
      partesDelAviso.push(`el HCP de juego es el ${pct} %`)
    }
  }
  lineas.push({
    tipo: 'no-cambia',
    // Con salidas armadas la primera salida no se ofrece (`primeraSalidaEditable`): guardar no mueve los grupos.
    texto: s > 0
      ? (matchPlay ? 'Los matches y las salidas no cambian' : 'Las salidas no cambian')
      : n == null ? 'Los inscritos siguen inscritos' : plural(n, 'El inscrito sigue inscrito', `Los ${n} siguen inscritos`),
  })

  // Salidas, no matches: en una copa un grupo puede llevar más de un match (dos singles en un grupo de cuatro).
  const armados = s > 0 ? ` y ${s} ${plural(s, 'salida armada', 'salidas armadas')}` : ''
  const contexto = n == null ? 'No pudimos contar los inscritos.' : `Hay ${n} ${plural(n, 'inscrito', 'inscritos')}${armados}.`

  const [titulo, boton] = cambios.length > 1
    ? [`¿Guardar ${cambios.length} cambios?`, 'Guardar cambios']
    : tituloYBoton(cambios[0], d, soloSalida, nueve, nombreFormato, pct)

  return {
    titulo, contexto, lineas, boton,
    avisar: n == null ? 'Avisar a los inscritos' : plural(n, 'Avisar al inscrito', `Avisar a los ${n}`),
    cambiaElLeaderboard: cambios.includes('formato') || cambios.includes('modalidad'),
    aviso: `Cambio en ${a.nombreDelTorneo}: ${unirNombres(partesDelAviso)}.`,
  }
}

function tituloYBoton(
  c: CambioQueAfecta, d: LoQueVenLosInscritos, soloSalida: boolean, nueve: string | null, nombreFormato: string, pct: number,
): [string, string] {
  switch (c) {
    case 'fecha': return ['¿Cambiar la fecha?', 'Cambiar la fecha']
    case 'primera_salida': return ['¿Cambiar la primera salida?', `Salir a las ${primeraSalidaDelTorneo(d.primeraSalida)}`]
    case 'cancha': return ['¿Cambiar la cancha?', 'Cambiar la cancha']
    case 'hoyos': return soloSalida
      ? (nueve ? [`¿Cambiar al ${nueve}?`, 'Cambiar el nueve'] : [`¿Salir por el hoyo ${d.hoyoInicio}?`, `Salir por el ${d.hoyoInicio}`])
      : [`¿Cambiar a ${d.holeCount} hoyos?`, `Cambiar a ${d.holeCount}`]
    case 'formato': return [`¿Cambiar a ${nombreFormato}?`, `Cambiar a ${nombreFormato}`]
    case 'modalidad': return [`¿Cambiar a ${nombreDelModo(d.modo)}?`, `Cambiar a ${nombreDelModo(d.modo)}`]
    case 'hcp_pct': return [`¿Cambiar al ${pct} %?`, `Cambiar al ${pct} %`]
  }
}

/**
 * La cancha como la lee un jugador en el aviso: el club oficial y, entre paréntesis, el recorrido que se juega. Sin
 * el género de la ficha («(VARONES)»). Con dos nueves combinados a 9 hoyos se juega uno solo: la ida por el 1, la
 * vuelta por el 10 (la ficha «Blanca - Azul» por el 10 es jugar Azul).
 */
export function canchaEnElAviso(
  d: Pick<LoQueVenLosInscritos, 'canchaNombre' | 'clubIdFedegolf' | 'nuevesCombinados' | 'holeCount' | 'hoyoInicio'>,
): string | null {
  if (!d.canchaNombre) return null
  const { nombre, recorrido } = clubOficial(d.canchaNombre, { clubIdFedegolf: d.clubIdFedegolf ?? null })
  if (!recorrido) return nombre
  const nueves = d.holeCount === 9 ? d.nuevesCombinados ?? null : null
  const queSeJuega = nueves ? (d.hoyoInicio === 10 ? nueves.vuelta : nueves.ida) : recorrido
  return `${nombre} (${queSeJuega})`
}

/**
 * Lo de la ficha que el aviso necesita, sacado del catálogo con el mismo criterio que la pantalla «Cancha»: el club
 * FedeGolf y, si la ficha es una combinación de un juego limpio de nueves (`recorridosDelClub`), sus dos nueves.
 */
export function fichaEnElAviso(
  catalogo: readonly FichaDelCatalogo[], canchaId: string | null | undefined,
): Pick<LoQueVenLosInscritos, 'clubIdFedegolf' | 'nuevesCombinados'> {
  const ficha = canchaId ? catalogo.find((c) => c.id === canchaId) : undefined
  const eleccion = recorridosDelClub(catalogo, canchaId)?.eleccion
  return {
    clubIdFedegolf: ficha?.fedegolfClubId ?? null,
    nuevesCombinados: eleccion?.tipo === 'combinar' ? { ida: eleccion.ida, vuelta: eleccion.vuelta } : null,
  }
}
